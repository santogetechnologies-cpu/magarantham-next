-- Delete an online order (super admin only).
-- Stock: sarees held or taken for an order that has NOT left the shop go back into stock.
--        Sarees already dispatched or delivered are not added back (they are no longer in the shop).
-- The full order is kept in audit_log, so there is always a record of what was deleted and by whom.
create or replace function public.order_delete(p_actor uuid, p_order uuid) returns void language plpgsql security definer set search_path='' as $$
declare o public.orders; line record; snapshot jsonb;
begin
 if not exists (select 1 from public.profiles p where p.id = p_actor and p.role = 'superadmin' and not p.suspended) then raise exception 'FORBIDDEN'; end if;
 select * into o from public.orders where id = p_order for update;
 if not found then raise exception 'ORDER_NOT_FOUND'; end if;
 select jsonb_build_object('order', to_jsonb(o), 'items', coalesce(jsonb_agg(to_jsonb(i)), '[]'::jsonb))
   into snapshot from public.order_items i where i.order_id = p_order;

 perform set_config('store.order_id', p_order::text, true); perform set_config('store.sale_id', '', true);
 perform set_config('store.purchase_id', '', true); perform set_config('store.unit_ids', '[]', true);
 if o.stock_state = 'reserved' then
  perform private.release_stock(p_order);
 elsif o.stock_state = 'consumed' and o.status not in ('shipped', 'delivered', 'return_requested') then
  for line in select * from public.order_items where order_id = p_order order by product_id, colour_id loop
   perform 1 from public.products where id = line.product_id for update;
   update public.products set stock_on_hand = stock_on_hand + line.quantity, updated_at = now() where id = line.product_id;
   if line.colour_id is not null then
    update public.product_colours set quantity = quantity + line.quantity, updated_at = now() where id = line.colour_id;
   end if;
   insert into public.inventory_movements(product_id, actor_id, delta, reason) values (line.product_id, p_actor, line.quantity, 'Online order MS-' || o.number || ' deleted');
  end loop;
 end if;

 perform private.audit(p_actor, 'order.deleted', 'orders', p_order::text, jsonb_build_object('number', o.number, 'total_paise', o.total_paise, 'was', o.status, 'payment', o.payment_status, 'snapshot', snapshot));

 update public.product_units set order_id = null where order_id = p_order;
 update public.inventory_movements set order_id = null where order_id = p_order;
 delete from public.notifications where order_id = p_order;
 delete from public.refunds where order_id = p_order;
 delete from public.payment_proofs where order_id = p_order;
 delete from public.order_events where order_id = p_order;
 delete from public.order_items where order_id = p_order;
 delete from public.orders where id = p_order;
end $$;
revoke all on function public.order_delete(uuid, uuid) from public, anon, authenticated;
grant execute on function public.order_delete(uuid, uuid) to service_role;
