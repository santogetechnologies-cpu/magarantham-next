-- Delete a POS bill (super admin only).
-- A completed bill is first returned, so its sarees go back into stock, then the bill is removed.
-- The full bill is kept in audit_log, so there is always a record of what was deleted and by whom.
create or replace function public.pos_delete(p_actor uuid, p_sale uuid) returns void language plpgsql security definer set search_path='' as $$
declare o public.pos_sales;
begin
 if not exists (select 1 from public.profiles p where p.id = p_actor and p.role = 'superadmin' and not p.suspended) then raise exception 'FORBIDDEN'; end if;
 select * into o from public.pos_sales where id = p_sale for update;
 if not found then raise exception 'NOT_FOUND'; end if;
 if o.status <> 'returned' then
  perform public.pos_return(p_actor, p_sale, 'Bill deleted by admin', 'DELETED-' || o.invoice_no);
 end if;
 update public.product_units set sale_id = null where sale_id = p_sale;
 perform private.audit(p_actor, 'pos.deleted', 'pos_sales', p_sale::text, jsonb_build_object('invoice', o.invoice_no, 'total_paise', o.total_paise, 'was', o.status, 'bill', to_jsonb(o)));
 delete from public.pos_sales where id = p_sale;
end $$;
revoke all on function public.pos_delete(uuid, uuid) from public, anon, authenticated;
grant execute on function public.pos_delete(uuid, uuid) to service_role;
