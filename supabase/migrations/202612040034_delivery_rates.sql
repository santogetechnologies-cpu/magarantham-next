-- Delivery (courier) charges per state, PIN area and number of sarees.
-- The best matching active rule wins:  PIN prefix + state  >  state  >  "All other states"  (state = '').
-- Charge = base charge + (per saree charge x number of sarees); free when the goods value reaches free_above.
-- With no matching rule the single shipping fee in Store Settings still applies, so nothing changes until rules exist.

create table if not exists public.delivery_rates (
 id uuid primary key default gen_random_uuid(),
 state text not null default '' check (length(state) <= 80),
 pin_prefix text not null default '' check (pin_prefix ~ '^[0-9]{0,6}$'),
 min_qty int not null default 1 check (min_qty between 1 and 100000),
 max_qty int check (max_qty is null or max_qty >= min_qty),
 base_paise int not null default 0 check (base_paise between 0 and 100000000),
 per_saree_paise int not null default 0 check (per_saree_paise between 0 and 100000000),
 free_above_paise int not null default 0 check (free_above_paise between 0 and 2000000000),
 courier text not null default '' check (length(courier) <= 80),
 active boolean not null default true,
 updated_by uuid,
 updated_at timestamptz not null default now()
);
create unique index if not exists delivery_rates_unique on public.delivery_rates (lower(state), pin_prefix, min_qty);
alter table public.delivery_rates enable row level security;
revoke all on public.delivery_rates from public, anon, authenticated;
grant all on public.delivery_rates to service_role;

create or replace function private.delivery_rule(p_state text, p_pin text, p_qty int) returns public.delivery_rates language sql stable security definer set search_path='' as $$
 select r.* from public.delivery_rates r
  where r.active
    and (r.state = '' or lower(r.state) = lower(trim(coalesce(p_state, ''))))
    and (r.pin_prefix = '' or coalesce(p_pin, '') like r.pin_prefix || '%')
    and p_qty >= r.min_qty and (r.max_qty is null or p_qty <= r.max_qty)
  order by (r.state <> '') desc, length(r.pin_prefix) desc, r.min_qty desc, r.id
  limit 1
$$;

create or replace function private.delivery_charge(p_state text, p_pin text, p_qty int, p_goods bigint) returns int language plpgsql stable security definer set search_path='' as $$
declare r public.delivery_rates; s public.store_settings; total bigint;
begin
 r := private.delivery_rule(p_state, p_pin, p_qty);
 if r.id is null then
  select * into s from public.store_settings where id;
  return case when s.free_shipping_above_paise > 0 and p_goods >= s.free_shipping_above_paise then 0 else s.shipping_paise end;
 end if;
 if r.free_above_paise > 0 and p_goods >= r.free_above_paise then return 0; end if;
 total := r.base_paise::bigint + r.per_saree_paise::bigint * p_qty;
 return least(total, 100000000)::int;
end $$;

-- What the customer sees before ordering. Uses the same rules as create_checkout.
create or replace function public.checkout_quote(p_customer uuid, p_cart jsonb, p_state text, p_pin text, p_coupon text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.store_settings; pr public.products; off public.offers; cand public.offers; r public.delivery_rates; line record;
 subtotal bigint := 0; discount bigint := 0; d bigint; qty int := 0; shipping int; tax bigint; coupon_ok boolean := true;
begin
 if jsonb_typeof(p_cart) <> 'array' or jsonb_array_length(p_cart) not between 1 and 20 then raise exception 'INVALID_CART'; end if;
 select * into s from public.store_settings where id;
 for line in select (x->>'product_id')::uuid pid, (x->>'quantity')::int q from jsonb_array_elements(p_cart) x loop
  if line.q is null or line.q not between 1 and 20 then raise exception 'INVALID_QUANTITY'; end if;
  select * into pr from public.products where id = line.pid;
  if not found or not pr.published or pr.price_paise <= 0 then raise exception 'PRODUCT_UNAVAILABLE'; end if;
  subtotal := subtotal + private.product_price(pr)::bigint * line.q;
  qty := qty + line.q;
 end loop;
 if p_coupon is not null and trim(p_coupon) <> '' then
  select * into off from public.offers where code = upper(trim(p_coupon));
  d := case when off.id is null then 0 else private.offer_discount(off, p_cart, subtotal, p_customer) end;
  if d > 0 then discount := d; else coupon_ok := false; end if;
 else
  for cand in select * from public.offers where code is null and active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()) and (max_uses is null or used_count < max_uses) order by priority desc, id loop
   d := private.offer_discount(cand, p_cart, subtotal, p_customer);
   if d > discount then discount := d; end if;
  end loop;
 end if;
 r := private.delivery_rule(p_state, p_pin, qty);
 shipping := private.delivery_charge(p_state, p_pin, qty, subtotal - discount);
 tax := round((subtotal - discount)::numeric * s.tax_bps / 10000)::bigint;
 return jsonb_build_object('quantity', qty, 'subtotal_paise', subtotal, 'discount_paise', discount, 'shipping_paise', shipping,
  'tax_paise', tax, 'total_paise', subtotal - discount + shipping + tax, 'courier', coalesce(r.courier, ''),
  'free_above_paise', coalesce(r.free_above_paise, s.free_shipping_above_paise), 'coupon_ok', coupon_ok);
end $$;

-- Same checkout as before; only the delivery charge line changed.
create or replace function public.create_checkout(
  p_customer uuid, p_key uuid, p_cart jsonb, p_address jsonb, p_channel text, p_coupon text default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  s public.store_settings; o public.orders; pr public.products; c public.product_colours; off public.offers; cand public.offers;
  line record; fingerprint text; oid uuid := gen_random_uuid();
  subtotal bigint := 0; discount bigint := 0; shipping int; tax bigint; unit int; total bigint; selected_offer uuid; d bigint;
begin
  perform pg_advisory_xact_lock_shared(761117030);
  if not exists(select 1 from public.profiles where id = p_customer and not suspended) then raise exception 'ACCOUNT_DISABLED'; end if;
  select * into s from public.store_settings where id;
  if not s.ordering_enabled then raise exception 'ORDERING_DISABLED'; end if;
  if p_channel not in ('whatsapp', 'upi', 'razorpay') then raise exception 'INVALID_CHANNEL'; end if;
  if (p_channel = 'whatsapp' and s.checkout_mode = 'online_only') or
     (p_channel <> 'whatsapp' and s.checkout_mode = 'whatsapp_only') or
     (p_channel = 'upi' and s.online_method <> 'manual_upi' and s.online_method <> 'razorpay_upi' and coalesce(s.upi_id, '') = '') or
     (p_channel = 'razorpay' and s.online_method <> 'razorpay_upi') then
    raise exception 'CHANNEL_DISABLED';
  end if;
  if jsonb_typeof(p_cart) <> 'array' or jsonb_array_length(p_cart) not between 1 and 20 then raise exception 'INVALID_CART'; end if;
  if jsonb_typeof(p_address) <> 'object' or length(coalesce(p_address->>'name', '')) < 2 or length(coalesce(p_address->>'phone', '')) < 7 or
     length(coalesce(p_address->>'line1', '')) < 4 or coalesce(p_address->>'pin', '') !~ '^[1-9][0-9]{5}$' then
    raise exception 'INVALID_ADDRESS';
  end if;

  fingerprint := encode(sha256(convert_to(p_cart::text || p_address::text || p_channel || coalesce(p_coupon, ''), 'UTF8')), 'hex');
  perform pg_advisory_xact_lock(hashtext(p_customer::text));
  select * into o from public.orders where customer_id = p_customer and checkout_key = p_key;
  if found then
    if o.request_hash <> fingerprint then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
    return o.id;
  end if;
  if (select count(*) from public.orders where customer_id = p_customer and stock_state = 'reserved') >= 10 then raise exception 'TOO_MANY_PENDING_ORDERS'; end if;
  if exists(select 1 from jsonb_array_elements(p_cart) x where jsonb_typeof(x->'quantity') <> 'number' or (x->>'quantity') !~ '^[0-9]+$' or (x->>'quantity')::numeric not between 1 and 20) then
    raise exception 'INVALID_QUANTITY';
  end if;
  if exists(select 1 from jsonb_array_elements(p_cart) x where coalesce(x->>'colour_id', '') !~ '^[0-9a-fA-F-]{36}$') then raise exception 'COLOUR_REQUIRED'; end if;
  if (select count(distinct (x->>'product_id') || ':' || (x->>'colour_id')) from jsonb_array_elements(p_cart) x) <> jsonb_array_length(p_cart) then raise exception 'DUPLICATE_ITEM'; end if;
  if p_coupon is not null and trim(p_coupon) <> '' then
    select * into off from public.offers where code = upper(trim(p_coupon)) for update;
    if not found then raise exception 'INVALID_COUPON'; end if;
  end if;

  for line in select (x->>'product_id')::uuid pid, (x->>'colour_id')::uuid cid, (x->>'quantity')::int qty
              from jsonb_array_elements(p_cart) x order by (x->>'product_id')::uuid, (x->>'colour_id')::uuid loop
    select * into pr from public.products where id = line.pid for update;
    if not found or not pr.published or not private.product_visible(pr) then raise exception 'PRODUCT_UNAVAILABLE'; end if;
    if pr.price_paise <= 0 then raise exception 'PRICE_NOT_SET'; end if;
    select * into c from public.product_colours where id = line.cid and product_id = pr.id for update;
    if not found or c.image_path = '' then raise exception 'COLOUR_UNAVAILABLE'; end if;
    if c.quantity - c.reserved < line.qty or pr.stock_on_hand - pr.reserved < line.qty then raise exception 'OUT_OF_STOCK'; end if;
    unit := private.product_price(pr);
    subtotal := subtotal + unit::bigint * line.qty;
  end loop;

  if p_coupon is not null and trim(p_coupon) <> '' then
    d := private.offer_discount(off, p_cart, subtotal, p_customer);
    if d <= 0 then raise exception 'COUPON_NOT_ELIGIBLE'; end if;
    selected_offer := off.id; discount := d;
  else
    for cand in select * from public.offers where code is null and active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()) and (max_uses is null or used_count < max_uses) order by priority desc, id for update loop
      d := private.offer_discount(cand, p_cart, subtotal, p_customer);
      if d > discount then discount := d; selected_offer := cand.id; end if;
    end loop;
  end if;
  if selected_offer is not null then update public.offers set used_count = used_count + 1 where id = selected_offer; end if;

  -- Delivery charge: the rule for the customer's state / PIN and number of sarees (Admin → Shipping).
  shipping := private.delivery_charge(p_address->>'state', p_address->>'pin',
    (select coalesce(sum((x->>'quantity')::int), 0)::int from jsonb_array_elements(p_cart) x), subtotal - discount);
  tax := round((subtotal - discount)::numeric * s.tax_bps / 10000)::bigint;
  total := subtotal - discount + shipping + tax;
  if total <= 0 or total > 2000000000 then raise exception 'INVALID_ORDER_TOTAL'; end if;

  insert into public.orders(id, customer_id, checkout_key, request_hash, channel, address, customer_phone,
    subtotal_paise, discount_paise, shipping_paise, tax_paise, total_paise, offer_id, coupon_counted, expires_at)
  values (oid, p_customer, p_key, fingerprint, p_channel, p_address, coalesce(p_address->>'phone', ''),
    subtotal, discount, shipping, tax, total, selected_offer, selected_offer is not null, now() + make_interval(mins => s.reservation_minutes));

  for line in select (x->>'product_id')::uuid pid, (x->>'colour_id')::uuid cid, (x->>'quantity')::int qty
              from jsonb_array_elements(p_cart) x order by (x->>'product_id')::uuid, (x->>'colour_id')::uuid loop
    select * into pr from public.products where id = line.pid;
    select * into c from public.product_colours where id = line.cid;
    unit := private.product_price(pr);
    insert into public.order_items(order_id, product_id, name, image_path, quantity, unit_price_paise, list_price_paise, line_total_paise, colour_id, colour)
    values (oid, pr.id, pr.name, coalesce(nullif(c.image_path, ''), pr.image_path), line.qty, unit, pr.price_paise, unit::bigint * line.qty, c.id, c.colour);
    update public.products set reserved = reserved + line.qty where id = pr.id;
    update public.product_colours set reserved = reserved + line.qty, updated_at = now() where id = c.id;
  end loop;

  insert into public.order_events(order_id, actor_id, message) values (oid, p_customer, 'Order created. Waiting for payment.');
  perform private.notify(oid, 'Order received', 'Your order was saved. Complete your selected payment step.');
  return oid;
end $$;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.checkout_quote(uuid, jsonb, text, text, text), public.create_checkout(uuid, uuid, jsonb, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.checkout_quote(uuid, jsonb, text, text, text), public.create_checkout(uuid, uuid, jsonb, jsonb, text, text) to service_role;
