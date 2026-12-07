-- Fix POS bill deletion and return when an older bill references products
-- that were subsequently removed from public.products (avoid inventory_movements FK error).

create or replace function public.pos_return(
  p_actor uuid,
  p_sale uuid,
  p_reason text,
  p_reference text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.pos_sales;
  line record;
begin
  if not private.can_actor(p_actor, 'pos') or not private.can_actor(p_actor, 'inventory') then
    raise exception 'FORBIDDEN';
  end if;
  select * into o from public.pos_sales where id = p_sale for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if o.status = 'returned' then
    return;
  end if;
  if length(trim(p_reason)) not between 3 and 500 or length(trim(p_reference)) not between 6 and 100 then
    raise exception 'RETURN_DETAILS_REQUIRED';
  end if;
  perform set_config('store.sale_id', p_sale::text, true);
  perform set_config('store.order_id', '', true);
  perform set_config('store.purchase_id', '', true);
  perform set_config('store.unit_ids', '[]', true);

  for line in
    select *
    from jsonb_to_recordset(o.items) as x(product_id uuid, quantity int, colours jsonb)
    order by product_id
  loop
    perform 1 from public.products where id = line.product_id for update;
    if found then
      update public.products
        set stock_on_hand = stock_on_hand + line.quantity,
            updated_at = now()
        where id = line.product_id;
      perform private.colour_apply(line.colours, 1);
      insert into public.inventory_movements(product_id, actor_id, delta, reason)
        values (line.product_id, p_actor, line.quantity, 'POS full return ' || o.invoice_no);
    end if;
  end loop;

  update public.pos_sales
    set status = 'returned',
        returned_by = p_actor,
        return_note = p_reason,
        refund_reference = p_reference,
        returned_at = now()
    where id = p_sale;

  perform private.audit(
    p_actor,
    'pos.returned',
    'pos_sales',
    p_sale::text,
    jsonb_build_object('reason', p_reason, 'reference', p_reference)
  );
end $$;

create or replace function public.pos_delete(p_actor uuid, p_sale uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.pos_sales;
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
end $$;

revoke all on function public.pos_return(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.pos_return(uuid, uuid, text, text) to service_role;
revoke all on function public.pos_delete(uuid, uuid) from public, anon, authenticated;
grant execute on function public.pos_delete(uuid, uuid) to service_role;
