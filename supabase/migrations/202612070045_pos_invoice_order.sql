-- Keep POS invoice numbers strictly sequential (no skipped numbers when bills are cleared or trailing bills deleted).

create or replace function public.pos_checkout(
  p_actor uuid,
  p_key uuid,
  p_cart jsonb,
  p_customer jsonb,
  p_discount bigint,
  p_tenders jsonb,
  p_cash_received bigint,
  p_bank_checked boolean
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.pos_settings;
  pr public.products;
  o public.pos_sales;
  line record;
  t jsonb;
  items jsonb := '[]';
  subtotal bigint := 0;
  tax bigint;
  total bigint;
  tender_total bigint := 0;
  cash bigint := 0;
  unit int;
  fingerprint text;
  offer_id uuid;
  offer_title text;
  offer_paise bigint := 0;
  cand public.offers;
  d bigint;
  key uuid := gen_random_uuid();
  serial bigint;
  inv text;
  alloc jsonb;
begin
  if not private.can_actor(p_actor, 'pos') then raise exception 'FORBIDDEN'; end if;
  fingerprint := encode(sha256(convert_to(p_cart::text || p_customer::text || p_discount::text || p_tenders::text || p_cash_received::text || p_bank_checked::text, 'UTF8')), 'hex');
  perform pg_advisory_xact_lock(hashtext('pos:' || p_actor::text));
  select * into o from public.pos_sales where cashier_id = p_actor and request_key = p_key;
  if found then
    if o.request_hash <> fingerprint then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
    return o.id;
  end if;
  select * into s from public.pos_settings where id;
  if not s.enabled then raise exception 'POS_DISABLED'; end if;
  if jsonb_typeof(p_cart) <> 'array' or jsonb_array_length(p_cart) not between 1 and 100 then raise exception 'INVALID_CART'; end if;
  if length(coalesce(p_customer->>'name', '')) > 80 or length(coalesce(p_customer->>'phone', '')) > 25 then raise exception 'INVALID_CUSTOMER'; end if;
  if (select count(distinct x->>'product_id') from jsonb_array_elements(p_cart) x) <> jsonb_array_length(p_cart) then raise exception 'DUPLICATE_ITEM'; end if;

  for line in
    select (x->>'product_id')::uuid pid, (x->>'quantity')::numeric qty, x->'unit_ids' units, x->'colours' colours
    from jsonb_array_elements(p_cart) x
    order by (x->>'product_id')::uuid
  loop
    if line.qty is null or line.qty <> trunc(line.qty) or line.qty not between 1 and 100 then raise exception 'INVALID_QUANTITY'; end if;
    select * into pr from public.products where id = line.pid for update;
    if not found or not private.product_visible(pr) then raise exception 'PRODUCT_UNAVAILABLE'; end if;
    if pr.price_paise <= 0 then raise exception 'PRICE_NOT_SET'; end if;
    if pr.stock_on_hand - pr.reserved < line.qty then raise exception 'OUT_OF_STOCK'; end if;
    if line.units is not null and (jsonb_typeof(line.units) <> 'array' or jsonb_array_length(line.units) not in (0, line.qty::int)) then raise exception 'BARCODE_QUANTITY_MISMATCH'; end if;
    if coalesce(jsonb_array_length(line.units), 0) > 0 and (
      select count(distinct u.id)
      from public.product_units u
      where u.product_id = pr.id
        and u.state = 'in_stock'
        and u.id in (select value::bigint from jsonb_array_elements_text(line.units))
    ) <> line.qty then
      raise exception 'UNIT_UNAVAILABLE';
    end if;
    alloc := private.colour_allocation(pr, line.qty::int, line.colours);
    unit := private.product_price(pr);
    subtotal := subtotal + unit::bigint * line.qty::int;
    items := items || jsonb_build_array(jsonb_build_object(
      'product_id', pr.id,
      'sku', pr.sku,
      'barcode', pr.barcode,
      'name', pr.name,
      'quantity', line.qty::int,
      'unit_paise', unit,
      'line_paise', unit::bigint * line.qty::int,
      'unit_ids', coalesce(line.units, '[]'),
      'colours', alloc
    ));
  end loop;

  for cand in
    select *
    from public.offers
    where code is null
      and active
      and apply_in_pos
      and (starts_at is null or starts_at <= now())
      and (ends_at is null or ends_at > now())
      and (max_uses is null or used_count < max_uses)
    order by priority desc, id
    for update
  loop
    d := private.offer_discount(cand, p_cart, subtotal, null);
    if d > offer_paise then offer_paise := d; offer_id := cand.id; offer_title := cand.title; end if;
  end loop;

  if p_discount > 0 and length(trim(coalesce(p_customer->>'discount_reason', ''))) < 3 then raise exception 'DISCOUNT_REASON_REQUIRED'; end if;
  if p_discount < 0 or p_discount > floor(subtotal::numeric * s.max_discount_bps / 10000) then raise exception 'DISCOUNT_LIMIT'; end if;
  if p_discount + offer_paise >= subtotal then raise exception 'INVALID_ORDER_TOTAL'; end if;

  tax := round((subtotal - offer_paise - p_discount)::numeric * s.tax_bps / 10000)::bigint;
  total := subtotal - offer_paise - p_discount + tax;
  if total <= 0 or total > 2000000000 then raise exception 'INVALID_ORDER_TOTAL'; end if;

  if jsonb_typeof(p_tenders) <> 'array' or jsonb_array_length(p_tenders) not between 1 and 3 then raise exception 'INVALID_TENDER'; end if;
  if (select count(distinct x->>'method') from jsonb_array_elements(p_tenders) x) <> jsonb_array_length(p_tenders) then raise exception 'INVALID_TENDER'; end if;
  for t in select * from jsonb_array_elements(p_tenders) loop
    if coalesce(t->>'method', '') not in ('cash', 'upi', 'card')
      or coalesce(t->>'amount_paise', '') !~ '^[0-9]+$'
      or (t->>'amount_paise')::numeric not between 1 and 2000000000 then
      raise exception 'INVALID_TENDER';
    end if;
    if t->>'method' <> 'cash' and (not p_bank_checked or length(coalesce(t->>'reference', '')) not between 6 and 100) then
      raise exception 'BANK_CHECK_REQUIRED';
    end if;
    tender_total := tender_total + (t->>'amount_paise')::bigint;
    if t->>'method' = 'cash' then cash := cash + (t->>'amount_paise')::bigint; end if;
  end loop;
  if tender_total <> total or p_cash_received < cash or (cash = 0 and p_cash_received <> 0) then raise exception 'TENDER_MISMATCH'; end if;

  -- Serialize invoice allocation and compute strictly sequential max(number) + 1.
  perform pg_advisory_xact_lock(hashtext('pos:invoice'));
  select coalesce(max(number), 0) + 1 into serial from public.pos_sales;
  perform setval(pg_get_serial_sequence('public.pos_sales', 'number'), serial, true);
  inv := s.invoice_prefix || '-' || lpad(serial::text, 6, '0');

  insert into public.pos_sales(
    id, number, cashier_id, request_key, request_hash, invoice_no,
    customer_name, customer_phone, business, items, tenders,
    subtotal_paise, discount_paise, tax_paise, total_paise, cash_received_paise, change_paise
  ) overriding system value values (
    key, serial, p_actor, p_key, fingerprint, inv,
    coalesce(p_customer->>'name', ''), coalesce(p_customer->>'phone', ''), to_jsonb(s) - 'enabled' - 'max_discount_bps', items, p_tenders,
    subtotal, offer_paise + p_discount, tax, total, p_cash_received, p_cash_received - cash
  );

  if offer_id is not null then update public.offers set used_count = used_count + 1 where id = offer_id; end if;
  perform set_config('store.sale_id', key::text, true);
  perform set_config('store.order_id', '', true);
  perform set_config('store.purchase_id', '', true);

  for line in
    select * from jsonb_to_recordset(items) as x(product_id uuid, quantity int, unit_ids jsonb, colours jsonb)
    order by product_id
  loop
    perform set_config('store.unit_ids', line.unit_ids::text, true);
    perform private.colour_apply(line.colours, -1);
    update public.products set stock_on_hand = stock_on_hand - line.quantity, updated_at = now() where id = line.product_id;
    insert into public.inventory_movements(product_id, actor_id, delta, reason)
    values (
      line.product_id,
      p_actor,
      -line.quantity,
      'POS sale ' || inv || coalesce(
        ' (' || nullif((
          select string_agg(case when c->>'colour' = '' then 'Undefined' else c->>'colour' end || ' x' || (c->>'quantity'), ', ')
          from jsonb_array_elements(line.colours) c
        ), '') || ')',
        ''
      )
    );
  end loop;

  update public.pos_sales
    set discount_reason = coalesce(p_customer->>'discount_reason', ''),
        pricing_snapshot = jsonb_build_object(
          'catalogue_prices', pos_sales.items,
          'walkin_discount_paise', p_discount,
          'offer_id', offer_id,
          'offer_title', offer_title,
          'offer_discount_paise', offer_paise,
          'max_discount_bps', s.max_discount_bps
        )
    where id = key;

  perform private.audit(p_actor, 'pos.completed', 'pos_sales', key::text, jsonb_build_object('invoice', inv, 'total_paise', total));
  return key;
end $$;

create or replace function public.pos_delete(p_actor uuid, p_sale uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.pos_sales;
  next_seq bigint;
  seq_name text;
begin
  if not exists (
    select 1
    from public.profiles p
    where p.id = p_actor
      and p.role = 'superadmin'
      and not p.suspended
  ) then
    raise exception 'FORBIDDEN';
  end if;
  select * into o from public.pos_sales where id = p_sale for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if o.status <> 'returned' then
    perform public.pos_return(p_actor, p_sale, 'Bill deleted by admin', 'DELETED-' || o.invoice_no);
  end if;
  update public.product_units set sale_id = null where sale_id = p_sale;
  perform private.audit(
    p_actor,
    'pos.deleted',
    'pos_sales',
    p_sale::text,
    jsonb_build_object(
      'invoice', o.invoice_no,
      'total_paise', o.total_paise,
      'was', o.status,
      'bill', to_jsonb(o)
    )
  );
  delete from public.pos_sales where id = p_sale;

  perform pg_advisory_xact_lock(hashtext('pos:invoice'));
  seq_name := pg_get_serial_sequence('public.pos_sales', 'number');
  select coalesce(max(number), 0) into next_seq from public.pos_sales;
  if next_seq = 0 then
    perform setval(seq_name, 1, false);
  else
    perform setval(seq_name, next_seq, true);
  end if;
end $$;

-- Sync sequence immediately to match current highest invoice number (1 when empty)
do $$
declare
  next_seq bigint;
  seq_name text;
begin
  seq_name := pg_get_serial_sequence('public.pos_sales', 'number');
  select coalesce(max(number), 0) into next_seq from public.pos_sales;
  if next_seq = 0 then
    perform setval(seq_name, 1, false);
  else
    perform setval(seq_name, next_seq, true);
  end if;
end $$;

revoke all on function public.pos_checkout(uuid, uuid, jsonb, jsonb, bigint, jsonb, bigint, boolean) from public, anon, authenticated;
grant execute on function public.pos_checkout(uuid, uuid, jsonb, jsonb, bigint, jsonb, bigint, boolean) to service_role;
revoke all on function public.pos_delete(uuid, uuid) from public, anon, authenticated;
grant execute on function public.pos_delete(uuid, uuid) to service_role;
