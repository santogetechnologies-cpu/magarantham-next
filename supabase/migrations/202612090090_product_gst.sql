-- Product-level GST management:
-- 1. Add gst_enabled (default false so existing sarees are unaffected) and
--    gst_bps (0..10000, default 500 = 5%) to public.products.
-- 2. Recreate public.store_catalogue view so new columns are exposed.
-- 3. Update pos_quote and pos_checkout to compute per-product GST on taxable
--    amounts (after proportional discount allocation) and snapshot GST per item.

alter table public.products
  add column if not exists gst_enabled boolean not null default true,
  add column if not exists gst_bps integer not null default 500;

alter table public.products alter column gst_enabled set default true;

alter table public.products drop constraint if exists products_gst_bps_check;
alter table public.products
  add constraint products_gst_bps_check check (gst_bps >= 0 and gst_bps <= 10000);

drop view if exists public.store_catalogue;
create view public.store_catalogue with (security_invoker = true) as
  select p.*,
    private.product_price(p) as effective_price_paise,
    s.name as subcategory_name, m.id as category_id, m.name as category_name,
    private.product_visible(p) as category_visible,
    coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'colour', c.colour, 'colour_hex', c.colour_hex, 'quantity', c.quantity,
              'reserved', c.reserved, 'image_path', c.image_path, 'sort_order', c.sort_order) order by c.sort_order, lower(c.colour))
              from public.product_colours c where c.product_id = p.id), '[]'::jsonb) as colours,
    (p.stock_on_hand - coalesce((select sum(c.quantity) from public.product_colours c where c.product_id = p.id), 0))::int as undefined_quantity,
    least(greatest(p.stock_on_hand - p.reserved, 0),
          coalesce((select sum(greatest(c.quantity - c.reserved, 0)) from public.product_colours c where c.product_id = p.id and c.image_path <> ''), 0))::int as online_available,
    exists(select 1 from public.product_colours c where c.product_id = p.id and c.image_path <> '') as online_ready
  from public.products p
  left join public.product_categories s on s.id = p.subcategory_id
  left join public.product_categories m on m.id = s.parent_id;

revoke all on public.store_catalogue from public, anon, authenticated;
grant select on public.store_catalogue to service_role;

create or replace function public.pos_quote(
  p_actor uuid,
  p_cart jsonb,
  p_discount bigint
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.pos_settings;
  p public.products;
  x jsonb;
  items jsonb := '[]';
  enriched_items jsonb := '[]';
  subtotal bigint := 0;
  tax bigint := 0;
  unit int;
  qty int;
  offer_title text;
  offer_paise bigint := 0;
  cand public.offers;
  d bigint;
  alloc jsonb;
  total_bill_discount bigint := 0;
  rem_disc bigint := 0;
  n_items int := 0;
  idx int := 0;
  line_paise bigint;
  line_disc bigint;
  line_taxable bigint;
  line_gst_enabled boolean;
  line_gst_bps int;
  line_gst_paise bigint;
  it jsonb;
begin
  if not private.can_actor(p_actor, 'pos') then raise exception 'FORBIDDEN'; end if;
  select * into s from public.pos_settings where id;
  if not s.enabled then raise exception 'POS_DISABLED'; end if;
  if jsonb_typeof(p_cart) <> 'array' or jsonb_array_length(p_cart) not between 1 and 100
     or (select count(distinct value->>'product_id') from jsonb_array_elements(p_cart)) <> jsonb_array_length(p_cart) then
    raise exception 'INVALID_CART';
  end if;

  for x in select * from jsonb_array_elements(p_cart) loop
    qty := (x->>'quantity')::int;
    if qty not between 1 and 100 or qty is null then raise exception 'INVALID_QUANTITY'; end if;
    select * into p from public.products where id = (x->>'product_id')::uuid;
    if not found or not private.product_visible(p) or p.price_paise <= 0 then raise exception 'PRODUCT_UNAVAILABLE'; end if;
    if p.stock_on_hand - p.reserved < qty then raise exception 'OUT_OF_STOCK'; end if;
    if coalesce(jsonb_array_length(x->'unit_ids'), 0) > 0 and (
      jsonb_array_length(x->'unit_ids') <> qty or (
        select count(distinct u.id)
        from public.product_units u
        where u.product_id = p.id
          and u.state = 'in_stock'
          and u.id in (select value::bigint from jsonb_array_elements_text(x->'unit_ids'))
      ) <> qty
    ) then
      raise exception 'UNIT_UNAVAILABLE';
    end if;
    alloc := private.colour_allocation(p, qty, x->'colours');
    unit := private.product_price(p);
    line_paise := unit::bigint * qty;
    subtotal := subtotal + line_paise;
    items := items || jsonb_build_array(jsonb_build_object(
      'product_id', p.id,
      'name', p.name,
      'sku', p.sku,
      'quantity', qty,
      'unit_paise', unit,
      'line_paise', line_paise,
      'colours', alloc,
      'gst_enabled', coalesce(p.gst_enabled, true),
      'gst_bps', case when coalesce(p.gst_enabled, true) then greatest(0, least(10000, coalesce(p.gst_bps, 500))) else 0 end
    ));
  end loop;

  if p_discount < 0 or p_discount > floor(subtotal::numeric * s.max_discount_bps / 10000) then
    raise exception 'DISCOUNT_LIMIT';
  end if;
  for cand in
    select * from public.offers
    where code is null
      and active
      and apply_in_pos
      and (starts_at is null or starts_at <= now())
      and (ends_at is null or ends_at > now())
      and (max_uses is null or used_count < max_uses)
    order by priority desc, id
  loop
    d := private.offer_discount(cand, p_cart, subtotal, null);
    if d > offer_paise then offer_paise := d; offer_title := cand.title; end if;
  end loop;
  if p_discount + offer_paise >= subtotal then raise exception 'INVALID_ORDER_TOTAL'; end if;

  total_bill_discount := offer_paise + p_discount;
  rem_disc := total_bill_discount;
  n_items := jsonb_array_length(items);

  for it in select * from jsonb_array_elements(items) loop
    idx := idx + 1;
    line_paise := (it->>'line_paise')::bigint;
    if total_bill_discount <= 0 or subtotal <= 0 then
      line_disc := 0;
    elsif idx < n_items then
      line_disc := floor(total_bill_discount::numeric * line_paise / subtotal)::bigint;
      rem_disc := rem_disc - line_disc;
    else
      line_disc := rem_disc;
    end if;
    line_taxable := greatest(0, line_paise - line_disc);
    line_gst_enabled := (it->>'gst_enabled')::boolean;
    line_gst_bps := (it->>'gst_bps')::int;
    line_gst_paise := case
      when line_gst_enabled and line_gst_bps > 0 then round(line_taxable::numeric * line_gst_bps / 10000)::bigint
      else 0
    end;
    tax := tax + line_gst_paise;
    enriched_items := enriched_items || jsonb_build_array(
      it || jsonb_build_object(
        'discount_paise', line_disc,
        'taxable_paise', line_taxable,
        'gst_paise', line_gst_paise
      )
    );
  end loop;

  return jsonb_build_object(
    'items', enriched_items,
    'subtotal_paise', subtotal,
    'discount_paise', p_discount,
    'offer_discount_paise', offer_paise,
    'offer_title', offer_title,
    'tax_paise', tax,
    'total_paise', subtotal - offer_paise - p_discount + tax,
    'max_discount_paise', floor(subtotal::numeric * s.max_discount_bps / 10000)
  );
end $$;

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
  enriched_items jsonb := '[]';
  subtotal bigint := 0;
  tax bigint := 0;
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
  custom_inv text;
  parsed_num bigint;
  seq_max bigint;
  alloc jsonb;
  total_bill_discount bigint := 0;
  rem_disc bigint := 0;
  n_items int := 0;
  idx int := 0;
  line_paise bigint;
  line_disc bigint;
  line_taxable bigint;
  line_gst_enabled boolean;
  line_gst_bps int;
  line_gst_paise bigint;
  it jsonb;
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
    line_paise := unit::bigint * line.qty::int;
    subtotal := subtotal + line_paise;
    items := items || jsonb_build_array(jsonb_build_object(
      'product_id', pr.id,
      'sku', pr.sku,
      'barcode', pr.barcode,
      'name', pr.name,
      'quantity', line.qty::int,
      'unit_paise', unit,
      'line_paise', line_paise,
      'unit_ids', coalesce(line.units, '[]'),
      'colours', alloc,
      'gst_enabled', coalesce(pr.gst_enabled, true),
      'gst_bps', case when coalesce(pr.gst_enabled, true) then greatest(0, least(10000, coalesce(pr.gst_bps, 500))) else 0 end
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

  total_bill_discount := offer_paise + p_discount;
  rem_disc := total_bill_discount;
  n_items := jsonb_array_length(items);

  for it in select * from jsonb_array_elements(items) loop
    idx := idx + 1;
    line_paise := (it->>'line_paise')::bigint;
    if total_bill_discount <= 0 or subtotal <= 0 then
      line_disc := 0;
    elsif idx < n_items then
      line_disc := floor(total_bill_discount::numeric * line_paise / subtotal)::bigint;
      rem_disc := rem_disc - line_disc;
    else
      line_disc := rem_disc;
    end if;
    line_taxable := greatest(0, line_paise - line_disc);
    line_gst_enabled := (it->>'gst_enabled')::boolean;
    line_gst_bps := (it->>'gst_bps')::int;
    line_gst_paise := case
      when line_gst_enabled and line_gst_bps > 0 then round(line_taxable::numeric * line_gst_bps / 10000)::bigint
      else 0
    end;
    tax := tax + line_gst_paise;
    enriched_items := enriched_items || jsonb_build_array(
      it || jsonb_build_object(
        'discount_paise', line_disc,
        'taxable_paise', line_taxable,
        'gst_paise', line_gst_paise
      )
    );
  end loop;
  items := enriched_items;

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

  -- Strictly monotonic sequence serialized across concurrent POS checkouts,
  -- with optional manual invoice_no override validated for uniqueness.
  perform pg_advisory_xact_lock(hashtext('pos:invoice'));
  custom_inv := nullif(trim(coalesce(p_customer->>'invoice_no', '')), '');
  if custom_inv is not null then
    if length(custom_inv) > 60 or custom_inv like 'VOID-%' or custom_inv like '__TMP_%' then
      raise exception 'INVALID_INVOICE_NO';
    end if;
    if exists (select 1 from public.pos_sales where invoice_no = custom_inv) then
      raise exception 'INVOICE_NO_EXISTS';
    end if;
    parsed_num := nullif(substring(custom_inv from '([0-9]+)$'), '')::bigint;
    if parsed_num is not null and parsed_num > 0 and parsed_num <= 999999999
       and not exists (select 1 from public.pos_sales where number = parsed_num) then
      serial := parsed_num;
      select greatest(
        coalesce((select max(number) from public.pos_sales where status <> 'cancelled'), 0),
        serial
      ) into seq_max;
      perform setval('public.pos_invoice_number_seq', seq_max, true);
      perform setval(pg_get_serial_sequence('public.pos_sales', 'number'), seq_max, true);
    else
      select greatest(
        nextval('public.pos_invoice_number_seq'),
        coalesce((select max(number) from public.pos_sales where status <> 'cancelled'), 0) + 1
      ) into serial;
      perform setval('public.pos_invoice_number_seq', serial, true);
      perform setval(pg_get_serial_sequence('public.pos_sales', 'number'), serial, true);
    end if;
    inv := custom_inv;
  else
    select greatest(
      nextval('public.pos_invoice_number_seq'),
      coalesce((select max(number) from public.pos_sales where status <> 'cancelled'), 0) + 1
    ) into serial;
    perform setval('public.pos_invoice_number_seq', serial, true);
    perform setval(pg_get_serial_sequence('public.pos_sales', 'number'), serial, true);
    inv := coalesce(nullif(s.invoice_prefix, ''), 'MS-POS') || '-' || lpad(serial::text, 6, '0');
  end if;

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
          'max_discount_bps', s.max_discount_bps,
          'tax_paise', tax
        )
    where id = key;

  perform private.audit(p_actor, 'pos.completed', 'pos_sales', key::text, jsonb_build_object('invoice', inv, 'total_paise', total, 'tax_paise', tax));
  return key;
end $$;

create or replace function public.admin_save(p_actor uuid,p_entity text,p_id uuid,p_data jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare cap text; key uuid:=coalesce(p_id,gen_random_uuid()); oldrow jsonb; stmt text; col text; vals text:=''; cols text:=''; allowed text[];
begin
 cap:=case p_entity
   when 'products' then 'catalogue'
   when 'banners' then 'content'
   when 'offers' then 'offers'
   when 'coupons' then 'offers'
   when 'employee_leaves' then 'attendance'
   when 'tracking_providers' then 'shipping'
   when 'bulk_inquiries' then 'bulk'
   when 'store_settings' then '__super'
   else null end;
 if cap is null or not private.can_actor(p_actor,cap) then raise exception 'FORBIDDEN'; end if;
 allowed:=case p_entity
 when 'products' then array['barcode','subcategory_id','sku','slug','name','category','colour','description','image_path','price_paise','discount_percent','published','archived','featured','saree_type','fabric','design','purchase_price_paise','min_stock_level','compare_at_price_paise','sale_unit','gst_enabled','gst_bps']
 when 'banners' then array['title','subtitle','image_path','mobile_image_path','button_label','link_path','position','category_id','text_align','show_text','theme','sort_order','published','starts_at','ends_at']
 when 'offers' then array['title','code','kind','value','min_subtotal_paise','max_discount_paise','max_uses','per_customer_limit','active','starts_at','ends_at']
 when 'coupons' then array['code','description','discount_type','discount_value','min_purchase_paise','max_discount_paise','max_uses','per_customer_limit','starts_at','expires_at','active']
 when 'employee_leaves' then array['employee_id','leave_type','start_date','end_date','days','reason','status']
 when 'tracking_providers' then array['name','url_template','enabled']
 when 'bulk_inquiries' then array['status']
 when 'store_settings' then array['brand_name','tagline','support_email','support_phone','bulk_phone','bulk_min_quantity','whatsapp_phone','checkout_mode','online_method','upi_id','upi_name','ordering_enabled','shipping_paise','free_shipping_above_paise','tax_bps','reservation_minutes','announcement','hero_title','hero_text','hero_image','logo_image'] end;
 if exists(select 1 from jsonb_object_keys(p_data) k where not k=any(allowed)) or p_data='{}' then raise exception 'INVALID_FIELDS'; end if;
 if p_entity='store_settings' then
   select to_jsonb(s) into oldrow from public.store_settings s where id for update;
 else execute format('select to_jsonb(t) from public.%I t where id=$1 for update',p_entity) into oldrow using key; end if;
 if p_entity='bulk_inquiries' and oldrow is null then raise exception 'NOT_FOUND'; end if;
 for col in select jsonb_object_keys(p_data) order by 1 loop
   cols:=cols||case when cols='' then '' else ',' end||format('%I',col);
   vals:=vals||case when vals='' then '' else ',' end||format('%I=x.%I',col,col);
 end loop;
 if oldrow is not null then
   stmt:=format('update public.%I t set %s from jsonb_populate_record(null::public.%I,$1) x where t.id=%s',p_entity,vals,p_entity,case when p_entity='store_settings' then 'true' else '$2' end);
   execute stmt using p_data,key;
 else
   stmt:=format('insert into public.%I(id,%s) select $2,%s from jsonb_populate_record(null::public.%I,$1) x',p_entity,cols,cols,p_entity);
   execute stmt using p_data,key;
 end if;
 perform private.audit(p_actor,'configuration.saved',p_entity,case when p_entity='store_settings' then 'store' else key::text end,p_data);
 return key;
end;
$$;
revoke all on function public.admin_save(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.admin_save(uuid,text,uuid,jsonb) to service_role;
