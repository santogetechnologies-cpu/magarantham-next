import { z } from "zod";
import { staff, service, origin, json, rate, ok, failure, Fault } from "@/lib/server";
import { uuid } from "@/lib/schemas";
import {
  ensureCustomerCode,
  fallbackCustomerCode,
  generateOpaqueInitialPassword,
  sanitizeEmailError,
  sendAndTrackCustomerWelcomeEmail,
  type WelcomeEmailStatus,
} from "@/lib/customer-accounts";

const createCustomerSchema = z
  .object({
    action: z.literal("create").optional().default("create"),
    name: z.string().trim().min(2, "Enter customer name (at least 2 characters)").max(80),
    email: z.email("Enter a valid email address").max(254),
    phone: z.string().trim().max(25).optional().default(""),
    idempotency_key: z.string().trim().max(100).optional(),
  })
  .strict();

const resendSchema = z
  .object({
    action: z.literal("resend"),
    customer_id: uuid,
  })
  .strict();

export async function GET() {
  try {
    await staff("superadmin");
    const db = service();

    const [{ data: profiles, error }, authListRes, ordersRes, logsRes, auditRes] = await Promise.all([
      db
        .from("profiles")
        .select("*")
        .eq("role", "customer")
        .order("created_at", { ascending: false })
        .limit(500),
      db.auth.admin.listUsers({ page: 1, perPage: 1000 }).catch(() => ({ data: { users: [] } })),
      db.from("orders").select("customer_id").limit(2000),
      db
        .from("email_delivery_logs")
        .select("user_id,email_type,status,error_message,created_at")
        .eq("email_type", "welcome")
        .order("created_at", { ascending: false })
        .limit(1000)
        .then((r) => r, () => ({ data: null, error: true })),
      db
        .from("audit_log")
        .select("entity_id,action,details,created_at")
        .in("action", ["customer.welcome_email_sent", "customer.welcome_email_failed"])
        .order("created_at", { ascending: false })
        .limit(1000),
    ]);

    if (error) {
      throw new Fault(503, "LOAD_FAILED", "Could not load customer accounts.");
    }

    const authMap = new Map(
      (authListRes?.data?.users || []).map((u) => [u.id, u]),
    );

    const orderCountMap = new Map<string, number>();
    for (const o of ordersRes.data || []) {
      if (o.customer_id) {
        orderCountMap.set(o.customer_id, (orderCountMap.get(o.customer_id) || 0) + 1);
      }
    }

    const latestLogMap = new Map<
      string,
      { status: WelcomeEmailStatus; sentAt: string | null; error: string }
    >();

    for (const l of (logsRes as { data?: Record<string, unknown>[] | null })?.data || []) {
      const uid = String(l.user_id || "");
      if (!uid || latestLogMap.has(uid)) continue;
      latestLogMap.set(uid, {
        status: l.status === "sent" ? "sent" : "failed",
        sentAt: l.status === "sent" ? String(l.created_at || "") : null,
        error: String(l.error_message || ""),
      });
    }

    for (const a of auditRes.data || []) {
      const uid = String(a.entity_id || "");
      if (!uid || latestLogMap.has(uid)) continue;
      const details = (a.details || {}) as Record<string, unknown>;
      const isSent = a.action === "customer.welcome_email_sent";
      latestLogMap.set(uid, {
        status: isSent ? "sent" : "failed",
        sentAt: isSent ? String(details.sent_at || a.created_at || "") : null,
        error: isSent ? "" : String(details.error || ""),
      });
    }

    const rows = (profiles || []).map((p: Record<string, unknown>) => {
      const id = String(p.id || "");
      const au = authMap.get(id);
      const userMeta = (au?.user_metadata || {}) as Record<string, unknown>;
      const customerCode =
        (typeof p.customer_code === "string" && p.customer_code.trim()) ||
        (typeof userMeta.customer_code === "string" && userMeta.customer_code.trim()) ||
        fallbackCustomerCode(id);

      const fallbackLog = latestLogMap.get(id);
      const rawStatus =
        typeof p.welcome_email_status === "string" && p.welcome_email_status !== "not_sent"
          ? (p.welcome_email_status as WelcomeEmailStatus)
          : fallbackLog?.status || "not_sent";

      const sentAt =
        (typeof p.welcome_email_sent_at === "string" && p.welcome_email_sent_at) ||
        fallbackLog?.sentAt ||
        null;

      const emailErr =
        (typeof p.welcome_email_error === "string" && p.welcome_email_error) ||
        fallbackLog?.error ||
        "";

      return {
        id,
        customer_code: customerCode,
        display_name: String(p.display_name || userMeta.name || ""),
        email: String(p.email || au?.email || ""),
        phone: String(p.phone || ""),
        created_at: String(p.created_at || au?.created_at || ""),
        suspended: Boolean(p.suspended),
        email_confirmed: Boolean(au?.email_confirmed_at),
        orders_count: orderCountMap.get(id) || 0,
        welcome_email_status: rawStatus,
        welcome_email_sent_at: sentAt,
        welcome_email_error: sanitizeEmailError(emailErr),
      };
    });

    return ok({ rows });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(req: Request) {
  try {
    origin(req);
    const actor = await staff("superadmin");
    const body = await json(req, 8000);
    const requestOrigin = new URL(req.url).origin;
    const db = service();

    if (
      body &&
      typeof body === "object" &&
      (body as Record<string, unknown>).action === "resend"
    ) {
      const p = resendSchema.parse(body);
      await rate(req, "admin-customer-resend", p.customer_id, 5, 3600);

      const { data: prof, error: pErr } = await db
        .from("profiles")
        .select("*")
        .eq("id", p.customer_id)
        .eq("role", "customer")
        .maybeSingle();

      if (pErr || !prof) {
        throw new Fault(404, "CUSTOMER_NOT_FOUND", "Customer account not found.");
      }

      const email = String(prof.email || "").trim().toLowerCase();
      if (!email) {
        throw new Fault(400, "MISSING_EMAIL", "Customer account does not have an email address.");
      }

      const customerCode = await ensureCustomerCode(prof.id, prof.customer_code);
      const emailRes = await sendAndTrackCustomerWelcomeEmail({
        userId: prof.id,
        email,
        customerName: String(prof.display_name || email.split("@")[0]),
        customerCode,
        includePasswordSetup: true,
        fallbackOrigin: requestOrigin,
        idempotencyKey: `welcome-resend:${prof.id}:${Math.floor(Date.now() / 5000)}`,
        actorId: actor.user.id,
      });

      if (!emailRes.ok) {
        return ok({
          ok: false,
          email_status: "failed",
          customer_code: customerCode,
          error: sanitizeEmailError(emailRes.error),
          message: `Welcome email failed to send: ${sanitizeEmailError(emailRes.error)}`,
        });
      }

      return ok({
        ok: true,
        email_status: "sent",
        customer_code: customerCode,
        message: `Welcome email sent to ${email} (${customerCode}).`,
      });
    }

    const p = createCustomerSchema.parse(body);
    await rate(req, "admin-customer-create", actor.user.id, 30, 3600);

    const email = p.email.trim().toLowerCase();
    const displayName = p.name.trim();
    const phone = p.phone.trim();
    const reqKey = p.idempotency_key ? `create:${p.idempotency_key}` : "";

    // Check if an account with this email already exists to avoid duplicate accounts.
    const { data: existingProf } = await db
      .from("profiles")
      .select("*")
      .ilike("email", email)
      .maybeSingle();

    if (existingProf) {
      // If retrying the exact same creation request (same idempotency key), return idempotently without duplicate email.
      if (reqKey) {
        const { data: prior } = await db
          .from("audit_log")
          .select("id")
          .eq("entity_id", existingProf.id)
          .contains("details", { idempotency_key: reqKey })
          .limit(1);
        if (prior && prior.length > 0) {
          const existingCode = await ensureCustomerCode(existingProf.id, existingProf.customer_code);
          return ok({
            duplicate_prevented: true,
            customer: {
              id: existingProf.id,
              customer_code: existingCode,
              email,
              display_name: existingProf.display_name,
            },
            email_status: existingProf.welcome_email_status || "sent",
            message: `Customer ${existingCode} already created (duplicate retry prevented).`,
          });
        }
      }
      throw new Fault(
        409,
        "EMAIL_EXISTS",
        "A customer account with this email address already exists.",
      );
    }

    const initialSecret = generateOpaqueInitialPassword();
    const { data: createdAuth, error: createErr } = await db.auth.admin.createUser({
      email,
      password: initialSecret,
      email_confirm: true,
      app_metadata: { store_role: "customer" },
      user_metadata: { name: displayName },
    });

    if (createErr || !createdAuth.user) {
      const msg = createErr?.message || "Could not create customer account.";
      if (msg.toLowerCase().includes("already")) {
        throw new Fault(409, "EMAIL_EXISTS", "A user with this email already exists.");
      }
      throw new Fault(400, "ACCOUNT_CREATE_FAILED", msg);
    }

    const userId = createdAuth.user.id;
    const customerCode = await ensureCustomerCode(userId);

    try {
      await db.from("profiles").upsert(
        {
          id: userId,
          email,
          display_name: displayName,
          role: "customer",
          ...(phone ? { phone } : {}),
        },
        { onConflict: "id" },
      );
    } catch {}
    try {
      await db
        .from("profiles")
        .update({ customer_code: customerCode })
        .eq("id", userId);
    } catch {}

    try {
      await db.from("audit_log").insert({
        actor_id: actor.user.id,
        action: "customer.created",
        entity: "profiles",
        entity_id: userId,
        details: {
          email,
          name: displayName,
          customer_code: customerCode,
          idempotency_key: reqKey || null,
        },
      });
    } catch {}

    const welcomeIdemKey = reqKey ? `welcome:${reqKey}` : `welcome-initial:${userId}`;
    const emailRes = await sendAndTrackCustomerWelcomeEmail({
      userId,
      email,
      customerName: displayName,
      customerCode,
      includePasswordSetup: true,
      fallbackOrigin: requestOrigin,
      idempotencyKey: welcomeIdemKey,
      actorId: actor.user.id,
    });

    return ok({
      customer: {
        id: userId,
        customer_code: customerCode,
        display_name: displayName,
        email,
        phone,
        created_at: createdAuth.user.created_at,
        welcome_email_status: emailRes.ok ? "sent" : "failed",
        welcome_email_error: emailRes.ok ? "" : sanitizeEmailError(emailRes.error),
      },
      email_status: emailRes.ok ? "sent" : "failed",
      email_error: emailRes.ok ? "" : sanitizeEmailError(emailRes.error),
      message: emailRes.ok
        ? `Customer ${customerCode} created and welcome email sent to ${email}.`
        : `Customer ${customerCode} created, but welcome email failed (${sanitizeEmailError(emailRes.error)}). Use Resend Email in the table.`,
    });
  } catch (e) {
    return failure(e);
  }
}
