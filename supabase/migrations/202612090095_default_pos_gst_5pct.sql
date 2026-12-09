-- Set default POS GST rate to 5% (500 bps) for all sarees;
-- superadmin can still adjust it up or down from POS Billing at any time.

alter table public.pos_settings
  alter column tax_bps set default 500;

update public.pos_settings
set tax_bps = 500,
    updated_at = now()
where id
  and tax_bps = 0;
