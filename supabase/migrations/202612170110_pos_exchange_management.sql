-- Exchange / Return Management Module:
-- 1. pos_exchanges, pos_exchange_returned_items, pos_exchange_replacement_items tables.
-- 2. Allow store_credits to be issued by an exchange (exchange_id) as well as a refund (refund_id).
-- 3. Atomic, idempotent process_pos_exchange RPC handling eligibility validation,
--    whole-rupee pricing, saleable vs damaged stock handling, replacement stock deduction,
--    store credit issuance, inventory_movements, and audit logging.

create table if not exists public.pos_exchanges (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity unique,
  exchange_no text not null unique,
  sale_id uuid not null references public.pos_sales(id) on delete restrict,
  invoice_no text not null,
  customer_id uuid references public.profiles(id) on delete set null,
  customer_name text not null default '',
  customer_phone text not null default '',
  returned_items jsonb not null default '[]',
  replacement_items jsonb not null default '[]',
  returned_total_paise bigint not null check (returned_total_paise > 0),
  replacement_total_paise bigint not null check (replacement_total_paise > 0),
  difference_paise bigint not null,
  settlement_type text not null check (settlement_type in ('collect', 'refund', 'store_credit', 'even')),
  payment_method text not null default 'none' check (payment_method in ('none', 'cash', 'upi', 'card', 'store_credit')),
  transaction_ref text not null default '',
  payment_status text not null default 'settled' check (payment_status in ('settled', 'collected', 'refunded', 'store_credit_issued')),
  status text not null default 'completed' check (status in ('completed', 'cancelled')),
  notes text not null default '',
  business jsonb not null default '{}',
  request_key uuid not null unique,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists pos_exchanges_sale_idx on public.pos_exchanges(sale_id, created_at desc);
create index if not exists pos_exchanges_created_idx on public.pos_exchanges(created_at desc);

create table if not exists public.pos_exchange_returned_items (
  id uuid primary key default gen_random_uuid(),
  exchange_id uuid not null references public.pos_exchanges(id) on delete cascade,
  sale_id uuid not null references public.pos_sales(id) on delete restrict,
  product_id uuid not null,
  sku text not null default '',
  barcode text not null default '',
  product_name text not null default '',
  return_qty int not null check (return_qty > 0),
  stock_condition text not null check (stock_condition in ('saleable', 'damaged')),
  unit_value_paise bigint not null check (unit_value_paise >= 0),
  line_value_paise bigint not null check (line_value_paise >= 0),
  colours jsonb not null default '[]'
);

create index if not exists pos_ex_ret_sale_prod_idx on public.pos_exchange_returned_items(sale_id, product_id);
create index if not exists pos_ex_ret_ex_idx on public.pos_exchange_returned_items(exchange_id);

create table if not exists public.pos_exchange_replacement_items (
  id uuid primary key default gen_random_uuid(),
  exchange_id uuid not null references public.pos_exchanges(id) on delete cascade,
  product_id uuid not null,
  sku text not null default '',
  barcode text not null default '',
  product_name text not null default '',
  qty int not null check (qty > 0),
  unit_price_paise bigint not null check (unit_price_paise >= 0),
  gst_bps int not null default 0,
  gst_paise bigint not null default 0,
  line_total_paise bigint not null check (line_total_paise >= 0),
  colours jsonb not null default '[]'
);

create index if not exists pos_ex_rep_ex_idx on public.pos_exchange_replacement_items(exchange_id);

alter table public.store_credits alter column refund_id drop not null;
alter table public.store_credits
  add column if not exists exchange_id uuid unique references public.pos_exchanges(id) on delete cascade;

alter table public.pos_exchanges enable row level security;
alter table public.pos_exchange_returned_items enable row level security;
alter table public.pos_exchange_replacement_items enable row level security;

create or replace function public.process_pos_exchange(
  p_actor uuid,
  p_request_key uuid,
  p_sale_id uuid,
  p_returned_items jsonb,
  p_replacement_items jsonb,
  p_settlement_type text,
  p_payment_method text,
  p_transaction_ref text default '',
  p_notes text default ''
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.pos_settings;
  sale_row public.pos_sales;
  existing_ex public.pos_exchanges;
  new_ex_id uuid := gen_random_uuid();
  ex_seq bigint;
  v_exchange_no text;
  v_customer_id uuid;
  v_returned_json jsonb := '[]';
  v_replacement_json jsonb := '[]';
  v_returned_total bigint := 0;
  v_replacement_total bigint := 0;
  v_diff bigint := 0;
  v_pay_status text := 'settled';
  v_pay_method text := coalesce(nullif(trim(p_payment_method), ''), 'none');
  v_sale_net_sub bigint := 0;
  v_prev_refunded_qty int := 0;
  v_prev_exchanged_qty int := 0;
  v_line_val bigint := 0;
  v_unit_val bigint := 0;
  ret_line record;
  rep_line record;
  orig_item record;
  pr public.products;
  ret_pr public.products;
  v_ret_alloc jsonb;
  v_rep_alloc jsonb;
  v_rep_unit bigint;
  v_rep_line_sub bigint;
  v_rep_gst_enabled boolean;
  v_rep_gst_bps int;
  v_rep_gst bigint;
  v_rep_line_total bigint;
  v_ref_trimmed text := trim(coalesce(p_transaction_ref, ''));
begin
  if not private.can_actor(p_actor, 'pos') then
    raise exception 'FORBIDDEN';
  end if;

  if jsonb_typeof(p_returned_items) <> 'array' or jsonb_array_length(p_returned_items) < 1 then
    raise exception 'INVALID_RETURN_ITEMS';
  end if;
  if jsonb_typeof(p_replacement_items) <> 'array' or jsonb_array_length(p_replacement_items) < 1 then
    raise exception 'INVALID_REPLACEMENT_ITEMS';
  end if;
  if p_settlement_type not in ('collect', 'refund', 'store_credit', 'even') then
    raise exception 'INVALID_SETTLEMENT_TYPE';
  end if;
  if v_pay_method not in ('none', 'cash', 'upi', 'card', 'store_credit') then
    raise exception 'INVALID_PAYMENT_METHOD';
  end if;

  perform pg_advisory_xact_lock(hashtext('exchange:' || p_sale_id::text));

  select * into existing_ex from public.pos_exchanges where request_key = p_request_key;
  if found then
    return existing_ex.id;
  end if;

  select * into s from public.pos_settings where id;
  select * into sale_row from public.pos_sales where id = p_sale_id for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if sale_row.status = 'cancelled' then
    raise exception 'BILL_CANCELLED';
  end if;
  if sale_row.status = 'returned' then
    raise exception 'ALREADY_FULLY_RETURNED';
  end if;

  if (select count(distinct x->>'product_id') from jsonb_array_elements(p_returned_items) x) <> jsonb_array_length(p_returned_items) then
    raise exception 'DUPLICATE_RETURN_ITEM';
  end if;
  if (select count(distinct x->>'product_id') from jsonb_array_elements(p_replacement_items) x) <> jsonb_array_length(p_replacement_items) then
    raise exception 'DUPLICATE_REPLACEMENT_ITEM';
  end if;

  if length(trim(coalesce(sale_row.customer_phone, ''))) >= 6 then
    select p.id into v_customer_id
    from public.profiles p
    where p.role = 'customer' and p.phone = trim(sale_row.customer_phone)
    order by p.created_at asc
    limit 1;
  end if;

  v_sale_net_sub := greatest(1, sale_row.subtotal_paise);

  -- 1. Validate & value returned items (do not touch stock yet until replacement validation passes)
  for ret_line in
    select
      (x->>'product_id')::uuid as product_id,
      (x->>'quantity')::int as quantity,
      coalesce(x->>'condition', 'saleable') as condition,
      x->'colours' as colours
    from jsonb_array_elements(p_returned_items) x
    order by (x->>'product_id')::uuid
  loop
    if ret_line.quantity is null or ret_line.quantity <= 0 then
      raise exception 'INVALID_QUANTITY';
    end if;
    if ret_line.condition not in ('saleable', 'damaged') then
      raise exception 'INVALID_STOCK_CONDITION';
    end if;

    select
      (it->>'product_id')::uuid as product_id,
      coalesce(it->>'sku', '') as sku,
      coalesce(it->>'barcode', '') as barcode,
      coalesce(it->>'name', '') as name,
      coalesce((it->>'quantity')::int, 0) as quantity,
      coalesce((it->>'unit_paise')::bigint, 0) as unit_paise,
      coalesce((it->>'line_paise')::bigint, 0) as line_paise,
      coalesce((it->>'discount_paise')::bigint, 0) as discount_paise,
      coalesce((it->>'gst_paise')::bigint, 0) as gst_paise,
      coalesce(it->'colours', '[]'::jsonb) as colours
    into orig_item
    from jsonb_array_elements(sale_row.items) it
    where (it->>'product_id')::uuid = ret_line.product_id
    limit 1;

    if not found then
      raise exception 'ITEM_NOT_IN_INVOICE';
    end if;

    select coalesce(sum(ri.refund_qty), 0) into v_prev_refunded_qty
    from public.pos_refund_items ri
    join public.pos_refunds r on r.id = ri.refund_id
    where r.sale_id = p_sale_id and ri.product_id = ret_line.product_id;

    select coalesce(sum(ei.return_qty), 0) into v_prev_exchanged_qty
    from public.pos_exchange_returned_items ei
    join public.pos_exchanges e on e.id = ei.exchange_id
    where e.sale_id = p_sale_id and e.status = 'completed' and ei.product_id = ret_line.product_id;

    if v_prev_refunded_qty + v_prev_exchanged_qty + ret_line.quantity > orig_item.quantity then
      raise exception 'EXCHANGE_QTY_EXCEEDS_PURCHASED';
    end if;

    -- Exact applicable invoice value per returned unit (including invoice discount & GST snapshot)
    if orig_item.gst_paise > 0 or orig_item.discount_paise > 0 then
      v_line_val := round(
        ((greatest(0, orig_item.line_paise - orig_item.discount_paise + orig_item.gst_paise)::numeric * ret_line.quantity)
        / greatest(1, orig_item.quantity)) / 100
      )::bigint * 100;
    else
      v_line_val := round(
        ((orig_item.line_paise::numeric * (sale_row.total_paise::numeric / v_sale_net_sub) * ret_line.quantity)
        / greatest(1, orig_item.quantity)) / 100
      )::bigint * 100;
    end if;
    if v_line_val <= 0 then
      v_line_val := orig_item.unit_paise * ret_line.quantity;
    end if;
    v_unit_val := round((v_line_val::numeric / ret_line.quantity) / 100)::bigint * 100;
    v_returned_total := v_returned_total + v_line_val;

    select * into ret_pr from public.products where id = ret_line.product_id;
    v_ret_alloc := case
      when jsonb_typeof(ret_line.colours) = 'array' and jsonb_array_length(ret_line.colours) > 0 then ret_line.colours
      else orig_item.colours
    end;

    v_returned_json := v_returned_json || jsonb_build_array(jsonb_build_object(
      'product_id', ret_line.product_id,
      'name', orig_item.name,
      'sku', orig_item.sku,
      'barcode', orig_item.barcode,
      'design', coalesce(ret_pr.design, ''),
      'image_path', coalesce(ret_pr.image_path, ''),
      'quantity', ret_line.quantity,
      'condition', ret_line.condition,
      'unit_paise', v_unit_val,
      'line_value_paise', v_line_val,
      'colours', coalesce(v_ret_alloc, '[]'::jsonb)
    ));
  end loop;

  -- 2. Validate & value replacement items
  for rep_line in
    select
      (x->>'product_id')::uuid as product_id,
      (x->>'quantity')::int as quantity,
      x->'colours' as colours
    from jsonb_array_elements(p_replacement_items) x
    order by (x->>'product_id')::uuid
  loop
    if rep_line.quantity is null or rep_line.quantity <= 0 then
      raise exception 'INVALID_QUANTITY';
    end if;
    select * into pr from public.products where id = rep_line.product_id for update;
    if not found or not private.product_visible(pr) then
      raise exception 'PRODUCT_UNAVAILABLE';
    end if;
    if pr.price_paise <= 0 then
      raise exception 'PRICE_NOT_SET';
    end if;
    if pr.stock_on_hand - pr.reserved < rep_line.quantity then
      raise exception 'OUT_OF_STOCK';
    end if;

    v_rep_alloc := private.colour_allocation(pr, rep_line.quantity, rep_line.colours);
    v_rep_unit := (round(private.product_price(pr)::numeric / 100)::bigint * 100)::bigint;
    v_rep_line_sub := v_rep_unit * rep_line.quantity;
    v_rep_gst_enabled := coalesce(pr.gst_enabled, true);
    v_rep_gst_bps := case when v_rep_gst_enabled then greatest(0, least(10000, coalesce(pr.gst_bps, 500))) else 0 end;
    v_rep_gst := case
      when v_rep_gst_enabled and v_rep_gst_bps > 0
        then round((v_rep_line_sub::numeric * v_rep_gst_bps / 10000) / 100)::bigint * 100
      else 0
    end;
    v_rep_line_total := v_rep_line_sub + v_rep_gst;
    v_replacement_total := v_replacement_total + v_rep_line_total;

    v_replacement_json := v_replacement_json || jsonb_build_array(jsonb_build_object(
      'product_id', pr.id,
      'name', pr.name,
      'sku', pr.sku,
      'barcode', pr.barcode,
      'design', coalesce(pr.design, ''),
      'image_path', coalesce(pr.image_path, ''),
      'quantity', rep_line.quantity,
      'unit_paise', v_rep_unit,
      'gst_bps', v_rep_gst_bps,
      'gst_paise', v_rep_gst,
      'line_value_paise', v_rep_line_total,
      'colours', coalesce(v_rep_alloc, '[]'::jsonb)
    ));
  end loop;

  -- 3. Settlement validation
  v_diff := v_replacement_total - v_returned_total;
  if v_diff > 0 then
    if p_settlement_type <> 'collect' or v_pay_method not in ('cash', 'upi', 'card') then
      raise exception 'PAYMENT_DETAILS_REQUIRED';
    end if;
    if v_pay_method = 'card' and length(v_ref_trimmed) < 4 then
      raise exception 'PAYMENT_DETAILS_REQUIRED';
    end if;
    v_pay_status := 'collected';
  elsif v_diff < 0 then
    if p_settlement_type = 'refund' then
      if v_pay_method not in ('cash', 'upi') then
        raise exception 'REFUND_METHOD_REQUIRED';
      end if;
      v_pay_status := 'refunded';
    elsif p_settlement_type = 'store_credit' then
      v_pay_method := 'store_credit';
      v_pay_status := 'store_credit_issued';
    else
      raise exception 'SETTLEMENT_CHOICE_REQUIRED';
    end if;
  else
    v_pay_method := 'none';
    v_pay_status := 'settled';
  end if;

  -- 4. Generate exchange number & insert master record
  insert into public.pos_exchanges(
    id, exchange_no, sale_id, invoice_no, customer_id, customer_name, customer_phone,
    returned_items, replacement_items, returned_total_paise, replacement_total_paise,
    difference_paise, settlement_type, payment_method, transaction_ref, payment_status,
    status, notes, business, request_key, created_by
  ) values (
    new_ex_id, '__TMP_' || new_ex_id::text, p_sale_id, sale_row.invoice_no, v_customer_id,
    coalesce(sale_row.customer_name, ''), coalesce(sale_row.customer_phone, ''),
    v_returned_json, v_replacement_json, v_returned_total, v_replacement_total,
    v_diff, p_settlement_type, v_pay_method, v_ref_trimmed, v_pay_status,
    'completed', trim(coalesce(p_notes, '')), to_jsonb(s) - 'enabled' - 'max_discount_bps',
    p_request_key, p_actor
  ) returning number into ex_seq;

  v_exchange_no := 'EX-' || lpad(ex_seq::text, 6, '0');
  update public.pos_exchanges set exchange_no = v_exchange_no where id = new_ex_id;

  -- 5. Insert child rows & apply stock movements atomically
  perform set_config('store.sale_id', '', true);
  perform set_config('store.order_id', '', true);
  perform set_config('store.purchase_id', '', true);

  for ret_line in
    select
      (x->>'product_id')::uuid as product_id,
      coalesce(x->>'sku', '') as sku,
      coalesce(x->>'barcode', '') as barcode,
      coalesce(x->>'name', '') as name,
      (x->>'quantity')::int as quantity,
      coalesce(x->>'condition', 'saleable') as condition,
      (x->>'unit_paise')::bigint as unit_paise,
      (x->>'line_value_paise')::bigint as line_value_paise,
      coalesce(x->'colours', '[]'::jsonb) as colours
    from jsonb_array_elements(v_returned_json) x
  loop
    insert into public.pos_exchange_returned_items(
      exchange_id, sale_id, product_id, sku, barcode, product_name,
      return_qty, stock_condition, unit_value_paise, line_value_paise, colours
    ) values (
      new_ex_id, p_sale_id, ret_line.product_id, ret_line.sku, ret_line.barcode, ret_line.name,
      ret_line.quantity, ret_line.condition, ret_line.unit_paise, ret_line.line_value_paise, ret_line.colours
    );

    if ret_line.condition = 'saleable' then
      if exists (select 1 from public.products where id = ret_line.product_id) then
        perform 1 from public.products where id = ret_line.product_id for update;
        perform set_config('store.unit_ids', '[]', true);
        if jsonb_array_length(ret_line.colours) > 0 then
          perform private.colour_apply(ret_line.colours, 1);
        end if;
        update public.products
          set stock_on_hand = stock_on_hand + ret_line.quantity,
              updated_at = now()
          where id = ret_line.product_id;
        insert into public.inventory_movements(product_id, actor_id, delta, reason)
        values (ret_line.product_id, p_actor, ret_line.quantity, 'POS exchange return ' || v_exchange_no);
      end if;
    end if;
  end loop;

  for rep_line in
    select
      (x->>'product_id')::uuid as product_id,
      coalesce(x->>'sku', '') as sku,
      coalesce(x->>'barcode', '') as barcode,
      coalesce(x->>'name', '') as name,
      (x->>'quantity')::int as quantity,
      (x->>'unit_paise')::bigint as unit_paise,
      (x->>'gst_bps')::int as gst_bps,
      (x->>'gst_paise')::bigint as gst_paise,
      (x->>'line_value_paise')::bigint as line_value_paise,
      coalesce(x->'colours', '[]'::jsonb) as colours
    from jsonb_array_elements(v_replacement_json) x
  loop
    insert into public.pos_exchange_replacement_items(
      exchange_id, product_id, sku, barcode, product_name,
      qty, unit_price_paise, gst_bps, gst_paise, line_total_paise, colours
    ) values (
      new_ex_id, rep_line.product_id, rep_line.sku, rep_line.barcode, rep_line.name,
      rep_line.quantity, rep_line.unit_paise, rep_line.gst_bps, rep_line.gst_paise, rep_line.line_value_paise, rep_line.colours
    );

    perform set_config('store.unit_ids', '[]', true);
    perform private.colour_apply(rep_line.colours, -1);
    update public.products
      set stock_on_hand = stock_on_hand - rep_line.quantity,
          updated_at = now()
      where id = rep_line.product_id;
    insert into public.inventory_movements(product_id, actor_id, delta, reason)
    values (rep_line.product_id, p_actor, -rep_line.quantity, 'POS exchange issue ' || v_exchange_no);
  end loop;

  if v_diff < 0 and p_settlement_type = 'store_credit' then
    insert into public.store_credits(
      exchange_id, customer_id, customer_name, customer_phone,
      amount_paise, balance_paise, created_by
    ) values (
      new_ex_id, v_customer_id, coalesce(sale_row.customer_name, ''), coalesce(sale_row.customer_phone, ''),
      abs(v_diff), abs(v_diff), p_actor
    );
  end if;

  perform private.audit(
    p_actor,
    'pos.exchange',
    'pos_exchanges',
    new_ex_id::text,
    jsonb_build_object(
      'exchange_no', v_exchange_no,
      'invoice_no', sale_row.invoice_no,
      'returned_total_paise', v_returned_total,
      'replacement_total_paise', v_replacement_total,
      'difference_paise', v_diff,
      'settlement_type', p_settlement_type
    )
  );

  return new_ex_id;
end $$;

revoke all on function public.process_pos_exchange(uuid, uuid, uuid, jsonb, jsonb, text, text, text, text) from public, anon, authenticated;
grant execute on function public.process_pos_exchange(uuid, uuid, uuid, jsonb, jsonb, text, text, text, text) to service_role;
