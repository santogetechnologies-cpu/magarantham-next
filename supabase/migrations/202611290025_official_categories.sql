-- 202611290025_official_categories.sql
-- Final saree classification for Magarantham Silks. After this migration:
--   * exactly these 6 main categories and their subcategories exist (names fixed, all active);
--   * every saree (including archived ones) sits in one of these subcategories;
--   * every other category / subcategory ("Sarees", "Silk Sarees", "All styles", legacy-*,
--     duplicates, wrong groupings) is deleted, together with discounts that targeted them;
--   * a saree saved without a subcategory is classified automatically.
-- Sarees already in an official subcategory keep it (an admin may have chosen it deliberately).
-- Safe to run more than once.

create temporary table official_tree(main_ord int, main_name text, main_slug text, sub_ord int, sub_name text) on commit drop;
insert into official_tree values
 (1,'Heritage & Traditional Sarees','heritage-traditional-sarees',1,'Kanchipuram Silk Sarees'),
 (1,'Heritage & Traditional Sarees','heritage-traditional-sarees',2,'Banarasi Sarees'),
 (1,'Heritage & Traditional Sarees','heritage-traditional-sarees',3,'Gadwal Sarees'),
 (1,'Heritage & Traditional Sarees','heritage-traditional-sarees',4,'Uppada Sarees'),
 (1,'Heritage & Traditional Sarees','heritage-traditional-sarees',5,'Mysore Silk Sarees'),
 (1,'Heritage & Traditional Sarees','heritage-traditional-sarees',6,'Chanderi Sarees'),
 (2,'Casual & Everyday Wear Sarees','casual-everyday-wear-sarees',1,'Linen Sarees'),
 (2,'Casual & Everyday Wear Sarees','casual-everyday-wear-sarees',2,'Cotton Sarees'),
 (2,'Casual & Everyday Wear Sarees','casual-everyday-wear-sarees',3,'Kota Sarees'),
 (2,'Casual & Everyday Wear Sarees','casual-everyday-wear-sarees',4,'Mul Cotton Sarees'),
 (2,'Casual & Everyday Wear Sarees','casual-everyday-wear-sarees',5,'Daily Wear Sarees'),
 (2,'Casual & Everyday Wear Sarees','casual-everyday-wear-sarees',6,'Semi Silk Sarees'),
 (3,'Party Wear & Designer Sarees','party-wear-designer-sarees',1,'Organza Sarees'),
 (3,'Party Wear & Designer Sarees','party-wear-designer-sarees',2,'Cut Work Sarees'),
 (3,'Party Wear & Designer Sarees','party-wear-designer-sarees',3,'Embroidered Sarees'),
 (3,'Party Wear & Designer Sarees','party-wear-designer-sarees',4,'Fancy Sarees'),
 (4,'Printed & Artisanal Sarees','printed-artisanal-sarees',1,'Printed Sarees'),
 (4,'Printed & Artisanal Sarees','printed-artisanal-sarees',2,'Floral Print Sarees'),
 (4,'Printed & Artisanal Sarees','printed-artisanal-sarees',3,'Kalamkari Sarees'),
 (4,'Printed & Artisanal Sarees','printed-artisanal-sarees',4,'Ajrakh Sarees'),
 (4,'Printed & Artisanal Sarees','printed-artisanal-sarees',5,'Bandhani Sarees'),
 (4,'Printed & Artisanal Sarees','printed-artisanal-sarees',6,'Kantha Work Sarees'),
 (4,'Printed & Artisanal Sarees','printed-artisanal-sarees',7,'Embroidery Work Sarees'),
 (5,'Handloom Sarees','handloom-sarees',1,'Soft Silk Sarees'),
 (5,'Handloom Sarees','handloom-sarees',2,'Tussar Silk Sarees'),
 (6,'Regional & Signature Weaves','regional-signature-weaves',1,'Gadwal'),
 (6,'Regional & Signature Weaves','regional-signature-weaves',2,'Banarasi'),
 (6,'Regional & Signature Weaves','regional-signature-weaves',3,'Kanchipuram'),
 (6,'Regional & Signature Weaves','regional-signature-weaves',4,'Uppada'),
 (6,'Regional & Signature Weaves','regional-signature-weaves',5,'Mysore'),
 (6,'Regional & Signature Weaves','regional-signature-weaves',6,'Chanderi');

-- Classification rules for sarees outside the official tree: first matching pattern wins.
-- Matched (case-insensitive) against name, fabric, saree type, design, old category and subcategory.
create table if not exists private.saree_class_rules(ord int primary key, pattern text not null, main_slug text not null, sub_name text not null);
truncate private.saree_class_rules;
insert into private.saree_class_rules values
 (10,'banaras','heritage-traditional-sarees','Banarasi Sarees'),
 (11,'gadwal','heritage-traditional-sarees','Gadwal Sarees'),
 (12,'uppada','heritage-traditional-sarees','Uppada Sarees'),
 (13,'mysore','heritage-traditional-sarees','Mysore Silk Sarees'),
 (14,'chanderi','heritage-traditional-sarees','Chanderi Sarees'),
 (20,'tuss?ar|tussore','handloom-sarees','Tussar Silk Sarees'),
 (30,'organza','party-wear-designer-sarees','Organza Sarees'),
 (31,'cut ?work','party-wear-designer-sarees','Cut Work Sarees'),
 (40,'kalamkari','printed-artisanal-sarees','Kalamkari Sarees'),
 (41,'ajrakh','printed-artisanal-sarees','Ajrakh Sarees'),
 (42,'bandh(a|e)n|bandhej','printed-artisanal-sarees','Bandhani Sarees'),
 (43,'kantha','printed-artisanal-sarees','Kantha Work Sarees'),
 (44,'embroider|chikan|aari|zardo','party-wear-designer-sarees','Embroidered Sarees'),
 (45,'floral','printed-artisanal-sarees','Floral Print Sarees'),
 (46,'print|ikk?at|digital','printed-artisanal-sarees','Printed Sarees'),
 (50,'kanchi|kanjee|kanjivaram|korvai|wedding|bridal|temple|tissue|pattu','heritage-traditional-sarees','Kanchipuram Silk Sarees'),
 (60,'linen','casual-everyday-wear-sarees','Linen Sarees'),
 (61,'\mkota\M','casual-everyday-wear-sarees','Kota Sarees'),
 (62,'\mmul\M|mulmul','casual-everyday-wear-sarees','Mul Cotton Sarees'),
 (63,'silk ?cotton|semi ?silk|art ?silk|luxury|georgette|chiffon|crepe|synthetic|poly','casual-everyday-wear-sarees','Semi Silk Sarees'),
 (64,'cotton|chettinad','casual-everyday-wear-sarees','Cotton Sarees'),
 (70,'fancy|designer|party|sequin','party-wear-designer-sarees','Fancy Sarees'),
 (80,'soft ?silk|handloom|dupion|silk','handloom-sarees','Soft Silk Sarees'),
 (90,'daily|casual','casual-everyday-wear-sarees','Daily Wear Sarees'),
 (999,'.','party-wear-designer-sarees','Fancy Sarees');
revoke all on private.saree_class_rules from public, anon, authenticated;

create or replace function private.norm_cat(t text) returns text language sql immutable set search_path='' as $$
 select lower(regexp_replace(replace(btrim(coalesce(t,'')),' and ',' & '),'\s+',' ','g'));
$$;

-- Official subcategory for one piece of text; specific rules only (null when nothing matches).
create or replace function private.classify_text(p_text text) returns uuid language sql stable security definer set search_path='' as $$
 select s.id
 from private.saree_class_rules r
 join public.product_categories m on m.parent_id is null and m.slug = r.main_slug
 join public.product_categories s on s.parent_id = m.id and private.norm_cat(s.name) = private.norm_cat(r.sub_name)
 where r.ord < 999 and coalesce(p_text,'') ~* r.pattern
 order by r.ord limit 1;
$$;
-- Most telling field first: name, then old subcategory / category, then type, fabric, design.
-- Old column defaults ("Kanchipuram Silk", "Pure Mulberry Silk", "Traditional Zari Border") say nothing.
create or replace function private.classify_saree(p_fields text[]) returns uuid language plpgsql stable security definer set search_path='' as $$
declare f text; hit uuid;
begin
 foreach f in array p_fields loop
   if f is null or btrim(f) = '' or lower(btrim(f)) in ('kanchipuram silk', 'pure mulberry silk', 'traditional zari border', 'sarees', 'saree', 'all styles') then continue; end if;
   hit := private.classify_text(f);
   if hit is not null then return hit; end if;
 end loop;
 select s.id into hit from private.saree_class_rules r
  join public.product_categories m on m.parent_id is null and m.slug = r.main_slug
  join public.product_categories s on s.parent_id = m.id and private.norm_cat(s.name) = private.norm_cat(r.sub_name)
  where r.ord = 999;
 return hit;
end $$;

do $$
declare t record; u record; main_id uuid; sub_id uuid; slug_try text; n int; keep uuid[] := '{}'; p record; target uuid; moved int := 0;
begin
 perform pg_advisory_xact_lock(761117010);

 -- 1. Official main categories (reuse by slug or name; fix name; activate).
 for t in select distinct main_ord, main_name, main_slug from official_tree order by main_ord loop
   main_id := null;
   select id into main_id from public.product_categories
    where parent_id is null and (slug = t.main_slug or private.norm_cat(name) = private.norm_cat(t.main_name))
    order by (slug = t.main_slug) desc, created_at limit 1;
   if main_id is null then
     if exists(select 1 from public.product_categories where slug = t.main_slug) then
       update public.product_categories set slug = slug || '-old-' || substr(md5(id::text), 1, 6) where slug = t.main_slug;
     end if;
     insert into public.product_categories(name, slug, parent_id, active, created_at)
     values (t.main_name, t.main_slug, null, true, now() + make_interval(secs => t.main_ord)) returning id into main_id;
   else
     update public.product_categories set name = t.main_name, active = true where id = main_id;
   end if;
   keep := keep || main_id;

   -- 2. Official subcategories of this main.
   for u in select * from official_tree o where o.main_slug = t.main_slug order by sub_ord loop
     sub_id := null;
     select id into sub_id from public.product_categories
      where parent_id = main_id and private.norm_cat(name) = private.norm_cat(u.sub_name) order by created_at limit 1;
     if sub_id is null then
       slug_try := u.main_slug || '-' || trim(both '-' from lower(regexp_replace(u.sub_name, '[^a-zA-Z0-9]+', '-', 'g')));
       n := 1;
       while exists(select 1 from public.product_categories where slug = slug_try) loop
         n := n + 1;
         slug_try := u.main_slug || '-' || trim(both '-' from lower(regexp_replace(u.sub_name, '[^a-zA-Z0-9]+', '-', 'g'))) || '-' || n;
       end loop;
       insert into public.product_categories(name, slug, parent_id, active, created_at)
       values (u.sub_name, slug_try, main_id, true, now() + make_interval(secs => u.main_ord * 100 + u.sub_ord)) returning id into sub_id;
     else
       update public.product_categories set name = u.sub_name, active = true where id = sub_id;
     end if;
     keep := keep || sub_id;
   end loop;
 end loop;

 -- 3. Move every saree that is not in an official subcategory.
 for p in
   select pr.id,
     array[pr.name, s.name, m.name, pr.category, pr.saree_type, pr.fabric, pr.design] as fields
   from public.products pr
   left join public.product_categories s on s.id = pr.subcategory_id
   left join public.product_categories m on m.id = s.parent_id
   where pr.subcategory_id is null
      or not (pr.subcategory_id = any(keep))
      or s.parent_id is null           -- assigned to a main category instead of a subcategory
 loop
   target := private.classify_saree(p.fields);
   if target is null then raise exception 'CLASSIFICATION_TREE_MISSING'; end if;
   update public.products set subcategory_id = target, updated_at = now() where id = p.id;
   moved := moved + 1;
 end loop;

 -- 4. Remove everything else.
 delete from public.catalog_discounts
  where scope in ('category', 'subcategory') and target_id is not null and not (target_id = any(keep));
 update public.banners set category_id = null where category_id is not null and not (category_id = any(keep));
 delete from public.product_categories where parent_id is not null and not (id = any(keep));
 delete from public.product_categories where not (id = any(keep));

 raise notice 'Official categories ready: % categories kept, % sarees reclassified', cardinality(keep), moved;
end $$;

-- 5. A saree saved without a subcategory is classified automatically (runs before product_category_guard,
--    which then copies the main category name into products.category).
create or replace function private.product_auto_classify() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.subcategory_id is null then
   new.subcategory_id := private.classify_saree(array[new.name, new.category, new.saree_type, new.fabric, new.design]);
 end if;
 return new;
end $$;
drop trigger if exists product_auto_classify on public.products;
create trigger product_auto_classify before insert or update of subcategory_id, name on public.products
 for each row execute function private.product_auto_classify();

revoke all on all functions in schema private from public, anon, authenticated;
