-- Complete POS Refund Management Schema & Atomic Transaction RPC
-- Keeps original pos_sales invoices intact while tracking separate refund records,
-- partial/full/product/quantity refunds, damaged stock, and store credit.

alter table public.products
  add column if not exists damaged_stock_on_hand int not null default 0
  check (damaged_stock_on_hand >= 0);

create sequence if not exists public.pos_refund_seq start with 1 increment by 1;

create table if not exists public.pos_refunds (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity unique,
  refund_no text not null unique,
  sale_id uuid not null references public.pos_sales(id) on delete restrict,
  invoice_no text not null,
  customer_id uuid references public.profiles(id) on delete set null,
  customer_code text not null default '',
  customer_name text not null default '',
  customer_phone text not null default '',
  refund_type text not null check (refund_type in ('full', 'partial', 'product', 'quantity')),
  refund_reason text not null check (refund_reason in ('Product Damaged', 'Wrong Product', 'Customer Changed Mind', 'Other')),
  remarks text not null default '',
  refund_method text not null check (refund_method in ('cash', 'upi', 'original', 'store_credit')),
  transaction_ref text not null default '',
  status text not null default 'completed' check (status in ('pending', 'completed')),
  stock_condition text not null check (stock_condition in ('good', 'damaged', 'not_returned')),
  subtotal_refund_paise bigint not null check (subtotal_refund_paise >= 0),
  discount_adjustment_paise bigint not null default 0 check (discount_adjustment_paise >= 0),
  tax_adjustment_paise bigint not null default 0 check (tax_adjustment_paise >= 0),
  total_refund_paise bigint not null check (total_refund_paise > 0 and total_refund_paise <= 2000000000),
  request_key uuid not null unique,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists pos_refunds_sale_idx on public.pos_refunds(sale_id, created_at desc);
create index if not exists pos_refunds_created_idx on public.pos_refunds(created_at desc);
create index if not exists pos_refunds_status_idx on public.pos_refunds(status, created_at desc);

create table if not exists public.pos_refund_items (
  id uuid primary key default gen_random_uuid(),
  refund_id uuid not null references public.pos_refunds(id) on delete cascade,
  product_id uuid not null,
  sku text not null default '',
  barcode text not null default '',
  product_name text not null default '',
  purchased_qty int not null check (purchased_qty > 0),
  refund_qty int not null check (refund_qty > 0 and refund_qty <= purchased_qty),
  unit_price_paise bigint not null check (unit_price_paise >= 0),
  discount_share_paise bigint not null default 0,
  tax_share_paise bigint not null default 0,
  line_refund_paise bigint not null check (line_refund_paise >= 0),
  stock_condition text not null check (stock_condition in ('good', 'damaged', 'not_returned')),
  colours jsonb not null default '[]'
);

create index if not exists pos_refund_items_refund_idx on public.pos_refund_items(refund_id);
create index if not exists pos_refund_items_product_idx on public.pos_refund_items(product_id);

create table if not exists public.store_credits (
  id uuid primary key default gen_random_uuid(),
  refund_id uuid not null unique references public.pos_refunds(id) on delete cascade,
  customer_id uuid references public.profiles(id) on delete set null,
  customer_name text not null default '',
  customer_phone text not null default '',
  amount_paise bigint not null check (amount_paise > 0),
  balance_paise bigint not null check (balance_paise >= 0),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

alter table public.pos_refunds enable row level security;
alter table public.pos_refund_items enable row level security;
alter table public.store_credits enable row level security;
revoke all on public.pos_refunds, public.pos_refund_items, public.store_credits from public, anon, authenticated;
grant all on public.pos_refunds, public.pos_refund_items, public.store_credits to service_role;

create or replace function public.process_pos_refund(
  p_actor uuid,
  p_request_key uuid,
  p_sale_id uuid,
  p_refund_type text,
  p_refund_reason text,
  p_remarks text,
  p_refund_method text,
  p_transaction_ref text,
  p_provider_verified boolean,
  p_stock_condition text,
  p_items jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  sale_row public.pos_sales;
  existing_refund public.pos_refunds;
  new_refund_id uuid := gen_random_uuid();
  refund_seq bigint;
  v_refund_no text;
  v_customer_id uuid;
  v_customer_code text := '';
  v_prev_refunded_paise bigint := 0;
  v_remaining_paise bigint := 0;
  v_subtotal_refund bigint := 0;
  v_discount_adj bigint := 0;
  v_tax_adj bigint := 0;
  v_total_refund bigint := 0;
  v_status text := 'completed';
  v_completed_at timestamptz := now();
  v_is_full_remainder boolean := true;
  line record;
  orig_item record;
  prev_qty int := 0;
  v_line_sub bigint := 0;
  v_line_disc bigint := 0;
  v_line_tax bigint := 0;
  v_line_total bigint := 0;
  v_net_sale_sub bigint := 0;
  v_ref_trimmed text := trim(coalesce(p_transaction_ref, ''));
begin
  if not private.can_actor(p_actor, 'pos') then
    raise exception 'FORBIDDEN';
  end if;

  if p_refund_type not in ('full', 'partial', 'product', 'quantity') then
    raise exception 'INVALID_REFUND_TYPE';
  end if;
  if p_refund_reason not in ('Product Damaged', 'Wrong Product', 'Customer Changed Mind', 'Other') then
    raise exception 'INVALID_REFUND_REASON';
  end if;
  if p_refund_method not in ('cash', 'upi', 'original', 'store_credit') then
    raise exception 'INVALID_REFUND_METHOD';
  end if;
  if p_stock_condition not in ('good', 'damaged', 'not_returned') then
    raise exception 'INVALID_STOCK_CONDITION';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 then
    raise exception 'INVALID_REFUND_ITEMS';
  end if;

  perform pg_advisory_xact_lock(hashtext('refund:' || p_sale_id::text));

  -- Idempotency: repeated clicks / retries with same key return the original refund
  select * into existing_refund from public.pos_refunds where request_key = p_request_key;
  if found then
    return existing_refund.id;
  end if;

  select * into sale_row from public.pos_sales where id = p_sale_id for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if sale_row.status = 'returned' then
    raise exception 'ALREADY_FULLY_RETURNED';
  end if;

  select coalesce(sum(total_refund_paise), 0)
    into v_prev_refunded_paise
    from public.pos_refunds
    where sale_id = p_sale_id;

  v_remaining_paise := greatest(0, sale_row.total_paise - v_prev_refunded_paise);
  if v_remaining_paise <= 0 then
    raise exception 'REFUND_EXCEEDS_ELIGIBLE_AMOUNT';
  end if;

  -- Optional customer profile lookup by phone when available
  if length(trim(coalesce(sale_row.customer_phone, ''))) >= 6 then
    select p.id into v_customer_id
    from public.profiles p
    where p.role = 'customer' and p.phone = trim(sale_row.customer_phone)
    order by p.created_at asc
    limit 1;
  end if;
  if v_customer_id is not null then
    v_customer_code := 'CUS-' || upper(substr(encode(sha256(('magarantham-customer:' || v_customer_id::text)::bytea), 'hex'), 1, 6));
  end if;

  -- External UPI / original payment refunds require provider verification before marking completed
  if p_refund_method in ('upi', 'original') then
    if not p_provider_verified or length(v_ref_trimmed) < 4 then
      v_status := 'pending';
      v_completed_at := null;
    end if;
  end if;

  v_net_sale_sub := greatest(1, sale_row.subtotal_paise - sale_row.discount_paise);

  -- Check duplicate product lines in request
  if (select count(distinct x->>'product_id') from jsonb_array_elements(p_items) x) <> jsonb_array_length(p_items) then
    raise exception 'DUPLICATE_ITEM';
  end if;

  -- First pass: validate quantities and calculate refund totals
  for line in
    select
      (x->>'product_id')::uuid as product_id,
      (x->>'refund_qty')::int as refund_qty
    from jsonb_array_elements(p_items) x
    order by (x->>'product_id')::uuid
  loop
    if line.refund_qty is null or line.refund_qty <= 0 then
      raise exception 'INVALID_QUANTITY';
    end if;

    select
      (it->>'product_id')::uuid as product_id,
      coalesce(it->>'sku', '') as sku,
      coalesce(it->>'barcode', '') as barcode,
      coalesce(it->>'name', '') as name,
      coalesce((it->>'quantity')::int, 0) as quantity,
      coalesce((it->>'unit_paise')::bigint, 0) as unit_paise,
      coalesce(it->'colours', '[]'::jsonb) as colours
    into orig_item
    from jsonb_array_elements(sale_row.items) it
    where (it->>'product_id')::uuid = line.product_id
    limit 1;

    if not found then
      raise exception 'ITEM_NOT_IN_INVOICE';
    end if;

    select coalesce(sum(ri.refund_qty), 0)
      into prev_qty
      from public.pos_refund_items ri
      join public.pos_refunds r on r.id = ri.refund_id
      where r.sale_id = p_sale_id
        and ri.product_id = line.product_id;

    if prev_qty + line.refund_qty > orig_item.quantity then
      raise exception 'REFUND_QTY_EXCEEDS_PURCHASED';
    end if;

    v_line_sub := orig_item.unit_paise * line.refund_qty;
    v_subtotal_refund := v_subtotal_refund + v_line_sub;
  end loop;

  -- Check whether this refund clears every remaining unit across the whole bill
  select bool_and(
    coalesce((
      select sum(ri.refund_qty)
      from public.pos_refund_items ri
      join public.pos_refunds r on r.id = ri.refund_id
      where r.sale_id = p_sale_id and ri.product_id = (it->>'product_id')::uuid
    ), 0) + coalesce((
      select (x->>'refund_qty')::int
      from jsonb_array_elements(p_items) x
      where (x->>'product_id')::uuid = (it->>'product_id')::uuid
      limit 1
    ), 0) = coalesce((it->>'quantity')::int, 0)
  )
  into v_is_full_remainder
  from jsonb_array_elements(sale_row.items) it;

  if v_is_full_remainder then
    v_total_refund := v_remaining_paise;
    v_discount_adj := round(sale_row.discount_paise::numeric * v_subtotal_refund / greatest(1, sale_row.subtotal_paise))::bigint;
    v_tax_adj := greatest(0, v_total_refund - greatest(0, v_subtotal_refund - v_discount_adj));
  else
    if sale_row.subtotal_paise > 0 and sale_row.discount_paise > 0 then
      v_discount_adj := round(sale_row.discount_paise::numeric * v_subtotal_refund / sale_row.subtotal_paise)::bigint;
    end if;
    if sale_row.tax_paise > 0 then
      v_tax_adj := round(sale_row.tax_paise::numeric * greatest(0, v_subtotal_refund - v_discount_adj) / v_net_sale_sub)::bigint;
    end if;
    v_total_refund := least(v_remaining_paise, greatest(1, v_subtotal_refund - v_discount_adj + v_tax_adj));
  end if;

  if v_total_refund <= 0 or v_total_refund > v_remaining_paise then
    raise exception 'REFUND_EXCEEDS_ELIGIBLE_AMOUNT';
  end if;

  refund_seq := nextval('public.pos_refund_seq');
  v_refund_no := 'RF-' || lpad(refund_seq::text, 6, '0');

  insert into public.pos_refunds(
    id, refund_no, sale_id, invoice_no, customer_id, customer_code, customer_name, customer_phone,
    refund_type, refund_reason, remarks, refund_method, transaction_ref, status, stock_condition,
    subtotal_refund_paise, discount_adjustment_paise, tax_adjustment_paise, total_refund_paise,
    request_key, created_by, completed_at
  ) values (
    new_refund_id, v_refund_no, p_sale_id, sale_row.invoice_no, v_customer_id, v_customer_code,
    coalesce(sale_row.customer_name, ''), coalesce(sale_row.customer_phone, ''),
    p_refund_type, p_refund_reason, left(trim(coalesce(p_remarks, '')), 500),
    p_refund_method, left(v_ref_trimmed, 100), v_status, p_stock_condition,
    v_subtotal_refund, v_discount_adj, v_tax_adj, v_total_refund,
    p_request_key, p_actor, v_completed_at
  );

  -- Second pass: write pos_refund_items & update inventory exactly once per stock_condition
  for line in
    select
      (x->>'product_id')::uuid as product_id,
      (x->>'refund_qty')::int as refund_qty
    from jsonb_array_elements(p_items) x
    order by (x->>'product_id')::uuid
  loop
    select
      (it->>'product_id')::uuid as product_id,
      coalesce(it->>'sku', '') as sku,
      coalesce(it->>'barcode', '') as barcode,
      coalesce(it->>'name', '') as name,
      coalesce((it->>'quantity')::int, 0) as quantity,
      coalesce((it->>'unit_paise')::bigint, 0) as unit_paise,
      coalesce(it->'colours', '[]'::jsonb) as colours
    into orig_item
    from jsonb_array_elements(sale_row.items) it
    where (it->>'product_id')::uuid = line.product_id
    limit 1;

    v_line_sub := orig_item.unit_paise * line.refund_qty;
    v_line_disc := case when v_subtotal_refund > 0 then round(v_discount_adj::numeric * v_line_sub / v_subtotal_refund)::bigint else 0 end;
    v_line_tax := case when v_subtotal_refund > 0 then round(v_tax_adj::numeric * v_line_sub / v_subtotal_refund)::bigint else 0 end;
    v_line_total := greatest(0, v_line_sub - v_line_disc + v_line_tax);

    insert into public.pos_refund_items(
      refund_id, product_id, sku, barcode, product_name,
      purchased_qty, refund_qty, unit_price_paise,
      discount_share_paise, tax_share_paise, line_refund_paise,
      stock_condition, colours
    ) values (
      new_refund_id, line.product_id, orig_item.sku, orig_item.barcode, orig_item.name,
      orig_item.quantity, line.refund_qty, orig_item.unit_paise,
      v_line_disc, v_line_tax, v_line_total,
      p_stock_condition, orig_item.colours
    );

    perform 1 from public.products where id = line.product_id for update;
    if found then
      if p_stock_condition = 'good' then
        perform set_config('store.sale_id', '', true);
        perform set_config('store.order_id', '', true);
        perform set_config('store.purchase_id', '', true);
        perform set_config('store.unit_ids', '[]', true);
        update public.products
          set stock_on_hand = stock_on_hand + line.refund_qty,
              updated_at = now()
          where id = line.product_id;
        -- Restore colour stock proportionally if single-colour or matching quantity
        if orig_item.quantity = line.refund_qty then
          perform private.colour_apply(orig_item.colours, 1);
        end if;
        insert into public.inventory_movements(product_id, actor_id, delta, reason)
          values (line.product_id, p_actor, line.refund_qty, 'POS refund (good) ' || v_refund_no || ' / ' || sale_row.invoice_no);
      elsif p_stock_condition = 'damaged' then
        update public.products
          set damaged_stock_on_hand = damaged_stock_on_hand + line.refund_qty,
              updated_at = now()
          where id = line.product_id;
        insert into public.inventory_movements(product_id, actor_id, delta, reason)
          values (line.product_id, p_actor, 0, 'POS refund (damaged +' || line.refund_qty || ') ' || v_refund_no || ' / ' || sale_row.invoice_no);
      end if;
    end if;
  end loop;

  if p_refund_method = 'store_credit' then
    insert into public.store_credits(
      refund_id, customer_id, customer_name, customer_phone,
      amount_paise, balance_paise, created_by
    ) values (
      new_refund_id, v_customer_id, coalesce(sale_row.customer_name, ''), coalesce(sale_row.customer_phone, ''),
      v_total_refund, v_total_refund, p_actor
    );
  end if;

  perform private.audit(
    p_actor,
    'pos.refunded',
    'pos_refunds',
    new_refund_id::text,
    jsonb_build_object(
      'refund_no', v_refund_no,
      'sale_id', p_sale_id,
      'invoice_no', sale_row.invoice_no,
      'refund_type', p_refund_type,
      'refund_reason', p_refund_reason,
      'refund_method', p_refund_method,
      'stock_condition', p_stock_condition,
      'status', v_status,
      'total_refund_paise', v_total_refund
    )
  );

  return new_refund_id;
end $$;

revoke all on function public.process_pos_refund(uuid, uuid, uuid, text, text, text, text, text, boolean, text, jsonb) from public, anon, authenticated;
grant execute on function public.process_pos_refund(uuid, uuid, uuid, text, text, text, text, text, boolean, text, jsonb) to service_role;
