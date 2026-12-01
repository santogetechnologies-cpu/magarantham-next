// Migration 026: the six supplier lists replace every earlier saree; categories untouched.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const uid = () => crypto.randomUUID();
const q = async (sql: string, args: unknown[] = []) => (await db.query<Record<string, any>>(sql, args)).rows;
const one = async (sql: string, args: unknown[] = []) => (await q(sql, args))[0] || {};
const FINAL = "202612010026_final_saree_list.sql";
const migration = (f: string) => readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8");
let owner: string, ordered: string, categoriesBefore: Record<string, any>[];

before(async () => {
  await db.exec(
    `create role anon;create role authenticated;create role service_role bypassrls;create role supabase_auth_admin;create schema auth;create schema storage;create table auth.users(id uuid primary key,email text,raw_app_meta_data jsonb default '{}',raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.jwt() returns jsonb language sql as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;grant usage on schema auth to authenticated;grant execute on all functions in schema auth to authenticated;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`,
  );
  const files = (await readdir(new URL("../supabase/migrations/", import.meta.url))).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    if (file === "202611270024_opening_stock_categories.sql") {
      owner = uid();
      await db.query("insert into auth.users(id,email,raw_app_meta_data) values($1,'owner@example.test','{}')", [owner]);
    }
    if (file === FINAL) {
      // The live shop before the switch: a customer has ordered one of the old opening sarees.
      await db.exec("update store_settings set ordering_enabled=true,checkout_mode='both',whatsapp_phone='919876543210',upi_id='s@upi',upi_name='S',shipping_paise=0,tax_bps=0");
      const customer = uid();
      await db.query("insert into auth.users(id,email,raw_app_meta_data) values($1,'c@example.test',$2)", [customer, JSON.stringify({ store_role: "customer" })]);
      ordered = (await one("select id from products where sku='MS-WK-01'")).id;
      await db.query("select colour_stock_save($1,$2,$3,null,'')", [owner, ordered, JSON.stringify([{ colour: "Red", quantity: 2, image_path: "/assets/product-01.jpg" }])]);
      const red = (await one("select id from product_colours where product_id=$1", [ordered])).id;
      await db.query("select create_checkout($1,$2,$3,$4,'upi',null)", [customer, uid(), JSON.stringify([{ product_id: ordered, colour_id: red, quantity: 1 }]),
        JSON.stringify({ name: "Test", phone: "9876543210", line1: "1 Main Road", line2: "", city: "Nagercoil", state: "TN", pin: "629003" })]);
      // As on the live database: stickers of some old sarees no longer match their stock count.
      await db.query("delete from product_units where id in (select id from product_units where product_id=$1 and state='in_stock' order by id limit 2)", [ordered]);
      const other = (await one("select id from products where sku='MS-WK-02'")).id;
      await db.query("update product_units set state='removed' where product_id=$1 and state='in_stock'", [other]);
      await db.query("insert into order_items(order_id,product_id,name,image_path,quantity,unit_price_paise,list_price_paise,line_total_paise) select order_id,$1,'Old',''::text,1,1,1,1 from order_items limit 1", [other]);
      categoriesBefore = await q("select id,name,parent_id,active from product_categories order by id");
    }
    await db.exec(await migration(file));
  }
});
after(async () => {
  await db.close();
});

test("1. exactly the 211 sarees / 483 pieces from the six lists are on sale", async () => {
  const live = await q("select split_part(sku,'-',2) code, count(*)::int sarees, sum(stock_on_hand)::int pieces, sum(stock_on_hand::bigint*purchase_price_paise)::bigint cost, sum(stock_on_hand::bigint*price_paise)::bigint sell from products where not archived group by 1 order by 1");
  assert.deepEqual(live.map((r) => [r.code, r.sarees, r.pieces, Number(r.cost) / 100, Number(r.sell) / 100]), [
    ["MSSH", 23, 63, 160195, 240292.5],
    ["SSDM", 36, 114, 418920, 628380],
    ["SSMG", 24, 47, 490200, 735300],
    ["SSML", 25, 107, 526800, 869530],
    ["SSRV", 39, 88, 344960, 517440],
    ["SSTL", 64, 64, 205617, 308425.5],
  ]);
});

test("2. one barcode per saree, one sticker per piece, no barcodes on colours", async () => {
  const bad = await q("select sku from products where not archived and (barcode is distinct from sku or sku !~ '^MS-[A-Z]{4}-[0-9]{2}$')");
  assert.deepEqual(bad, []);
  assert.equal(Number((await one("select count(distinct barcode) n from products where not archived")).n), 211);
  assert.equal(Number((await one("select count(*) n from product_units u join products p on p.id=u.product_id where u.state='in_stock' and not p.archived")).n), 483);
  assert.equal(Number((await one("select count(*) n from product_colours c join products p on p.id=c.product_id where not p.archived")).n), 0, "colours start undefined");
  const cols = (await q("select column_name from information_schema.columns where table_name='product_colours'")).map((r) => r.column_name);
  assert.ok(!cols.includes("barcode"));
});

test("3. every saree has a description, a selling price and the right category", async () => {
  assert.equal(Number((await one("select count(*) n from products where not archived and (length(description)<20 or price_paise<=0 or purchase_price_paise<=0 or price_paise<purchase_price_paise)")).n), 0);
  const where = async (sku: string) => one("select m.name main, s.name sub, p.name from products p join product_categories s on s.id=p.subcategory_id join product_categories m on m.id=s.parent_id where p.sku=$1", [sku]);
  assert.deepEqual(await where("MS-MSSH-01"), { main: "Handloom Sarees", sub: "Tussar Silk Sarees", name: "Tussar Munga Silk Saree with Embroidery Work" });
  assert.deepEqual(await where("MS-MSSH-12"), { main: "Casual & Everyday Wear Sarees", sub: "Kota Sarees", name: (await where("MS-MSSH-12")).name });
  assert.equal((await where("MS-MSSH-18")).sub, "Kalamkari Sarees");
  assert.equal((await where("MS-SSDM-22")).sub, "Daily Wear Sarees");
  assert.equal((await where("MS-SSMG-07")).sub, "Kanchipuram Silk Sarees");
  assert.equal((await where("MS-SSML-03")).sub, "Printed Sarees");
  assert.equal((await where("MS-SSML-14")).sub, "Semi Silk Sarees");
  assert.equal((await where("MS-SSRV-01")).sub, "Cotton Sarees");
  assert.equal((await where("MS-SSTL-55")).sub, "Kanchipuram Silk Sarees");
  const p = await one("select price_paise, purchase_price_paise, description from products where sku='MS-SSML-01'");
  assert.deepEqual([p.price_paise, p.purchase_price_paise], [1385000, 840000]);
});

test("4. old sarees removed; one with a customer order is kept hidden for history; categories untouched", async () => {
  assert.equal(Number((await one("select count(*) n from products where sku ~ '^MS-(WK|CB|SD|AK)-' and not archived")).n), 0);
  const kept = await one("select archived, published, stock_on_hand, reserved from products where id=$1", [ordered]);
  assert.deepEqual(kept, { archived: true, published: false, stock_on_hand: 1, reserved: 1 }, "only the piece held by the order remains");
  assert.equal(Number((await one("select count(*) n from products where archived")).n), 2);
  assert.equal(Number((await one("select stock_on_hand from products where sku='MS-WK-02'")).stock_on_hand), 0, "old stock thrown away even with mismatched stickers");
  assert.deepEqual(await q("select id,name,parent_id,active from product_categories order by id"), categoriesBefore);
  assert.equal(Number((await one("select count(*) n from purchases where supplier_invoice in ('203','OPENING-CB-P1','OPENING-WK','SDHS-685/26-27')")).n), 0);
});

test("5. each list is a received purchase from its supplier; running it again changes nothing", async () => {
  const bills = await q("select s.name, p.status, (select sum(quantity) from purchase_items i where i.purchase_id=p.id)::int pcs, (select count(*) from product_units u where u.purchase_id=p.id)::int stickers from purchases p join suppliers s on s.id=p.supplier_id where p.supplier_invoice like 'FINAL-LIST-%' order by s.name");
  assert.deepEqual(bills.map((b) => [b.name, b.status, b.pcs, b.stickers]), [
    ["MSSH", "received", 63, 63], ["SSDM", "received", 114, 114], ["SSMG", "received", 47, 47],
    ["SSML", "received", 107, 107], ["SSRV", "received", 88, 88], ["SSTL", "received", 64, 64],
  ]);
  const snapshot = await q("select id, sku, stock_on_hand from products order by id");
  await db.exec(await migration(FINAL));
  assert.deepEqual(await q("select id, sku, stock_on_hand from products order by id"), snapshot);
  assert.equal(Number((await one("select count(*) n from purchases")).n), 6);
});
