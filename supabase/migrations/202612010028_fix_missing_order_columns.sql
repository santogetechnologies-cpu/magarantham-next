-- 202612010028_fix_missing_order_columns.sql
-- Ensure all columns & notification tables required by create_checkout(), invoices,
-- WhatsApp confirmations, and customer profiles exist idempotently.

-- 1. Profiles: phone & avatar_url
alter table public.profiles add column if not exists phone text not null default '';
alter table public.profiles add column if not exists phone_confirmed_at timestamptz;
alter table public.profiles add column if not exists avatar_url text not null default '';
create index if not exists profiles_phone_idx on public.profiles(phone) where phone <> '';

-- 2. Addresses: is_default
alter table public.addresses add column if not exists is_default boolean not null default false;

-- 3. Store settings: GSTIN, address, invoice prefix
alter table public.store_settings add column if not exists gstin text not null default '';
alter table public.store_settings add column if not exists store_address text not null default 'Tiruppur & Kanchipuram, Tamil Nadu, India';
alter table public.store_settings add column if not exists invoice_prefix text not null default 'MS-INV-';

-- 4. Orders: customer_phone, invoice & WhatsApp status columns
alter table public.orders add column if not exists customer_phone text not null default '';
create index if not exists orders_customer_phone_idx on public.orders(customer_phone) where customer_phone <> '';
alter table public.orders add column if not exists invoice_number text not null default '';
alter table public.orders add column if not exists invoice_pdf_url text not null default '';
alter table public.orders add column if not exists whatsapp_status text not null default 'pending' check (whatsapp_status in ('pending','sent','delivered','failed'));
alter table public.orders add column if not exists whatsapp_sent_at timestamptz;
alter table public.orders add column if not exists whatsapp_error text not null default '';

-- 5. WhatsApp notifications table & invoices storage bucket
create table if not exists public.whatsapp_notifications (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  customer_id uuid references public.profiles(id) on delete set null,
  recipient_phone text not null,
  template_name text not null default 'order_confirmation',
  status text not null default 'pending' check (status in ('pending','sent','delivered','failed')),
  whatsapp_message_id text,
  pdf_storage_path text,
  error_message text,
  attempts int not null default 0,
  last_attempt_at timestamptz,
  sent_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists unique_whatsapp_order_confirmation on public.whatsapp_notifications(order_id);
create index if not exists whatsapp_notifications_status_idx on public.whatsapp_notifications(status);
create index if not exists whatsapp_notifications_customer_idx on public.whatsapp_notifications(customer_id);

alter table public.whatsapp_notifications enable row level security;

do $$ begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'whatsapp_notifications' and policyname = 'whatsapp_notifications_owner'
  ) then
    create policy whatsapp_notifications_owner on public.whatsapp_notifications
      for select using (
        customer_id = auth.uid() or
        private.can_actor(auth.uid(), 'orders')
      );
  end if;
end $$;

grant all on public.whatsapp_notifications to service_role;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('invoices', 'invoices', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

-- 6. Admin real-time order notifications table
create table if not exists public.admin_notifications (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  order_number bigint not null,
  customer_name text not null default 'Customer',
  customer_phone text not null default '',
  item_count int not null default 1,
  total_paise bigint not null default 0,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists admin_notifications_unread_idx on public.admin_notifications(is_read, created_at desc);

alter table public.admin_notifications enable row level security;

do $$ begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'admin_notifications' and policyname = 'admin_notifications_staff'
  ) then
    create policy admin_notifications_staff on public.admin_notifications
      for all using (private.can_actor(auth.uid(), 'orders'));
  end if;
end $$;

grant all on public.admin_notifications to service_role;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.admin_notifications;
  end if;
exception when others then null;
end $$;
