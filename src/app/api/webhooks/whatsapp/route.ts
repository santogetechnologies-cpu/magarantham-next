import { NextResponse } from 'next/server';
import { service } from '@/lib/server';
import { pickReply, sendWhatsAppText, verifySignature, type WaSettings } from '@/lib/whatsapp-cloud';

/**
 * Meta WhatsApp Business Webhook:
 * Handles webhook verification (GET) and delivery status receipts (POST).
 */

export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge');

  const verifyToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || 'magarantham_whatsapp_verify_token';

  if (mode === 'subscribe' && token === verifyToken) {
    return new Response(challenge, { status: 200 });
  }

  return new Response('Forbidden', { status: 403 });
}

export async function POST(req: Request) {
  try {
    const raw = await req.text();
    const body = JSON.parse(raw);
    const signed = verifySignature(raw, req.headers.get('x-hub-signature-256'));
    if (process.env.WHATSAPP_APP_SECRET && !signed) return new Response('Forbidden', { status: 403 });

    // Meta sends changes array in entry
    const entries = body.entry || [];
    const db = service();

    for (const entry of entries) {
      const changes = entry.changes || [];
      for (const change of changes) {
        // Incoming customer messages: automatic replies (only for signed requests, and only when switched on)
        if (signed) {
          const { data: ws } = await db.from('whatsapp_settings').select('*').eq('id', true).maybeSingle();
          const cfg = ws as WaSettings | null;
          const numberId = cfg?.phone_number_id || process.env.WHATSAPP_PHONE_NUMBER_ID || '';
          for (const m of change.value?.messages || []) {
            if (!cfg || m.type !== 'text' || !numberId) continue;
            const from = String(m.from || '').replace(/\D/g, '').slice(0, 20);
            const text = String(m.text?.body || '').slice(0, 1000);
            if (!from) continue;
            const { count } = await db.from('whatsapp_log').select('id', { count: 'exact', head: true }).eq('phone', from).eq('direction', 'in');
            await db.from('whatsapp_log').insert({ direction: 'in', phone: from, body: text, kind: 'message' });
            const reply = cfg.provider === 'meta_cloud' ? pickReply(cfg, text, (count || 0) === 0) : null;
            if (!reply) continue;
            const sent = await sendWhatsAppText(numberId, from, reply.body);
            await db.from('whatsapp_log').insert({ direction: 'out', phone: from, body: reply.body, kind: reply.kind, ok: sent.ok, error: sent.error });
          }
        }
        const statuses = change.value?.statuses || [];
        for (const st of statuses) {
          const messageId = st.id;
          const status = st.status; // 'sent' | 'delivered' | 'read' | 'failed'

          if (messageId) {
            let dbStatus: 'sent' | 'delivered' | 'failed' | null = null;
            if (status === 'delivered' || status === 'read') {
              dbStatus = 'delivered';
            } else if (status === 'sent') {
              dbStatus = 'sent';
            } else if (status === 'failed') {
              dbStatus = 'failed';
            }

            if (dbStatus) {
              const upd: Record<string, unknown> = {
                status: dbStatus,
                updated_at: new Date().toISOString(),
              };
              if (dbStatus === 'delivered') {
                upd.delivered_at = new Date().toISOString();
              }
              if (status === 'failed' && st.errors?.[0]?.message) {
                upd.error_message = st.errors[0].message;
              }

              await db
                .from('whatsapp_notifications')
                .update(upd)
                .eq('whatsapp_message_id', messageId);
            }
          }
        }
      }
    }

    return NextResponse.json({ status: 'ok' });
  } catch (err) {
    console.warn('[WhatsApp Webhook] Error processing event:', (err as Error).message);
    return NextResponse.json({ status: 'error' }, { status: 200 });
  }
}
