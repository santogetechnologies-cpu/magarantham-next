// Official category tree (migration 025): exactly 6 main categories with their subcategories,
// every saree classified, every other category removed. Runs every migration in PGlite.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const uid = () => crypto.randomUUID();
const rows = async (sql: string, args: unknown[] = []) => (await db.query<Record<string, any>>(sql, args)).rows;
const one = async (sql: string, args: unknown[] = []) => (await rows(sql, args))[0] || {};
const FINAL = "202611290025_official_categories.sql";
const migration = (f: string) => readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8");

const OFFICIAL: Record<string, string[]> = {
  "Heritage & Traditional Sarees": ["Kanchipuram Silk Sarees", "Banarasi Sarees", "Gadwal Sarees", "Uppada Sarees", "Mysore Silk Sarees", "Chanderi Sarees"],
  "Casual & Everyday Wear Sarees": ["Linen Sarees", "Cotton Sarees", "Kota Sarees", "Mul Cotton Sarees", "Daily Wear Sarees", "Semi Silk Sarees"],
  "Party Wear & Designer Sarees": ["Organza Sarees", "Cut Work Sarees", "Embroidered Sarees", "Fancy Sarees"],
  "Printed & Artisanal Sarees": ["Printed Sarees", "Floral Print Sarees", "Kalamkari Sarees", "Ajrakh Sarees", "Bandhani Sarees", "Kantha Work Sarees", "Embroidery Work Sarees"],
  "Handloom Sarees": ["Soft Silk Sarees", "Tussar Silk Sarees"],
  "Regional & Signature Weaves": ["Gadwal", "Banarasi", "Kanchipuram", "Uppada", "Mysore", "Chanderi"],
};

let admin: string;
const ids: Record<string, string> = {};
async function cat(name: string, slug: string, parent: string | null) {
  const id = uid();
  await db.query("insert into product_categories(id,name,slug,parent_id,active) values($1,$2,$3,$4,true)", [id, name, slug, parent]);
  return id;
}
async function saree(key: string, name: string, sub: string | null, fabric = "") {
  const id = uid();
  ids[key] = id;
  await db.query(
    "insert into products(id,sku,slug,name,category,colour,image_path,price_paise,stock_on_hand,published,subcategory_id,fabric) values($1::uuid,$1::text,$1::text,$2,'Sarees','',''::text,100000,1,true,$3,$4)",
    [id, name, sub, fabric],
  );
}
const placed = (key: string) =>
  one("select m.name main, s.name sub from products p join product_categories s on s.id=p.subcategory_id join product_categories m on m.id=s.parent_id where p.id=$1", [ids[key]]);

before(async () => {
  await db.exec(
    `create role anon;create role authenticated;create role service_role bypassrls;create role supabase_auth_admin;create schema auth;create schema storage;create table auth.users(id uuid primary key,email text,raw_app_meta_data jsonb default '{}',raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.jwt() returns jsonb language sql as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;grant usage on schema auth to authenticated;grant execute on all functions in schema auth to authenticated;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`,
  );
  const files = (await readdir(new URL("../supabase/migrations/", import.meta.url))).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    if (file === "202611270024_opening_stock_categories.sql") {
      admin = uid();
      await db.query("insert into auth.users(id,email,raw_app_meta_data) values($1,'owner@example.test','{}')", [admin]);
    }
    if (file === FINAL) {
      // A messy live database: junk trees, duplicates, sarees with no or wrong category.
      const sarees = await cat("Sarees", "junk-sarees", null);
      const silk = await cat("Silk Sarees", "junk-silk-sarees", sarees);
      const allStyles = await cat("All styles", "junk-all", sarees);
      const dupMain = await cat("heritage and traditional sarees", "heritage-dup", null);
      const dupKanchi = await cat("Kanchipuram silk sarees", "heritage-dup-kanchi", dupMain);
      const bridal = await cat("Bridal", "junk-bridal", null);
      const bridalSub = await cat("Bridal Collection", "junk-bridal-collection", bridal);
      const regional = (await one("select id from product_categories where slug='regional-signature-weaves'")).id;
      await db.query("delete from product_categories where parent_id=$1 and name in ('Banarasi','Mysore')", [regional]);
      await cat("Paithani", "regional-paithani", regional);
      await saree("kanchi", "Kanchipuram Bridal Silk", silk);
      await saree("softsilk", "Soft Silk Saree", allStyles);
      await saree("banarasi", "Banarasi Katan Silk", dupKanchi);
      await saree("linen", "Pure Linen Saree", null);
      await saree("onMain", "Organza Party Saree", bridalSub);
      await saree("cotton", "Chettinad Cotton Saree", silk, "Cotton");
      await saree("kalamkari", "Pen Kalamkari Saree", silk);
      await saree("mystery", "Moonlight Special", silk);
      await saree("unknown", "Moonlight Special 2", allStyles);
      await db.query("insert into catalog_discounts(name,scope,target_id,discount_bps,active) values('Junk',$1,$2,1000,true)", ["subcategory", silk]);
      await db.query("update banners set category_id=null");
    }
    await db.exec(await migration(file));
  }
});
after(async () => {
  await db.close();
});

test("1. exactly the 6 official main categories with exactly their subcategories remain", async () => {
  const mains = await rows("select id,name from product_categories where parent_id is null order by created_at");
  assert.deepEqual(mains.map((m) => m.name), Object.keys(OFFICIAL));
  for (const m of mains) {
    const subs = await rows("select name, active from product_categories where parent_id=$1 order by name", [m.id]);
    assert.deepEqual(subs.map((s) => s.name), [...OFFICIAL[m.name]].sort(), m.name);
    assert.ok(subs.every((s) => s.active));
  }
  assert.equal(Number((await one("select count(*) n from product_categories")).n), 37);
  // Nothing nested deeper than main > sub.
  assert.equal(Number((await one("select count(*) n from product_categories s join product_categories p on p.id=s.parent_id where p.parent_id is not null")).n), 0);
});

test("2. every saree is in an official subcategory and its category text matches", async () => {
  const bad = await rows("select p.name from products p left join product_categories s on s.id=p.subcategory_id left join product_categories m on m.id=s.parent_id where s.id is null or m.id is null or m.parent_id is not null or p.category<>m.name");
  assert.deepEqual(bad, []);
  assert.equal(Number((await one("select count(*) n from products where sku ~ '^MS-(WK|CB|SD|AK)-'")).n), 95, "opening stock kept");
});

test("3. sarees outside the tree are classified by what they are", async () => {
  const expect: Record<string, [string, string]> = {
    kanchi: ["Heritage & Traditional Sarees", "Kanchipuram Silk Sarees"],
    softsilk: ["Handloom Sarees", "Soft Silk Sarees"],
    banarasi: ["Heritage & Traditional Sarees", "Banarasi Sarees"],
    linen: ["Casual & Everyday Wear Sarees", "Linen Sarees"],
    onMain: ["Party Wear & Designer Sarees", "Organza Sarees"],
    cotton: ["Casual & Everyday Wear Sarees", "Cotton Sarees"],
    kalamkari: ["Printed & Artisanal Sarees", "Kalamkari Sarees"],
    mystery: ["Handloom Sarees", "Soft Silk Sarees"],
    unknown: ["Party Wear & Designer Sarees", "Fancy Sarees"],
  };
  for (const [k, [main, sub]] of Object.entries(expect)) assert.deepEqual(await placed(k), { main, sub }, k);
});

test("4. discounts on deleted categories are removed; running the migration again changes nothing", async () => {
  assert.equal(Number((await one("select count(*) n from catalog_discounts where name='Junk'")).n), 0);
  const before = await rows("select id,name,parent_id from product_categories order by id");
  const prodBefore = await rows("select id,subcategory_id from products order by id");
  await db.exec(await migration(FINAL));
  assert.deepEqual(await rows("select id,name,parent_id from product_categories order by id"), before);
  assert.deepEqual(await rows("select id,subcategory_id from products order by id"), prodBefore);
});

test("5. a saree saved without a subcategory is classified automatically; admins can still move it", async () => {
  const id = uid();
  await db.query("select admin_save($1,'products',$2,$3)", [admin, id, JSON.stringify({
    sku: "NEW-1", slug: "new-1", name: "Tussar Silk Saree", category: "x", colour: "", image_path: "/assets/product-01.jpg",
    price_paise: 500000, discount_percent: 0, published: true, archived: false, featured: false, subcategory_id: null,
  })]);
  assert.deepEqual(
    await one("select m.name main, s.name sub, p.category from products p join product_categories s on s.id=p.subcategory_id join product_categories m on m.id=s.parent_id where p.id=$1", [id]),
    { main: "Handloom Sarees", sub: "Tussar Silk Sarees", category: "Handloom Sarees" },
  );
  const gadwal = await one("select s.id from product_categories s join product_categories m on m.id=s.parent_id where m.slug='regional-signature-weaves' and s.name='Gadwal'");
  await db.query("select admin_save($1,'products',$2,$3)", [admin, id, JSON.stringify({ subcategory_id: gadwal.id })]);
  assert.equal((await one("select category from products where id=$1", [id])).category, "Regional & Signature Weaves");
});
