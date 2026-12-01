import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  Fault,
  failure,
  json,
  ok,
  origin,
  rate,
  service,
  staff,
} from "@/lib/server";
import {
  broadcastScannerEvent,
  findMemorySessionByCode,
  generateShortCode,
  getMemorySession,
  isSessionRevoked,
  lookupBarcodeForPos,
  setMemorySession,
  signScannerToken,
  verifyScannerToken,
} from "@/lib/mobile-scanner";

const PAIR_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

export async function GET(req: Request) {
  try {
    await staff("pos");
    const url = new URL(req.url);
    const sid = z.string().uuid().parse(url.searchParams.get("session_id"));
    const since = url.searchParams.get("since") || "";

    const revoked = await isSessionRevoked(sid);
    if (revoked) {
      return ok({ connected: false, revoked: true, deviceLabel: "", events: [] });
    }

    const mem = getMemorySession(sid);
    let connected = mem?.connected || false;
    let deviceLabel = mem?.deviceLabel || "";
    const eventsMap = new Map<
      string,
      {
        eventId: string;
        barcode: string;
        product?: Record<string, unknown>;
        unit?: Record<string, unknown> | null;
        scannedAt: string;
        deviceLabel: string;
      }
    >();

    if (mem) {
      for (const ev of mem.events) {
        if (!since || ev.scannedAt > since) {
          eventsMap.set(ev.eventId, ev);
        }
      }
    }

    try {
      const db = service();
      const q = db
        .from("audit_log")
        .select("action,details,created_at")
        .eq("entity", "mobile_scanner")
        .eq("entity_id", sid)
        .in("action", ["mobile_scanner.paired", "mobile_scanner.scan"])
        .order("created_at", { ascending: true })
        .limit(100);
      const { data } = await q;
      for (const row of data || []) {
        const details = (row.details || {}) as Record<string, unknown>;
        if (row.action === "mobile_scanner.paired") {
          connected = true;
          deviceLabel = String(details.device_label || deviceLabel || "Mobile Phone");
        } else if (row.action === "mobile_scanner.scan") {
          const eventId = String(details.event_id || "");
          const scannedAt = String(details.scanned_at || row.created_at || "");
          if (eventId && (!since || scannedAt > since)) {
            eventsMap.set(eventId, {
              eventId,
              barcode: String(details.barcode || ""),
              product: (details.product as Record<string, unknown>) || undefined,
              unit: (details.unit as Record<string, unknown> | null) || null,
              scannedAt,
              deviceLabel: String(details.device_label || deviceLabel || "Mobile Phone"),
            });
          }
        }
      }
    } catch {}

    return ok({
      connected,
      revoked: false,
      deviceLabel,
      events: Array.from(eventsMap.values()),
    });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(req: Request) {
  try {
    origin(req);
    const body = (await json(req, 16000)) as Record<string, unknown>;
    const action = z
      .enum(["create_session", "pair", "scan", "disconnect"])
      .parse(body.action);

    // 1. Laptop POS creates a pairing session
    if (action === "create_session") {
      const session = await staff("pos");
      const sid = randomUUID();
      const shortCode = generateShortCode();
      const exp = Date.now() + PAIR_TTL_MS;
      const staffName =
        session.profile.display_name || session.profile.email || "POS Cashier";
      const token = signScannerToken({
        sid,
        uid: session.user.id,
        staffName,
        code: shortCode,
        exp,
      });

      setMemorySession(sid, {
        sid,
        uid: session.user.id,
        staffName,
        code: shortCode,
        token,
        exp,
        revoked: false,
        connected: false,
        deviceLabel: "",
        events: [],
      });

      try {
        await service().from("audit_log").insert({
          actor_id: session.user.id,
          action: "mobile_scanner.created",
          entity: "mobile_scanner",
          entity_id: sid,
          details: { short_code: shortCode, exp, staff_name: staffName },
        });
      } catch {}

      return ok({
        sessionId: sid,
        shortCode,
        token,
        expiresAt: exp,
      });
    }

    // 2. Mobile device pairs using QR token or short pairing code
    if (action === "pair") {
      await rate(req, "mobile-scanner-pair", "pair", 20, 600);
      const p = z
        .object({
          action: z.literal("pair"),
          token: z.string().max(1200).optional(),
          shortCode: z.string().trim().max(12).optional(),
          deviceLabel: z.string().trim().max(80).default("Mobile Camera"),
        })
        .parse(body);

      let token = p.token || "";
      let payload;

      if (token) {
        payload = verifyScannerToken(token);
      } else if (p.shortCode) {
        const cleanCode = p.shortCode.replace(/[^0-9A-Za-z]/g, "");
        const mem = findMemorySessionByCode(cleanCode);
        if (mem) {
          token = mem.token;
          payload = verifyScannerToken(token);
        } else {
          // Look up short code across serverless instances in audit_log
          const db = service();
          const { data } = await db
            .from("audit_log")
            .select("actor_id,entity_id,details")
            .eq("entity", "mobile_scanner")
            .eq("action", "mobile_scanner.created")
            .contains("details", { short_code: cleanCode })
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (!data?.entity_id) {
            throw new Fault(
              404,
              "PAIRING_CODE_NOT_FOUND",
              "Invalid or expired pairing code. Check the code on the laptop POS.",
            );
          }
          const details = (data.details || {}) as Record<string, unknown>;
          const exp = Number(details.exp || 0);
          if (!exp || Date.now() > exp) {
            throw new Fault(401, "PAIRING_EXPIRED", "This pairing code has expired.");
          }
          payload = {
            sid: String(data.entity_id),
            uid: String(data.actor_id || ""),
            staffName: String(details.staff_name || "POS Cashier"),
            code: cleanCode,
            exp,
          };
          token = signScannerToken(payload);
        }
      } else {
        throw new Fault(400, "TOKEN_OR_CODE_REQUIRED", "Scan the QR code or enter the 6-digit pairing code.");
      }

      if (await isSessionRevoked(payload.sid)) {
        throw new Fault(
          401,
          "PAIRING_DISCONNECTED",
          "This scanner session was disconnected by the laptop POS. Scan a new QR code to reconnect.",
        );
      }

      const mem = getMemorySession(payload.sid);
      if (mem) {
        mem.connected = true;
        mem.deviceLabel = p.deviceLabel;
      } else {
        setMemorySession(payload.sid, {
          sid: payload.sid,
          uid: payload.uid,
          staffName: payload.staffName,
          code: payload.code,
          token,
          exp: payload.exp,
          revoked: false,
          connected: true,
          deviceLabel: p.deviceLabel,
          events: [],
        });
      }

      const pairedAt = new Date().toISOString();
      try {
        await service().from("audit_log").insert({
          actor_id: payload.uid || null,
          action: "mobile_scanner.paired",
          entity: "mobile_scanner",
          entity_id: payload.sid,
          details: { device_label: p.deviceLabel, paired_at: pairedAt },
        });
      } catch {}

      await broadcastScannerEvent(payload.sid, "scanner_status", {
        connected: true,
        revoked: false,
        deviceLabel: p.deviceLabel,
        pairedAt,
      });

      return ok({
        ok: true,
        sessionId: payload.sid,
        token,
        staffName: payload.staffName,
        expiresAt: payload.exp,
      });
    }

    // 3. Mobile device sends a scanned barcode -> validated on server -> delivered to laptop POS
    if (action === "scan") {
      const p = z
        .object({
          action: z.literal("scan"),
          token: z.string().min(10).max(1200),
          barcode: z.string().trim().min(1).max(120),
          eventId: z.string().trim().min(4).max(80).optional(),
          deviceLabel: z.string().trim().max(80).default("Mobile Camera"),
        })
        .parse(body);

      const payload = verifyScannerToken(p.token);
      if (await isSessionRevoked(payload.sid)) {
        throw new Fault(
          401,
          "PAIRING_DISCONNECTED",
          "Scanner session disconnected. Please scan the laptop QR code again.",
        );
      }

      const eventId = p.eventId || randomUUID();
      const mem = getMemorySession(payload.sid);
      const existing = mem?.events.find((e) => e.eventId === eventId);
      if (existing) {
        return ok({
          ok: true,
          eventId,
          product: existing.product,
          unit: existing.unit,
          duplicate: true,
        });
      }

      const { product, unit } = await lookupBarcodeForPos(p.barcode);
      const scannedAt = new Date().toISOString();

      if (mem) {
        mem.connected = true;
        mem.events.push({
          eventId,
          barcode: p.barcode,
          product,
          unit,
          scannedAt,
          deviceLabel: p.deviceLabel,
        });
        if (mem.events.length > 200) mem.events.shift();
      }

      try {
        await service().from("audit_log").insert({
          actor_id: payload.uid || null,
          action: "mobile_scanner.scan",
          entity: "mobile_scanner",
          entity_id: payload.sid,
          details: {
            event_id: eventId,
            barcode: p.barcode,
            product,
            unit,
            scanned_at: scannedAt,
            device_label: p.deviceLabel,
          },
        });
      } catch {}

      await broadcastScannerEvent(payload.sid, "barcode_scan", {
        eventId,
        sessionId: payload.sid,
        barcode: p.barcode,
        product,
        unit,
        scannedAt,
        deviceLabel: p.deviceLabel,
      });

      return ok({
        ok: true,
        eventId,
        product,
        unit,
      });
    }

    // 4. Disconnect (from either laptop staff or mobile token)
    if (action === "disconnect") {
      const p = z
        .object({
          action: z.literal("disconnect"),
          sessionId: z.string().uuid().optional(),
          token: z.string().max(1200).optional(),
        })
        .parse(body);

      let sid = p.sessionId || "";
      let by: "laptop" | "mobile" = "laptop";
      let actorId: string | null = null;

      if (p.token) {
        const payload = verifyScannerToken(p.token);
        sid = payload.sid;
        actorId = payload.uid || null;
        by = "mobile";
      } else if (sid) {
        const session = await staff("pos");
        actorId = session.user.id;
        by = "laptop";
      } else {
        throw new Fault(400, "SESSION_REQUIRED");
      }

      const mem = getMemorySession(sid);
      if (mem) {
        mem.revoked = true;
        mem.connected = false;
      }

      try {
        await service().from("audit_log").insert({
          actor_id: actorId,
          action: "mobile_scanner.revoked",
          entity: "mobile_scanner",
          entity_id: sid,
          details: { by, revoked_at: new Date().toISOString() },
        });
      } catch {}

      await broadcastScannerEvent(sid, "scanner_status", {
        connected: false,
        revoked: true,
        by,
      });

      return ok({ ok: true });
    }

    throw new Fault(400, "INVALID_ACTION");
  } catch (e) {
    return failure(e);
  }
}
