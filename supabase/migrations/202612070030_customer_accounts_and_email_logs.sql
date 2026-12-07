-- 202612070030_customer_accounts_and_email_logs.sql
-- Adds unique customer IDs, welcome email status tracking on profiles,
-- and an idempotent customer email delivery log table.

create sequence if not exists public.customer_code_seq start with 1 increment by 1;

create or replace function public.next_customer_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select 'CUS-' || lpad(nextval('public.customer_code_seq')::text, 4, '0');
$$;

alter table public.profiles
  add column if not exists customer_code text,
  add column if not exists welcome_email_status text not null default 'not_sent',
  add column if not exists welcome_email_sent_at timestamptz,
  add column if not exists welcome_email_error text not null default '';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_welcome_email_status_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_welcome_email_status_check
      check (welcome_email_status in ('not_sent', 'pending', 'sent', 'failed'));
  end if;
end $$;

create unique index if not exists profiles_customer_code_uidx
  on public.profiles(customer_code)
  where customer_code is not null;

-- Backfill unique customer codes for existing customer accounts
do $$
declare
  rec record;
begin
  for rec in
    select id
    from public.profiles
    where role = 'customer'
      and (customer_code is null or customer_code = '')
    order by created_at asc, id asc
  loop
    update public.profiles
    set customer_code = public.next_customer_code()
    where id = rec.id
      and (customer_code is null or customer_code = '');
  end loop;
end $$;

-- Automatically assign customer_code when a customer profile is created
create or replace function private.assign_customer_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'customer' and (new.customer_code is null or new.customer_code = '') then
    new.customer_code := public.next_customer_code();
  end if;
  return new;
end $$;

drop trigger if exists profiles_assign_customer_code on public.profiles;
create trigger profiles_assign_customer_code
  before insert or update of role on public.profiles
  for each row
  execute function private.assign_customer_code();

-- Email delivery audit / idempotency log (service-role only)
create table if not exists public.email_delivery_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  email text not null,
  email_type text not null check (email_type in ('welcome', 'password_reset', 'password_changed')),
  status text not null check (status in ('sent', 'failed')),
  provider_id text not null default '',
  error_message text not null default '',
  idempotency_key text unique,
  created_at timestamptz not null default now()
);

create index if not exists email_delivery_logs_user_idx
  on public.email_delivery_logs(user_id, created_at desc);

alter table public.email_delivery_logs enable row level security;
revoke all on public.email_delivery_logs from public, anon, authenticated;
grant all on public.email_delivery_logs to service_role;
