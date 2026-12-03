-- The server (service_role key) must be able to reach every table the admin screens use.
-- Some tables created in 202611170009 (coupons and others) never got this grant, so pages such as
-- Coupon Codes failed with "permission denied". Public / signed-in browser access is NOT changed.
-- Safe to run more than once.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
