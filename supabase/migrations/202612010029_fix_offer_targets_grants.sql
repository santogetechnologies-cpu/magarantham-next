-- 202612010029_fix_offer_targets_grants.sql
-- Ensure service_role has required table privileges on public.offer_targets
-- while keeping Row Level Security enabled and blocking direct public/anon access.

alter table if exists public.offer_targets enable row level security;

revoke all on public.offer_targets from public, anon, authenticated;
grant all on public.offer_targets to service_role;
