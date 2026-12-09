-- Enable default 5% GST on existing sarees that still had gst_enabled = false
-- from the initial product GST rollout, while keeping future toggles under admin control.

alter table public.products alter column gst_enabled set default true;
alter table public.products alter column gst_bps set default 500;

update public.products
set gst_enabled = true,
    gst_bps = 500
where gst_enabled = false;
