-- WhatsApp automation: auto-replies, event messages, offers. Ready for the Meta WhatsApp Cloud API.
-- Until Meta is connected, staff send messages with "Open WhatsApp" (wa.me); nothing is sent automatically.
-- Secrets (access token, app secret, verify token) live in hosting environment variables, never in this table.

create table if not exists public.whatsapp_settings (
 id boolean primary key default true check (id),
 provider text not null default 'manual' check (provider in ('manual', 'meta_cloud')),
 phone_number_id text not null default '' check (length(phone_number_id) <= 40),
 business_account_id text not null default '' check (length(business_account_id) <= 40),
 display_phone text not null default '' check (length(display_phone) <= 20),
 auto_reply boolean not null default false,
 greeting text not null default E'Vanakkam 🙏 Welcome to Magarantham Silks! Reply *SAREES* to see our collection, *OFFERS* for today''s offers, or *HOURS* for shop timings.' check (length(greeting) <= 1000),
 away_enabled boolean not null default false,
 away_message text not null default E'Thank you for messaging Magarantham Silks 🙏 We are away right now and will reply when the shop opens.' check (length(away_message) <= 1000),
 hours_from text not null default '10:00' check (hours_from ~ '^[0-2][0-9]:[0-5][0-9]$'),
 hours_to text not null default '21:00' check (hours_to ~ '^[0-2][0-9]:[0-5][0-9]$'),
 rules jsonb not null default '[]' check (jsonb_typeof(rules) = 'array' and jsonb_array_length(rules) <= 50),
 triggers jsonb not null default '{"pos_bill":true,"order_placed":true,"payment_received":true,"order_dispatched":true,"order_delivered":false,"review_request":false}' check (jsonb_typeof(triggers) = 'object'),
 updated_by uuid,
 updated_at timestamptz not null default now()
);
insert into public.whatsapp_settings (id) values (true) on conflict (id) do nothing;

create table if not exists public.whatsapp_offers (
 id uuid primary key default gen_random_uuid(),
 title text not null check (length(title) between 1 and 120),
 message text not null check (length(message) between 1 and 2000),
 audience text not null default 'all' check (audience in ('all', 'pos_customers', 'online_customers', 'bulk_leads')),
 status text not null default 'draft' check (status in ('draft', 'scheduled', 'sent')),
 scheduled_for timestamptz,
 sent_count int not null default 0 check (sent_count >= 0),
 sent_at timestamptz,
 created_by uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists whatsapp_offers_created on public.whatsapp_offers (created_at desc);

-- Log of automatic messages (Meta mode) so staff can see what was sent and why.
create table if not exists public.whatsapp_log (
 id uuid primary key default gen_random_uuid(),
 direction text not null check (direction in ('in', 'out')),
 phone text not null check (length(phone) <= 20),
 body text not null check (length(body) <= 4000),
 kind text not null default 'auto_reply',
 ok boolean not null default true,
 error text not null default '',
 created_at timestamptz not null default now()
);
create index if not exists whatsapp_log_created on public.whatsapp_log (created_at desc);

alter table public.whatsapp_settings enable row level security;
alter table public.whatsapp_offers enable row level security;
alter table public.whatsapp_log enable row level security;
revoke all on public.whatsapp_settings, public.whatsapp_offers, public.whatsapp_log from public, anon, authenticated;
grant all on public.whatsapp_settings, public.whatsapp_offers, public.whatsapp_log to service_role;

-- More editable message templates (same table as the POS / order messages).
insert into public.message_templates (key, body) values
 ('order_confirmed_whatsapp', E'Vanakkam {customer_name} 🙏\n\nYour order *#{order_no}* with {store_name} is confirmed. Total: *{total}*.\n\n{items}\n\nWe are packing it with care 💐'),
 ('payment_received_whatsapp', E'Vanakkam {customer_name} 🙏\n\nWe have received your payment of *{total}* for order *#{order_no}*. Thank you!\n{store_phone}'),
 ('order_delivered_whatsapp', E'Vanakkam {customer_name} 🙏\n\nYour {store_name} order *#{order_no}* has been delivered. We hope you love it 💐'),
 ('review_request_whatsapp', E'Vanakkam {customer_name} 🙏\n\nThank you for shopping with {store_name}. If you liked your saree, a short review means the world to us 💐\n{store_phone}'),
 ('offer_whatsapp', E'Vanakkam {customer_name} 🙏\n\n✨ Special offer at {store_name}! ✨\n\nVisit us or message us to know more.\n{store_phone}')
on conflict (key) do nothing;
