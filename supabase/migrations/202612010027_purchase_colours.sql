-- 202612010027_purchase_colours.sql
-- A purchase line may name the colour of its pieces (optional). When the pieces are received they
-- are added to that colour's stock (created without a photo if new), so POS and the website see them
-- at once; a line without a colour adds "undefined" pieces, as before. Returning pieces to the supplier
-- takes them from the same colour when it has enough, otherwise from undefined pieces.
-- Barcodes are unchanged: one per saree (SKU) and one sticker per piece; colours never get barcodes.

alter table public.purchase_items add column if not exists colour text not null default '';
alter table public.purchase_items drop constraint if exists purchase_items_colour_check;
alter table public.purchase_items add constraint purchase_items_colour_check check (length(colour) <= 50);

create or replace function private.clean_colour(t text) returns text language sql immutable set search_path='' as $$
 select case when lower(btrim(coalesce(t, ''))) in ('', 'undefined', 'not defined', 'unknown', 'standard', 'mixed', 'assorted') then '' else left(btrim(t), 50) end;
$$;

create or replace function public.purchase_save(p_actor uuid,p_id uuid,p_data jsonb,p_lines jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare key uuid:=coalesce(p_id,gen_random_uuid()); o public.purchases; x jsonb;
begin
 if not private.can_actor(p_actor,'purchases') then raise exception 'FORBIDDEN'; end if;
 perform pg_advisory_xact_lock(hashtext('purchase:'||key::text));
 select * into o from public.purchases where id=key for update;
 if found and o.status<>'draft' then raise exception 'PURCHASE_LOCKED'; end if;
 if not exists(select 1 from public.suppliers where id=(p_data->>'supplier_id')::uuid and active) then raise exception 'SUPPLIER_UNAVAILABLE'; end if;
 if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines) not between 1 and 100 or (select count(distinct elem->>'product_id') from jsonb_array_elements(p_lines) elem)<>jsonb_array_length(p_lines) then raise exception 'INVALID_PURCHASE_LINES'; end if;
 insert into public.purchases(id,supplier_id,supplier_invoice,note,expected_on,created_by) values(key,(p_data->>'supplier_id')::uuid,coalesce(p_data->>'supplier_invoice',''),coalesce(p_data->>'note',''),(p_data->>'expected_on')::date,p_actor)
 on conflict(id)do update set supplier_id=excluded.supplier_id,supplier_invoice=excluded.supplier_invoice,note=excluded.note,expected_on=excluded.expected_on;
 delete from public.purchase_items where purchase_id=key;
 for x in select * from jsonb_array_elements(p_lines) loop
  insert into public.purchase_items(purchase_id,product_id,quantity,unit_cost_paise,tax_bps,colour)
  values(key,(x->>'product_id')::uuid,(x->>'quantity')::int,(x->>'unit_cost_paise')::int,(x->>'tax_bps')::int,private.clean_colour(x->>'colour'));
 end loop;
 perform private.audit(p_actor,'purchase.drafted','purchases',key::text); return key;
end $$;

create or replace function public.purchase_receive(p_actor uuid,p_id uuid,p_key uuid,p_kind text,p_lines jsonb,p_note text) returns uuid language plpgsql security definer set search_path='' as $$
declare o public.purchases; previous public.purchase_receipts; line record; item public.purchase_items; key uuid:=gen_random_uuid(); fingerprint text; selected bigint[]; col public.product_colours;
begin
 if not private.can_actor(p_actor,'purchases') then raise exception 'FORBIDDEN'; end if;
 fingerprint:=encode(sha256(convert_to(p_id::text||p_kind||p_lines::text||p_note,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtext('receipt:'||p_key::text));
 select * into previous from public.purchase_receipts where request_key=p_key;
 if found then if previous.fingerprint<>fingerprint then raise exception 'IDEMPOTENCY_CONFLICT'; end if; return previous.id; end if;
 select * into o from public.purchases where id=p_id for update;
 if not found or o.status not in ('ordered','partial','received') then raise exception 'PURCHASE_NOT_ORDERED'; end if;
 if p_kind not in ('receive','return') or (p_kind='return' and length(trim(p_note))<3) or jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines) not between 1 and 100 or (select count(distinct elem->>'product_id') from jsonb_array_elements(p_lines) elem)<>jsonb_array_length(p_lines) then raise exception 'INVALID_PURCHASE_LINES'; end if;
 perform set_config('store.sale_id','',true); perform set_config('store.order_id','',true); perform set_config('store.purchase_id',case when p_kind='receive' then p_id::text else '' end,true);
 for line in select (x->>'product_id')::uuid pid,(x->>'quantity')::int qty from jsonb_array_elements(p_lines)x order by (x->>'product_id')::uuid loop
  if line.qty not between 1 and 10000 or line.qty is null then raise exception 'INVALID_QUANTITY'; end if;
  select * into item from public.purchase_items where purchase_id=p_id and product_id=line.pid for update;
  if not found then raise exception 'INVALID_PURCHASE_LINES'; end if;
  perform 1 from public.products where id=line.pid for update;
  perform set_config('store.unit_ids','[]',true);
  col := null;
  if item.colour<>'' then
   select * into col from public.product_colours where product_id=line.pid and lower(btrim(colour))=lower(item.colour) for update;
  end if;
  if p_kind='receive' then
   if item.received+line.qty>item.quantity then raise exception 'OVER_RECEIPT'; end if;
   update public.purchase_items set received=received+line.qty where id=item.id;
   update public.products set stock_on_hand=stock_on_hand+line.qty,updated_at=now() where id=line.pid;
   if item.colour<>'' then
    if col.id is null then
     insert into public.product_colours(product_id,colour,quantity,sort_order)
     values(line.pid,item.colour,line.qty,coalesce((select max(sort_order)+1 from public.product_colours where product_id=line.pid),0));
    else
     update public.product_colours set quantity=quantity+line.qty,updated_at=now() where id=col.id;
    end if;
   end if;
  else
   if item.returned+line.qty>item.received or not exists(select 1 from public.products where id=line.pid and stock_on_hand-reserved>=line.qty) then raise exception 'RETURN_EXCEEDS_STOCK'; end if;
   select array_agg(id) into selected from (select id from public.product_units where product_id=line.pid and purchase_id=p_id and state='in_stock' order by id limit line.qty for update)u;
   if cardinality(coalesce(selected,'{}'))<>line.qty then raise exception 'PURCHASE_UNITS_UNAVAILABLE'; end if;
   perform set_config('store.unit_ids',to_jsonb(selected)::text,true);
   update public.purchase_items set returned=returned+line.qty where id=item.id;
   -- Take the pieces out of their colour when it has enough free pieces; otherwise from undefined pieces.
   if col.id is not null and col.quantity-col.reserved>=line.qty then
    update public.product_colours set quantity=quantity-line.qty,updated_at=now() where id=col.id;
   end if;
   update public.products set stock_on_hand=stock_on_hand-line.qty,updated_at=now() where id=line.pid;
  end if;
  insert into public.inventory_movements(product_id,actor_id,delta,reason)
  values(line.pid,p_actor,case when p_kind='receive' then line.qty else -line.qty end,'Purchase '||o.number||' '||p_kind||case when item.colour<>'' then ' ('||item.colour||')' else '' end);
 end loop;
 update public.purchases set status=case when not exists(select 1 from public.purchase_items where purchase_id=p_id and received<quantity) then 'received' else 'partial' end where id=p_id;
 insert into public.purchase_receipts(id,purchase_id,request_key,fingerprint,kind,lines,actor_id,note) values(key,p_id,p_key,fingerprint,p_kind,p_lines,p_actor,p_note);
 perform private.audit(p_actor,'purchase.'||p_kind,'purchases',p_id::text,jsonb_build_object('receipt',key)); return key;
end $$;

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.purchase_save(uuid,uuid,jsonb,jsonb), public.purchase_receive(uuid,uuid,uuid,text,jsonb,text) from public, anon, authenticated;
grant execute on function public.purchase_save(uuid,uuid,jsonb,jsonb), public.purchase_receive(uuid,uuid,uuid,text,jsonb,text) to service_role;
