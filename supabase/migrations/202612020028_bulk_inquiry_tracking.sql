-- 202612020028_bulk_inquiry_tracking.sql
-- Bulk inquiries become trackable from first contact to delivery and close.
--   status: new -> contacted -> quoted -> confirmed -> dispatched -> delivered -> closed   (or cancelled)
-- Staff can record a note, the quoted amount, the expected delivery date and the delivered date.

alter table public.bulk_inquiries drop constraint if exists bulk_inquiries_status_check;
alter table public.bulk_inquiries add constraint bulk_inquiries_status_check
  check (status in ('new','contacted','quoted','confirmed','dispatched','delivered','closed','cancelled'));

alter table public.bulk_inquiries add column if not exists note text not null default '' check (length(note) <= 2000);
alter table public.bulk_inquiries add column if not exists quoted_paise bigint check (quoted_paise is null or quoted_paise between 0 and 2000000000);
alter table public.bulk_inquiries add column if not exists expected_on date;
alter table public.bulk_inquiries add column if not exists delivered_on date;
alter table public.bulk_inquiries add column if not exists closed_at timestamptz;
alter table public.bulk_inquiries add column if not exists updated_at timestamptz not null default now();
alter table public.bulk_inquiries add column if not exists updated_by uuid;

create index if not exists bulk_inquiries_status_created on public.bulk_inquiries(status, created_at desc);
