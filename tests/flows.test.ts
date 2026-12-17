// Deep flow tests, module by module, against the FULL current migration chain (what Supabase runs).
// After every module the whole database is checked for stock/colour/ledger consistency.
import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const uid = () => crypto.randomUUID();
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const address = { name: "Flow Customer", phone: "9876543210", line1: "12 Temple Street", line2: "", city: "Nagercoil", state: "Tamil Nadu", pin: "629003" };

const q = async (sql: string, args: unknown[] = []) => (await db.query<Record<string, any>>(sql, args)).rows;
const one = async (sql: string, args: unknown[] = []) => (await q(sql, args))[0] || {};
const scalar = async (sql: string, args: unknown[] = []) => Object.values(await one(sql, args))[0] as any;
const rejects = (p: Promise<unknown>, code: string | RegExp) =>
  assert.rejects(p, (e: Error) => (typeof code === "string" ? e.message.includes(code) : code.test(e.message)), `expected ${code}`);

async function user(role: string | null, email = `${uid()}@example.test`) {
  const id = uid();
  await db.query("insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data) values($1,$2,$3,$4)", [
    id, email, JSON.stringify(role ? { store_role: role } : {}), JSON.stringify({ name: role || "owner" }),
  ]);
  return id;
}

let owner: string, manager: string, cashier: string, customer: string, customer2: string, carrier: string;
const sub = async (main: string, name: string) =>
  String(await scalar("select s.id from product_categories s join product_categories m on m.id=s.parent_id where m.slug=$1 and s.name=$2", [main, name]));

/** A saree created the way the admin screen does it: admin_save, then pieces + colours. */
async function saree(opts: { name?: string; price?: number; total?: number; colours?: { colour: string; quantity: number; image_path?: string }[]; sub?: string | null; gst_enabled?: boolean } = {}) {
  const id = uid();
  const sku = `FT-${id.slice(0, 8).toUpperCase()}`;
  await scalar("select admin_save($1,'products',$2,$3)", [owner, id, JSON.stringify({
    sku, barcode: sku, slug: sku.toLowerCase(), name: opts.name || "Flow Kanchipuram Silk Saree", category: "x", colour: "",
    image_path: "", price_paise: opts.price ?? 500000, discount_percent: 0, published: true, archived: false, featured: false,
    gst_enabled: opts.gst_enabled ?? false,
    subcategory_id: opts.sub === undefined ? await sub("heritage-traditional-sarees", "Kanchipuram Silk Sarees") : opts.sub,
  })]);
  await scalar("select colour_stock_save($1,$2,$3,$4,'Opening')", [owner, id,
    JSON.stringify((opts.colours || []).map((c) => ({ colour: c.colour, quantity: c.quantity, image_path: c.image_path ?? "/assets/product-01.jpg" }))),
    opts.total ?? 0]);
  return id;
}
const colourId = async (p: string, colour: string) => String(await scalar("select id from product_colours where product_id=$1 and colour=$2", [p, colour]));
const stock = (p: string) => one("select stock_on_hand,reserved,undefined_quantity,online_available from store_catalogue where id=$1", [p]);
const colourQty = async (p: string) => Object.fromEntries((await q("select colour,quantity,reserved from product_colours where product_id=$1", [p])).map((r) => [r.colour, `${r.quantity}/${r.reserved}`]));

async function posQuote(actor: string, cart: object[], discount = 0) {
  return scalar("select pos_quote($1,$2,$3)", [actor, JSON.stringify(cart), discount]);
}
async function posSale(actor: string, cart: object[], o: { discount?: number; reason?: string; tenders?: object[]; key?: string; bank?: boolean; phone?: string } = {}) {
  const quote = await posQuote(actor, cart, o.discount || 0);
  const total = Number(quote.total_paise);
  const tenders = o.tenders || [{ method: "cash", amount_paise: total, reference: "" }];
  const cash = (tenders as any[]).filter((t) => t.method === "cash").reduce((s, t) => s + t.amount_paise, 0);
  return String(await scalar("select pos_checkout($1,$2,$3,$4,$5,$6,$7,$8)", [
    actor, o.key || uid(), JSON.stringify(cart), JSON.stringify({ name: "Walk-in", phone: o.phone || "", discount_reason: o.reason || "" }),
    o.discount || 0, JSON.stringify(tenders), cash, o.bank ?? false,
  ]));
}
const order = (c: string, lines: object[], coupon: string | null = null, channel = "upi") =>
  scalar("select create_checkout($1,$2,$3,$4,$5,$6)", [c, uid(), JSON.stringify(lines), JSON.stringify(address), channel, coupon]).then(String);
async function pay(o: string, actor = manager, amount?: number) {
  const total = amount ?? Number(await scalar("select total_paise from orders where id=$1", [o]));
  return scalar("select record_payment($1,$2,$3,$4,'INR','manual',$5,$6)", [o, `manual:${uid()}`, null, total, actor, `UTR${Date.now()}${Math.floor(Math.random() * 1000)}`]);
}
const status = (o: string, s: string, actor = manager, note = "") => scalar("select change_order_status($1,$2,$3,$4)", [actor, o, s, note]);

/** Whole-database consistency: the rules that keep POS, website and accounts in sync. */
async function invariants(label: string) {
  const units = await q(`select p.sku, p.stock_on_hand, (select count(*) from product_units u where u.product_id=p.id and u.state='in_stock')::int units
                         from products p where p.stock_on_hand <> (select count(*) from product_units u where u.product_id=p.id and u.state='in_stock')`);
  assert.deepEqual(units, [], `${label}: barcode units must equal stock`);
  const holds = await q(`select p.sku, p.reserved, coalesce((select sum(i.quantity) from order_items i join orders o on o.id=i.order_id where i.product_id=p.id and o.stock_state='reserved'),0)::int held
                         from products p where p.reserved <> coalesce((select sum(i.quantity) from order_items i join orders o on o.id=i.order_id where i.product_id=p.id and o.stock_state='reserved'),0)`);
  assert.deepEqual(holds, [], `${label}: product holds must equal unpaid online orders`);
  const colourHolds = await q(`select c.colour, c.reserved, coalesce((select sum(i.quantity) from order_items i join orders o on o.id=i.order_id where i.colour_id=c.id and o.stock_state='reserved'),0)::int held
                               from product_colours c where c.reserved <> coalesce((select sum(i.quantity) from order_items i join orders o on o.id=i.order_id where i.colour_id=c.id and o.stock_state='reserved'),0)`);
  assert.deepEqual(colourHolds, [], `${label}: colour holds must equal unpaid online orders`);
  const over = await q(`select p.sku from products p where p.reserved > p.stock_on_hand or p.stock_on_hand < 0
                        or coalesce((select sum(quantity) from product_colours c where c.product_id=p.id),0) > p.stock_on_hand`);
  assert.deepEqual(over, [], `${label}: colours/holds must fit inside stock`);
  const ledger = await q(`select p.sku, p.stock_on_hand, sum(m.delta)::int moved from products p join inventory_movements m on m.product_id=p.id
                          where p.sku like 'FT-%' group by p.id having sum(m.delta) <> p.stock_on_hand`);
  assert.deepEqual(ledger, [], `${label}: every stock change must be in the movement ledger`);
  const tree = await q(`select p.sku from products p left join product_categories s on s.id=p.subcategory_id left join product_categories m on m.id=s.parent_id
                        where s.id is null or m.id is null or m.parent_id is not null`);
  assert.deepEqual(tree, [], `${label}: every saree must sit in main > sub category`);
}

before(async () => {
  await db.exec(
    `create role anon;create role authenticated;create role service_role bypassrls;create role supabase_auth_admin;create schema auth;create schema storage;create table auth.users(id uuid primary key,email text,raw_app_meta_data jsonb default '{}',raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.jwt() returns jsonb language sql as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;grant usage on schema auth to authenticated;grant execute on all functions in schema auth to authenticated;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`,
  );
  const files = (await readdir(new URL("../supabase/migrations/", import.meta.url))).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    // The owner is created directly in Supabase Auth before the opening-stock import (as on the live project).
    if (file === "202611270024_opening_stock_categories.sql") owner = await user(null, "owner@magarantham.test");
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
  }
  await db.exec("update store_settings set ordering_enabled=true,checkout_mode='both',whatsapp_phone='919876543210',upi_id='store@upi',upi_name='Store',shipping_paise=0,tax_bps=0,reservation_minutes=60");
  await db.exec("update pos_settings set enabled=true,max_discount_bps=1000,tax_bps=0");
  manager = await user("manager");
  cashier = await user("billing");
  customer = await user("customer");
  customer2 = await user("customer");
  const policy = await scalar("select id from salary_policies order by created_at limit 1");
  await db.query("insert into employees(id,code,name,employment,pay_basis,rate_paise,policy_id,joined_on,profile_id,active) values(gen_random_uuid(),'EMP-CASH','Cashier','full_time','monthly',1500000,$1,'2026-01-01',$2,true)", [policy, cashier]);
  carrier = String(await scalar("select id from tracking_providers where name='The Professional Couriers'"));
});
after(async () => {
  await db.close();
});
afterEach(async (t) => {
  await invariants(t.name);
});

// ---------------------------------------------------------------------------------------------
test("01 auth & roles: owner from Supabase Auth is superadmin; roles and permissions hold", async () => {
  assert.equal(await scalar("select role::text from profiles where id=$1", [owner]), "superadmin");
  assert.equal(await scalar("select role::text from profiles where id=$1", [customer]), "customer");
  assert.equal(await scalar("select role::text from profiles where id=$1", [cashier]), "billing");
  // Public sign-up through Supabase directly is refused (the store's /register creates customers).
  assert.match(JSON.stringify(await scalar("select reject_public_signup('{}'::jsonb)")), /403/);
  // Billing staff: POS only, and only while their employee record is active.
  assert.equal(await scalar("select private.can_actor($1,'pos')", [cashier]), true);
  assert.equal(await scalar("select private.can_actor($1,'inventory')", [cashier]), false);
  await db.query("update employees set active=false where profile_id=$1", [cashier]);
  assert.equal(await scalar("select private.can_actor($1,'pos')", [cashier]), false);
  await db.query("update employees set active=true where profile_id=$1", [cashier]);
  // Customers cannot use staff functions.
  await rejects(scalar("select adjust_stock($1,$2,1,'Hack')", [customer, uid()]), "FORBIDDEN");
  // Manager permissions come only from protected profile data and can be limited.
  await scalar("select staff_update($1,$2,$3,false)", [owner, manager, ["catalogue", "inventory", "orders", "payments", "shipping", "pos", "purchases", "expenses", "reports"]]);
  assert.equal(await scalar("select private.can_actor($1,'offers')", [manager]), false);
  await rejects(scalar("select staff_update($1,$1,'{}',true)", [owner]), /LAST_SUPERADMIN|FORBIDDEN/);
});

test("02 catalogue: create, barcode rules, auto-classify, move category, archive keeps stock units", async () => {
  // Saved without a subcategory -> classified automatically.
  const linen = await saree({ name: "Pure Linen Jamdani Saree", sub: null, total: 2 });
  assert.equal(await scalar("select s.name from products p join product_categories s on s.id=p.subcategory_id where p.id=$1", [linen]), "Linen Sarees");
  assert.equal(await scalar("select category from products where id=$1", [linen]), "Casual & Everyday Wear Sarees");
  // Barcode must be unique and MSU is reserved for unit stickers.
  const code = await scalar("select barcode from products where id=$1", [linen]);
  await rejects(scalar("select admin_save($1,'products',null,$2)", [owner, JSON.stringify({ sku: "DUP-1", barcode: code, slug: "dup-1", name: "Dup", category: "x", colour: "", image_path: "", price_paise: 1, discount_percent: 0, published: false, archived: false, featured: false })]), "BARCODE_ALREADY_USED");
  await rejects(scalar("select admin_save($1,'products',null,$2)", [owner, JSON.stringify({ sku: "MSU000000000001", slug: "msu-x", name: "Bad", category: "x", colour: "", image_path: "", price_paise: 1, discount_percent: 0, published: false, archived: false, featured: false })]), /RESERVED_BARCODE_PREFIX|product_barcode_namespace/);
  // Move to another category.
  const regional = await sub("regional-signature-weaves", "Kanchipuram");
  await scalar("select admin_save($1,'products',$2,$3)", [owner, linen, JSON.stringify({ subcategory_id: regional })]);
  assert.equal(await scalar("select category from products where id=$1", [linen]), "Regional & Signature Weaves");
  // Archive and restore: units stay with the stock, so the saree still sells after restoring.
  await db.query("update products set archived=true where id=$1", [linen]);
  await db.query("update products set archived=false where id=$1", [linen]);
  await posSale(manager, [{ product_id: linen, quantity: 1, unit_ids: [] }]);
  assert.equal((await stock(linen)).stock_on_hand, 1);
  // A hidden subcategory hides the saree from POS and checkout.
  await db.query("update product_categories set active=false where id=$1", [regional]);
  await rejects(posQuote(manager, [{ product_id: linen, quantity: 1, unit_ids: [] }]), "PRODUCT_UNAVAILABLE");
  await db.query("update product_categories set active=true where id=$1", [regional]);
});

test("03 colour stock: split, undefined, photos, edits that would break stock are refused", async () => {
  const p = await saree({ total: 10, colours: [{ colour: "Green", quantity: 3 }, { colour: "Red", quantity: 5 }, { colour: "Violet", quantity: 2, image_path: "" }] });
  assert.deepEqual(await stock(p), { stock_on_hand: 10, reserved: 0, undefined_quantity: 0, online_available: 8 });
  // Staff remove 1 damaged undefined piece: none left undefined, so it must come out of a colour first.
  await rejects(scalar("select adjust_stock($1,$2,-1,'Damaged')", [manager, p]), "COLOUR_STOCK_EXCEEDS_TOTAL");
  await scalar("select colour_stock_save($1,$2,$3,null,'fix')", [owner, p, JSON.stringify([
    { id: await colourId(p, "Green"), colour: "Green", quantity: 2, image_path: "/assets/product-01.jpg" },
    { id: await colourId(p, "Red"), colour: "Red", quantity: 5, image_path: "/assets/product-01.jpg" },
    { id: await colourId(p, "Violet"), colour: "Violet", quantity: 2, image_path: "" },
  ])]);
  await scalar("select adjust_stock($1,$2,-1,'Damaged green')", [manager, p]);
  assert.deepEqual(await stock(p), { stock_on_hand: 9, reserved: 0, undefined_quantity: 0, online_available: 7 });
  // Rename a colour keeps its pieces; total pieces can be raised together with colours.
  await scalar("select colour_stock_save($1,$2,$3,12,'Received 3 more')", [owner, p, JSON.stringify([
    { id: await colourId(p, "Green"), colour: "Bottle Green", quantity: 2, image_path: "/assets/product-01.jpg" },
    { id: await colourId(p, "Red"), colour: "Red", quantity: 5, image_path: "/assets/product-01.jpg" },
    { id: await colourId(p, "Violet"), colour: "Violet", quantity: 2, image_path: "/assets/product-02.jpg" },
  ])]);
  assert.deepEqual(await colourQty(p), { "Bottle Green": "2/0", Red: "5/0", Violet: "2/0" });
  assert.equal((await stock(p)).undefined_quantity, 3);
  // Only catalogue staff can edit colours; changing total pieces needs inventory permission too.
  await rejects(scalar("select colour_stock_save($1,$2,'[]',null,'')", [cashier, p]), "FORBIDDEN");
});

test("04 purchases: draft -> ordered -> partial/full receive -> pay -> return to supplier", async () => {
  const supplier = uid();
  await scalar("select erp_save($1,'suppliers',$2,$3)", [manager, supplier, JSON.stringify({ name: "Flow Silk Mills", phone: "", email: "", address: "", gstin: "", active: true })]);
  const p = await saree({ name: "Flow Soft Silk Saree", sub: await sub("handloom-sarees", "Soft Silk Sarees") });
  const po = uid();
  await scalar("select purchase_save($1,$2,$3,$4)", [manager, po, JSON.stringify({ supplier_id: supplier, supplier_invoice: "INV-77", note: "", expected_on: null }), JSON.stringify([{ product_id: p, quantity: 5, unit_cost_paise: 300000, tax_bps: 500 }])]);
  await rejects(scalar("select purchase_receive($1,$2,$3,'receive',$4,'')", [manager, po, uid(), JSON.stringify([{ product_id: p, quantity: 1 }])]), "PURCHASE_NOT_ORDERED");
  await scalar("select purchase_status($1,$2,'ordered')", [manager, po]);
  await rejects(scalar("select purchase_save($1,$2,$3,$4)", [manager, po, JSON.stringify({ supplier_id: supplier, supplier_invoice: "INV-77", note: "", expected_on: null }), JSON.stringify([{ product_id: p, quantity: 6, unit_cost_paise: 1, tax_bps: 0 }])]), "PURCHASE_LOCKED");
  const key = uid();
  await scalar("select purchase_receive($1,$2,$3,'receive',$4,'Truck 1')", [manager, po, key, JSON.stringify([{ product_id: p, quantity: 3 }])]);
  await scalar("select purchase_receive($1,$2,$3,'receive',$4,'Truck 1')", [manager, po, key, JSON.stringify([{ product_id: p, quantity: 3 }])]); // retry: no double stock
  assert.equal(await scalar("select status from purchases where id=$1", [po]), "partial");
  assert.equal((await stock(p)).stock_on_hand, 3);
  await rejects(scalar("select purchase_receive($1,$2,$3,'receive',$4,'')", [manager, po, uid(), JSON.stringify([{ product_id: p, quantity: 3 }])]), "OVER_RECEIPT");
  await scalar("select purchase_receive($1,$2,$3,'receive',$4,'Truck 2')", [manager, po, uid(), JSON.stringify([{ product_id: p, quantity: 2 }])]);
  assert.equal(await scalar("select status from purchases where id=$1", [po]), "received");
  assert.equal((await stock(p)).undefined_quantity, 5, "received pieces arrive with colour undefined");
  assert.equal(Number(await scalar("select count(*) from product_units where purchase_id=$1", [po])), 5, "one barcode sticker per received piece");
  // Due = 5 x 3000 + 5% GST = 15,750
  const due = async () => Number(await scalar("select private.purchase_due($1)", [po]));
  assert.equal(await due(), 1575000);
  await rejects(scalar("select purchase_pay($1,$2,$3,'paid',2000000,'bank','NEFT-123456',true)", [manager, po, uid()]), "PAYMENT_EXCEEDS_BALANCE");
  await rejects(scalar("select purchase_pay($1,$2,$3,'paid',100000,'bank','NEFT-123456',false)", [manager, po, uid()]), "PAYMENT_DETAILS_REQUIRED");
  await scalar("select purchase_pay($1,$2,$3,'paid',1000000,'bank','NEFT-123456',true)", [manager, po, uid()]);
  assert.equal(await due(), 575000);
  // Colour two pieces, then return 1 undefined piece to the supplier.
  await scalar("select colour_stock_save($1,$2,$3,null,'')", [owner, p, JSON.stringify([{ colour: "Pink", quantity: 2, image_path: "/assets/product-03.jpg" }])]);
  await rejects(scalar("select purchase_receive($1,$2,$3,'return',$4,'')", [manager, po, uid(), JSON.stringify([{ product_id: p, quantity: 1 }])]), "INVALID_PURCHASE_LINES");
  await scalar("select purchase_receive($1,$2,$3,'return',$4,'Damaged border')", [manager, po, uid(), JSON.stringify([{ product_id: p, quantity: 1 }])]);
  assert.deepEqual(await stock(p), { stock_on_hand: 4, reserved: 0, undefined_quantity: 2, online_available: 2 });
  assert.equal(await due(), 575000 - 315000);
  // Returning more than the undefined pieces would eat coloured stock: refused with a clear code.
  await rejects(scalar("select purchase_receive($1,$2,$3,'return',$4,'Bulk return')", [manager, po, uid(), JSON.stringify([{ product_id: p, quantity: 3 }])]), "COLOUR_STOCK_EXCEEDS_TOTAL");
  // Billing staff have no access to purchases.
  await rejects(scalar("select purchase_status($1,$2,'cancelled')", [cashier, po]), "FORBIDDEN");
});

test("05 POS: scan -> colour pick -> discounts -> split payment -> idempotency -> return", async () => {
  const p = await saree({ price: 1000000, total: 6, colours: [{ colour: "Green", quantity: 2 }, { colour: "Red", quantity: 2 }] });
  const green = await colourId(p, "Green");
  // 2 undefined + 2 green on one bill.
  const quote = await posQuote(cashier, [{ product_id: p, quantity: 4, unit_ids: [], colours: [{ colour_id: green, quantity: 2 }] }]);
  assert.equal(Number(quote.total_paise), 4000000);
  assert.deepEqual(quote.items[0].colours.map((c: any) => `${c.colour || "Undefined"}:${c.quantity}`), ["Green:2", "Undefined:2"]);
  // Counter discount needs a reason and stays within the 10% limit.
  const cart = [{ product_id: p, quantity: 1, unit_ids: [], colours: [{ colour_id: green, quantity: 1 }] }];
  await rejects(posSale(cashier, cart, { discount: 50000 }), "DISCOUNT_REASON_REQUIRED");
  await rejects(posSale(cashier, cart, { discount: 200000, reason: "Regular customer" }), "DISCOUNT_LIMIT");
  // Split cash + UPI: UPI needs a reference and the bank check.
  const split = [{ method: "cash", amount_paise: 450000, reference: "" }, { method: "upi", amount_paise: 450000, reference: "UPI1234567" }];
  await rejects(posSale(cashier, cart, { discount: 100000, reason: "Regular customer", tenders: split, bank: false }), "BANK_CHECK_REQUIRED");
  const key = uid();
  const sale = await posSale(cashier, cart, { discount: 100000, reason: "Regular customer", tenders: split, bank: true, key });
  // Same bill submitted twice (network retry) -> one sale only.
  assert.equal(await posSale(cashier, cart, { discount: 100000, reason: "Regular customer", tenders: split, bank: true, key }), sale);
  await rejects(posSale(cashier, [{ ...cart[0], colours: [] }], { discount: 100000, reason: "Regular customer", tenders: split, bank: true, key }), "IDEMPOTENCY_CONFLICT");
  assert.deepEqual(await colourQty(p), { Green: "1/0", Red: "2/0" });
  assert.equal((await stock(p)).stock_on_hand, 5);
  const bill = await one("select total_paise, discount_paise, tenders, items from pos_sales where id=$1", [sale]);
  assert.equal(Number(bill.total_paise), 900000);
  assert.equal(bill.items[0].colours[0].colour, "Green");
  // Scan the MSU sticker of a specific piece.
  const unit = await one("select id from product_units where product_id=$1 and state='in_stock' order by id limit 1", [p]);
  const unitSale = await posSale(cashier, [{ product_id: p, quantity: 1, unit_ids: [String(unit.id)] }]);
  assert.equal(await scalar("select state from product_units where id=$1", [unit.id]), "sold");
  await rejects(posSale(cashier, [{ product_id: p, quantity: 1, unit_ids: [String(unit.id)] }]), "UNIT_UNAVAILABLE");
  // More of a colour than exists.
  await rejects(posQuote(cashier, [{ product_id: p, quantity: 2, unit_ids: [], colours: [{ colour_id: green, quantity: 2 }] }]), "COLOUR_OUT_OF_STOCK");
  // Returns need inventory permission (not billing staff); a return puts the colour back once.
  await rejects(scalar("select pos_return($1,$2,'Wrong colour','CASH-BACK-1')", [cashier, sale]), "FORBIDDEN");
  await scalar("select pos_return($1,$2,'Wrong colour','CASH-BACK-1')", [manager, sale]);
  await scalar("select pos_return($1,$2,'Wrong colour','CASH-BACK-1')", [manager, sale]);
  assert.deepEqual(await colourQty(p), { Green: "2/0", Red: "2/0" });
  await scalar("select pos_return($1,$2,'Changed mind','CASH-BACK-2')", [manager, unitSale]);
  assert.equal((await stock(p)).stock_on_hand, 6);
  assert.equal(await scalar("select state from product_units where id=$1", [unit.id]), "in_stock", "the same sticker is back in stock");
});

test("06 online order: colours -> UPI proof -> confirm -> packed -> dispatched -> delivered -> return -> refund", async () => {
  const p = await saree({ price: 800000, total: 5, colours: [{ colour: "Green", quantity: 3 }, { colour: "Red", quantity: 1 }] });
  const [green, red] = [await colourId(p, "Green"), await colourId(p, "Red")];
  // Undefined pieces and missing colours are not sellable online.
  await rejects(order(customer, [{ product_id: p, quantity: 1 }]), "COLOUR_REQUIRED");
  await rejects(order(customer, [{ product_id: p, colour_id: red, quantity: 2 }]), "OUT_OF_STOCK");
  const o = await order(customer, [{ product_id: p, colour_id: green, quantity: 2 }, { product_id: p, colour_id: red, quantity: 1 }]);
  assert.equal(Number(await scalar("select total_paise from orders where id=$1", [o])), 2400000);
  assert.deepEqual(await colourQty(p), { Green: "3/2", Red: "1/1" });
  // POS can only sell what is not held: 1 green + 1 undefined.
  await rejects(posQuote(cashier, [{ product_id: p, quantity: 3, unit_ids: [], colours: [] }]), "OUT_OF_STOCK");
  // Customer uploads payment proof; staff confirm with the exact amount only.
  await scalar("select submit_payment_proof($1,$2,'proofs/x.jpg','UTR998877')", [customer, o]);
  await rejects(scalar("select submit_payment_proof($1,$2,'proofs/x.jpg','UTR1')", [customer2, o]), "PROOF_NOT_ALLOWED");
  await rejects(pay(o, manager, 1), "PAYMENT_MISMATCH");
  await rejects(pay(o, cashier), "FORBIDDEN");
  assert.equal(await pay(o), "paid");
  assert.deepEqual(await colourQty(p), { Green: "1/0", Red: "0/0" });
  assert.equal((await stock(p)).stock_on_hand, 2);
  // Fulfilment: packed -> dispatched needs courier + tracking -> delivered.
  await status(o, "packing");
  await rejects(status(o, "shipped"), "INVALID_STATUS_CHANGE");
  await rejects(scalar("select set_tracking($1,$2,$3,'X')", [manager, o, carrier]), "INVALID_TRACKING");
  await scalar("select set_tracking($1,$2,$3,'STY501045')", [manager, o, carrier]);
  await status(o, "shipped");
  await rejects(status(o, "packing"), "INVALID_STATUS_CHANGE");
  await status(o, "delivered");
  const events = (await q("select message from order_events where order_id=$1 order by created_at", [o])).map((e) => e.message).join(" | ");
  assert.match(events, /packed/);
  assert.match(events, /dispatched/);
  // Customer asks to return; staff receive it with a note; colours come back once.
  await rejects(status(o, "returned", customer, "x"), "FORBIDDEN");
  await status(o, "return_requested", customer);
  await rejects(status(o, "returned", manager, ""), "INVALID_STATUS_CHANGE");
  await status(o, "returned", manager, "Received in good condition");
  assert.deepEqual(await colourQty(p), { Green: "3/0", Red: "1/0" });
  assert.equal(await scalar("select payment_status from orders where id=$1", [o]), "refund_pending");
  await scalar("select refund_begin($1,$2,'Return received')", [manager, o]);
  await scalar("select refund_complete($1,null,'NEFT-REFUND-1',$2)", [o, `refund:${o}`]);
  assert.equal(await scalar("select payment_status from orders where id=$1", [o]), "refunded");
  // Customers only see their own orders' notifications.
  assert.ok(Number(await scalar("select count(*) from notifications where customer_id=$1 and order_id=$2", [customer, o])) >= 5);
});

test("07 online order: cancel before & after payment, expiry, late payment, coupon and offers", async () => {
  const p = await saree({ price: 1000000, total: 4, colours: [{ colour: "Gold", quantity: 4 }] });
  const gold = await colourId(p, "Gold");
  // Customer cancels while unpaid.
  const o1 = await order(customer, [{ product_id: p, colour_id: gold, quantity: 2 }]);
  await rejects(status(o1, "cancelled", customer2), "FORBIDDEN");
  await status(o1, "cancelled", customer);
  assert.deepEqual(await colourQty(p), { Gold: "4/0" });
  // Staff cancel after payment, before dispatch -> stock back, refund pending.
  const o2 = await order(customer, [{ product_id: p, colour_id: gold, quantity: 1 }]);
  await pay(o2);
  await status(o2, "cancelled");
  assert.equal(await scalar("select payment_status from orders where id=$1", [o2]), "refund_pending");
  assert.deepEqual(await colourQty(p), { Gold: "4/0" });
  // Reservation expires; a late payment never takes stock again.
  const o3 = await order(customer, [{ product_id: p, colour_id: gold, quantity: 3 }]);
  await db.query("update orders set expires_at=now()-interval '1 minute' where id=$1", [o3]);
  await scalar("select expire_reservations()");
  assert.equal(await scalar("select status from orders where id=$1", [o3]), "expired");
  assert.equal(await pay(o3), "late_paid");
  assert.deepEqual(await colourQty(p), { Gold: "4/0" });
  // Coupon: 10% off, one use per customer.
  await db.query("insert into offers(title,code,kind,value,active,per_customer_limit) values('Flow 10','FLOW10','percent',10,true,1)");
  const o4 = await order(customer, [{ product_id: p, colour_id: gold, quantity: 1 }], "flow10");
  assert.equal(Number(await scalar("select total_paise from orders where id=$1", [o4])), 900000);
  await rejects(order(customer, [{ product_id: p, colour_id: gold, quantity: 1 }], "FLOW10"), "COUPON_NOT_ELIGIBLE");
  await rejects(order(customer, [{ product_id: p, colour_id: gold, quantity: 1 }], "NOPE"), "INVALID_COUPON");
  await status(o4, "cancelled", customer);
  // Automatic festival offer applies the same in POS and online when "apply in POS" is on.
  await db.query("insert into offers(title,code,kind,value,active,apply_in_pos) values('Festival 5',null,'percent',5,true,true)");
  const o5 = await order(customer2, [{ product_id: p, colour_id: gold, quantity: 1 }]);
  const online = Number(await scalar("select total_paise from orders where id=$1", [o5]));
  const pos = Number((await posQuote(cashier, [{ product_id: p, quantity: 1, unit_ids: [], colours: [{ colour_id: gold, quantity: 1 }] }])).total_paise);
  assert.equal(online, 950000);
  assert.equal(pos, online);
  await status(o5, "cancelled", customer2);
  await db.query("update offers set active=false");
});

test("08 POS + online on the same saree never oversell (the violet example)", async () => {
  const p = await saree({ total: 10, colours: [{ colour: "Green", quantity: 3 }, { colour: "Red", quantity: 5 }, { colour: "Violet", quantity: 2 }] });
  const violet = await colourId(p, "Violet");
  const o = await order(customer, [{ product_id: p, colour_id: violet, quantity: 1 }]);
  await posSale(cashier, [{ product_id: p, quantity: 1, unit_ids: [], colours: [{ colour_id: violet, quantity: 1 }] }]);
  // The last violet is held online, so the counter cannot sell it, and the website shows 0 violet free.
  await rejects(posSale(cashier, [{ product_id: p, quantity: 1, unit_ids: [], colours: [{ colour_id: violet, quantity: 1 }] }]), "COLOUR_OUT_OF_STOCK");
  const web = await one("select colours from store_catalogue where id=$1", [p]);
  const v = web.colours.find((c: any) => c.colour === "Violet");
  assert.equal(v.quantity - v.reserved, 0);
  await pay(o);
  assert.deepEqual(await colourQty(p), { Green: "3/0", Red: "5/0", Violet: "0/0" });
  assert.equal((await stock(p)).stock_on_hand, 8);
});

test("09 expenses: staff entry waits for approval; only approved entries count", async () => {
  const cat = await scalar("select id from expense_categories where name='Transport'");
  const data = (amt: number) => JSON.stringify({ category_id: cat, expense_on: today(), description: "Courier to Coimbatore", amount_paise: amt, method: "cash", reference: "", payee: "Professional Couriers" });
  const report = async () => Number((await scalar("select erp_report($1,$2,$2)", [owner, today()])).expenses_paise);
  const base = await report();
  const pending = await scalar("select expense_post($1,$2,$3)", [manager, uid(), data(25000)]);
  assert.equal(await report(), base);
  await rejects(scalar("select expense_review($1,$2,'approve','')", [manager, pending]), "FORBIDDEN");
  await scalar("select expense_review($1,$2,'approve','OK')", [owner, pending]);
  assert.equal(await report(), base + 25000);
  await scalar("select expense_post($1,$2,$3)", [owner, uid(), data(10000)]);
  assert.equal(await report(), base + 35000, "owner's own entries post immediately");
});

test("10 attendance & payroll: month locks after approval; paid salary becomes an expense", async () => {
  const policy = uid(), emp = uid();
  await db.query("insert into salary_policies(id,name,work_weekdays,paid_leave_units,leave_tiers) values($1,'Flow',array[1,2,3,4,5],1,'[{\"from_unit\":1,\"to_unit\":31,\"lop_bps\":10000}]')", [policy]);
  await db.query("insert into employees(id,code,name,employment,pay_basis,rate_paise,policy_id,joined_on) values($1::uuid,'EMP-FLOW','Weaver','full_time','monthly',2300000,$2,'2024-01-01')", [emp, policy]);
  await db.query("insert into attendance(employee_id,work_on,status,marked_by) select $1,d::date,case when d::date in ('2025-01-01','2025-01-02') then 'leave' else 'full_day' end,$2 from generate_series('2025-01-01'::date,'2025-01-31'::date,interval '1 day') d where extract(dow from d) between 1 and 5", [emp, owner]);
  const run = await scalar("select payroll_from_attendance($1,$2,'2025-01-01',0,'[]','[]')", [owner, emp]);
  assert.equal(Number(await scalar("select net_paise from payroll_runs where id=$1", [run])), 2200000, "1 paid leave, 1 loss-of-pay day");
  await rejects(scalar("select payroll_from_attendance($1,$2,'2025-01-01',0,'[]','[]')", [manager, emp]), "FORBIDDEN");
  await scalar("select payroll_finalize($1,$2,'approve','','bank',false)", [owner, run]);
  await rejects(scalar("select attendance_save($1,$2,'2025-01-03',$3)", [owner, emp, JSON.stringify({ status: "leave", leave_units: 1, permission_minutes: 0, worked_minutes: 0, overtime_minutes: 0, note: "" })]), "PAYROLL_LOCKED");
  await scalar("select payroll_finalize($1,$2,'paid','SALARY-JAN-01','bank',true)", [owner, run]);
  assert.equal(Number(await scalar("select amount_paise from expenses where payroll_id=$1", [run])), 2200000);
});

test("11 reports & labels: day totals match the bills; printed labels are marked", async () => {
  const r = await scalar("select erp_report($1,$2,$2)", [owner, today()]);
  const bills = await one("select count(*)::int n, coalesce(sum(total_paise),0)::bigint gross from pos_sales where (created_at at time zone 'Asia/Kolkata')::date=$1", [today()]);
  assert.equal(Number(r.pos_bills), bills.n);
  assert.equal(Number(r.pos_gross_paise), Number(bills.gross));
  assert.equal(Number(r.stock_units), Number(await scalar("select sum(stock_on_hand) from products")));
  await rejects(scalar("select erp_report($1,$2,$2)", [cashier, today()]), "FORBIDDEN");
  const ids = (await q("select id from product_units where state='in_stock' order by id limit 3")).map((x) => Number(x.id));
  await scalar("select labels_printed($1,$2)", [manager, ids]);
  assert.equal(Number(await scalar("select count(*) from product_units where id=any($1) and printed_at is not null", [ids])), 3);
});

test("12 final saree list & categories: 211 sarees from 6 suppliers, all classified", async () => {
  assert.equal(Number(await scalar("select count(*) from products where sku ~ '^MS-(MSSH|SSDM|SSMG|SSML|SSRV|SSTL)-'")), 211);
  assert.equal(Number(await scalar("select count(*) from product_categories where parent_id is null")), 6);
  assert.equal(Number(await scalar("select count(*) from product_categories")), 37);
  assert.equal(Number(await scalar("select count(*) from purchases where supplier_invoice like 'FINAL-LIST-%' and status='received'")), 6);
  assert.equal(Number(await scalar("select count(*) from purchases where supplier_invoice in ('203','OPENING-CB-P1','OPENING-WK','SDHS-685/26-27')")), 0);
});

test("13 purchase colours: received pieces go into the line's colour; returns come out of it", async () => {
  const supplier = String(await scalar("select id from suppliers where active order by name limit 1"));
  const p = await saree({ name: "Flow Colour Purchase Soft Silk Saree", sub: await sub("handloom-sarees", "Soft Silk Sarees") });
  const q2 = await saree({ name: "Flow Undefined Purchase Cotton Saree", sub: await sub("casual-everyday-wear-sarees", "Cotton Sarees") });
  const po = uid();
  await scalar("select purchase_save($1,$2,$3,$4)", [manager, po, JSON.stringify({ supplier_id: supplier, supplier_invoice: "COL-1", note: "", expected_on: null }),
    JSON.stringify([{ product_id: p, colour: "Green", quantity: 4, unit_cost_paise: 100000, tax_bps: 0 }, { product_id: q2, colour: "Undefined", quantity: 2, unit_cost_paise: 50000, tax_bps: 0 }])]);
  assert.deepEqual((await q("select colour from purchase_items where purchase_id=$1 order by colour", [po])).map((r) => r.colour), ["", "Green"]);
  await scalar("select purchase_status($1,$2,'ordered')", [manager, po]);
  await scalar("select purchase_receive($1,$2,$3,'receive',$4,'')", [manager, po, uid(), JSON.stringify([{ product_id: p, quantity: 3 }, { product_id: q2, quantity: 2 }])]);
  assert.deepEqual(await colourQty(p), { Green: "3/0" });
  assert.equal((await stock(p)).undefined_quantity, 0);
  assert.equal((await stock(q2)).undefined_quantity, 2, "no colour on the line = undefined pieces");
  await scalar("select purchase_receive($1,$2,$3,'receive',$4,'')", [manager, po, uid(), JSON.stringify([{ product_id: p, quantity: 1 }])]);
  assert.deepEqual(await colourQty(p), { Green: "4/0" });
  // The green pieces sell at the POS straight away (no setup needed) and stay in sync.
  await posSale(cashier, [{ product_id: p, quantity: 1, unit_ids: [], colours: [{ colour_id: await colourId(p, "Green"), quantity: 1 }] }]);
  await scalar("select purchase_receive($1,$2,$3,'return',$4,'Weaving fault')", [manager, po, uid(), JSON.stringify([{ product_id: p, quantity: 1 }])]);
  assert.deepEqual(await colourQty(p), { Green: "2/0" });
  assert.equal((await stock(p)).stock_on_hand, 2);
});

test("POS bill cancel: super admin only, stock returns, original invoice preserved and audited", async () => {
  const p = await saree({ total: 3 });
  const sale = await posSale(cashier, [{ product_id: p, quantity: 1 }]);
  const origInv = String(await scalar("select invoice_no from pos_sales where id=$1", [sale]));
  assert.equal(Number((await stock(p)).stock_on_hand), 2);
  await rejects(scalar("select pos_delete($1,$2)", [manager, sale]), "FORBIDDEN");
  await rejects(scalar("select pos_delete($1,$2)", [cashier, sale]), "FORBIDDEN");
  await scalar("select pos_delete($1,$2,$3)", [owner, sale, "Wrong item billed"]);
  assert.equal(Number((await stock(p)).stock_on_hand), 3);
  const row = await one("select status, invoice_no, cancel_reason, cancelled_at, cancelled_by from pos_sales where id=$1", [sale]);
  assert.equal(row.status, "cancelled");
  assert.ok(String(row.invoice_no).startsWith(`VOID-${origInv}-`));
  assert.equal(row.cancel_reason, "Wrong item billed");
  assert.ok(row.cancelled_at);
  assert.equal(row.cancelled_by, owner);
  assert.equal(Number(await scalar("select count(*) from audit_log where action='pos.cancelled' and entity_id=$1", [sale])), 1);
  await invariants("after bill cancel");
});

test("POS bill cancel: historical bills whose sarees were deleted from products still cancel cleanly", async () => {
  const legacyProduct = await saree({ total: 2 });
  const legacySale = await posSale(cashier, [{ product_id: legacyProduct, quantity: 1 }]);
  const origInv = String(await scalar("select invoice_no from pos_sales where id=$1", [legacySale]));
  await db.query("update product_units set sale_id = null where sale_id = $1", [legacySale]);
  await db.query("delete from inventory_movements where product_id = $1", [legacyProduct]);
  await db.query("delete from product_units where product_id = $1", [legacyProduct]);
  await db.query("delete from products where id = $1", [legacyProduct]);

  await scalar("select pos_delete($1,$2)", [owner, legacySale]);
  const row = await one("select status, invoice_no from pos_sales where id=$1", [legacySale]);
  assert.equal(row.status, "cancelled");
  assert.ok(String(row.invoice_no).startsWith(`VOID-${origInv}-`));
  assert.equal(Number(await scalar("select count(*) from audit_log where action='pos.cancelled' and entity_id=$1", [legacySale])), 1);
  await invariants("after orphan bill cancel");
});

test("POS invoice numbers remain unique and strictly sequential even after cancellations and concurrent checkouts", async () => {
  const p = await saree({ total: 10 });
  const beforeMax = Number(await scalar("select coalesce(max(number), 0) from pos_sales"));
  const s1 = await posSale(cashier, [{ product_id: p, quantity: 1 }]);
  const s2 = await posSale(cashier, [{ product_id: p, quantity: 1 }]);
  const s3 = await posSale(cashier, [{ product_id: p, quantity: 1 }]);
  const s4 = await posSale(cashier, [{ product_id: p, quantity: 1 }]);
  const n1 = Number(await scalar("select number from pos_sales where id=$1", [s1]));
  const n2 = Number(await scalar("select number from pos_sales where id=$1", [s2]));
  const n3 = Number(await scalar("select number from pos_sales where id=$1", [s3]));
  const n4 = Number(await scalar("select number from pos_sales where id=$1", [s4]));
  const inv2 = String(await scalar("select invoice_no from pos_sales where id=$1", [s2]));
  assert.deepEqual([n1, n2, n3, n4], [beforeMax + 1, beforeMax + 2, beforeMax + 3, beforeMax + 4]);

  // Cancel s2: active bills renumber gaplessly, and next invoice continues in order
  await scalar("select pos_delete($1,$2,$3)", [owner, s2, "Test cancellation"]);
  assert.equal(await scalar("select status from pos_sales where id=$1", [s2]), "cancelled");
  assert.equal(Number(await scalar("select number from pos_sales where id=$1", [s3])), beforeMax + 2);
  assert.equal(Number(await scalar("select number from pos_sales where id=$1", [s4])), beforeMax + 3);

  const s5 = await posSale(cashier, [{ product_id: p, quantity: 1 }]);
  const n5 = Number(await scalar("select number from pos_sales where id=$1", [s5]));
  assert.equal(n5, beforeMax + 4, "Next invoice should fill the gapless sequence");

  // Concurrent checkouts produce distinct sequential numbers with zero duplicates
  const [c1, c2] = await Promise.all([
    posSale(cashier, [{ product_id: p, quantity: 1 }]),
    posSale(cashier, [{ product_id: p, quantity: 1 }]),
  ]);
  const cn1 = Number(await scalar("select number from pos_sales where id=$1", [c1]));
  const cn2 = Number(await scalar("select number from pos_sales where id=$1", [c2]));
  assert.notEqual(cn1, cn2);
  assert.deepEqual([cn1, cn2].sort((a, b) => a - b), [beforeMax + 5, beforeMax + 6]);

  // Cancelling a bill that already has a refund preserves refund links and avoids double-restocking
  const saleWithRefund = await posSale(cashier, [{ product_id: p, quantity: 1 }]);
  const stockBeforeRefund = Number((await stock(p)).stock_on_hand);
  await scalar(
    "select process_pos_refund($1,$2,$3,'full','Other','','cash','',true,'good',$4)",
    [cashier, uid(), saleWithRefund, JSON.stringify([{ product_id: p, refund_qty: 1 }])],
  );
  assert.equal(Number((await stock(p)).stock_on_hand), stockBeforeRefund + 1);
  await scalar("select pos_delete($1,$2,$3)", [owner, saleWithRefund, "Voided after refund"]);
  assert.equal(Number((await stock(p)).stock_on_hand), stockBeforeRefund + 1, "Already refunded unit must not be restocked twice");
  assert.equal(Number(await scalar("select count(*) from pos_refunds where sale_id=$1", [saleWithRefund])), 1);

  await invariants("after sequential invoice & cancellation checks");
});

test("POS checkout accepts a custom edited invoice number, rejects duplicates, and advances sequence", async () => {
  const p = await saree({ total: 5, price: 100000 });
  const quote = await scalar("select pos_quote($1,$2,$3)", [
    cashier,
    JSON.stringify([{ product_id: p, quantity: 1 }]),
    0,
  ]) as { total_paise: number };
  const total = Number(quote.total_paise);
  const tenders = JSON.stringify([{ method: "cash", amount_paise: total, reference: "" }]);

  const customSale = await scalar(
    "select pos_checkout($1,$2,$3,$4,$5,$6,$7,$8)",
    [
      cashier,
      uid(),
      JSON.stringify([{ product_id: p, quantity: 1 }]),
      JSON.stringify({ name: "Custom Inv", phone: "", discount_reason: "", invoice_no: "MS-POS-000099" }),
      0,
      tenders,
      total,
      false,
    ],
  );
  assert.equal(
    await scalar("select invoice_no from pos_sales where id=$1", [customSale]),
    "MS-POS-000099",
  );
  assert.equal(
    Number(await scalar("select number from pos_sales where id=$1", [customSale])),
    99,
  );

  await rejects(
    scalar("select pos_checkout($1,$2,$3,$4,$5,$6,$7,$8)", [
      cashier,
      uid(),
      JSON.stringify([{ product_id: p, quantity: 1 }]),
      JSON.stringify({ name: "", phone: "", discount_reason: "", invoice_no: "MS-POS-000099" }),
      0,
      tenders,
      total,
      false,
    ]),
    "INVOICE_NO_EXISTS",
  );

  await rejects(
    scalar("select pos_checkout($1,$2,$3,$4,$5,$6,$7,$8)", [
      cashier,
      uid(),
      JSON.stringify([{ product_id: p, quantity: 1 }]),
      JSON.stringify({ name: "", phone: "", discount_reason: "", invoice_no: "VOID-MS-POS-000099" }),
      0,
      tenders,
      total,
      false,
    ]),
    "INVALID_INVOICE_NO",
  );

  const nextAutoSale = await posSale(cashier, [{ product_id: p, quantity: 1 }]);
  assert.equal(
    await scalar("select invoice_no from pos_sales where id=$1", [nextAutoSale]),
    "MS-POS-000100",
  );
});

test("product-level GST: 5%, reduced rate, disabled, mixed cart, qty changes, discounts, and invoice snapshot immutability", async () => {
  // 1. Default product (without explicit gst_enabled) auto-applies 5% GST; admin can explicitly disable GST on a saree
  const pDefaultId = uid();
  const pDefaultSku = `FT-${pDefaultId.slice(0, 8).toUpperCase()}`;
  await scalar("select admin_save($1,'products',$2,$3)", [owner, pDefaultId, JSON.stringify({
    sku: pDefaultSku, barcode: pDefaultSku, slug: pDefaultSku.toLowerCase(), name: "GST Default Saree", category: "x", colour: "",
    image_path: "", price_paise: 100000, discount_percent: 0, published: true, archived: false, featured: false,
    subcategory_id: await sub("heritage-traditional-sarees", "Kanchipuram Silk Sarees"),
  })]);
  const catDefault = await one("select gst_enabled, gst_bps from store_catalogue where id=$1", [pDefaultId]);
  assert.equal(catDefault.gst_enabled, true);
  assert.equal(Number(catDefault.gst_bps), 500);

  const pDisabled = await saree({ name: "GST Disabled Saree", price: 100000, total: 5, gst_enabled: false });
  const catDisabled = await one("select gst_enabled, gst_bps from store_catalogue where id=$1", [pDisabled]);
  assert.equal(catDisabled.gst_enabled, false);
  assert.equal(Number(catDisabled.gst_bps), 500);

  // 2. Saree with 5% GST enabled via admin_save (plus custom 12% check)
  const p5 = await saree({ name: "GST 5% Silk", price: 500000, total: 5 });
  await scalar("select admin_save($1,'products',$2,$3)", [
    owner,
    p5,
    JSON.stringify({ gst_enabled: true, gst_bps: 1200 }),
  ]);
  const saved12 = await one("select gst_enabled, gst_bps from products where id=$1", [p5]);
  assert.equal(saved12.gst_enabled, true);
  assert.equal(Number(saved12.gst_bps), 1200);
  await scalar("select admin_save($1,'products',$2,$3)", [
    owner,
    p5,
    JSON.stringify({ gst_enabled: true, gst_bps: 500 }),
  ]);

  // 3. Saree with reduced 2.5% GST enabled (Rs 2,000 -> GST Rs 50, Total Rs 2,050)
  const p25 = await saree({ name: "GST 2.5% Cotton", price: 200000, total: 5 });
  await db.query("update products set gst_enabled=true, gst_bps=250 where id=$1", [p25]);

  // Single 5% item quote
  const q5 = await scalar("select pos_quote($1,$2,0)", [
    cashier,
    JSON.stringify([{ product_id: p5, quantity: 1 }]),
  ]) as { subtotal_paise: number; tax_paise: number; total_paise: number; items: Array<Record<string, unknown>> };
  assert.equal(Number(q5.subtotal_paise), 500000);
  assert.equal(Number(q5.tax_paise), 25000);
  assert.equal(Number(q5.total_paise), 525000);
  assert.equal(Number(q5.items[0].gst_paise), 25000);

  // Quantity change (qty 2 of 5% item -> GST Rs 500, Total Rs 10,500)
  const q5Qty2 = await scalar("select pos_quote($1,$2,0)", [
    cashier,
    JSON.stringify([{ product_id: p5, quantity: 2 }]),
  ]) as { subtotal_paise: number; tax_paise: number; total_paise: number };
  assert.equal(Number(q5Qty2.subtotal_paise), 1000000);
  assert.equal(Number(q5Qty2.tax_paise), 50000);
  assert.equal(Number(q5Qty2.total_paise), 1050000);

  // Disabled GST item -> Rs 0 GST even if global pos_settings.tax_bps were non-zero
  const qDisabled = await scalar("select pos_quote($1,$2,0)", [
    cashier,
    JSON.stringify([{ product_id: pDisabled, quantity: 1 }]),
  ]) as { tax_paise: number; total_paise: number };
  assert.equal(Number(qDisabled.tax_paise), 0);
  assert.equal(Number(qDisabled.total_paise), 100000);

  // Mixed cart (5% Rs 5,000 + 2.5% Rs 2,000 + Disabled Rs 1,000) = Subtotal Rs 8,000, GST Rs 300, Total Rs 8,300
  const qMixed = await scalar("select pos_quote($1,$2,0)", [
    cashier,
    JSON.stringify([
      { product_id: p5, quantity: 1 },
      { product_id: p25, quantity: 1 },
      { product_id: pDisabled, quantity: 1 },
    ]),
  ]) as { subtotal_paise: number; tax_paise: number; total_paise: number };
  assert.equal(Number(qMixed.subtotal_paise), 800000);
  assert.equal(Number(qMixed.tax_paise), 30000);
  assert.equal(Number(qMixed.total_paise), 830000);

  // Mixed cart with 10% counter discount (Rs 800 off Rs 8,000 -> Rs 500 off p5, Rs 200 off p25, Rs 100 off pDisabled)
  // Taxable: p5=4500*5%=225, p25=1800*2.5%=45, pDisabled=0 -> Total GST = Rs 270 (27000 paise), Total = 7200 + 270 = Rs 7,470
  const qMixedDisc = await scalar("select pos_quote($1,$2,80000)", [
    cashier,
    JSON.stringify([
      { product_id: p5, quantity: 1 },
      { product_id: p25, quantity: 1 },
      { product_id: pDisabled, quantity: 1 },
    ]),
  ]) as { subtotal_paise: number; discount_paise: number; tax_paise: number; total_paise: number };
  assert.equal(Number(qMixedDisc.discount_paise), 80000);
  assert.equal(Number(qMixedDisc.tax_paise), 27000);
  assert.equal(Number(qMixedDisc.total_paise), 747000);

  // Complete checkout for mixed cart with discount and verify snapshot immutability
  const saleId = await scalar(
    "select pos_checkout($1,$2,$3,$4,$5,$6,$7,$8)",
    [
      cashier,
      uid(),
      JSON.stringify([
        { product_id: p5, quantity: 1 },
        { product_id: p25, quantity: 1 },
        { product_id: pDisabled, quantity: 1 },
      ]),
      JSON.stringify({ name: "GST Customer", phone: "", discount_reason: "Festival counter off" }),
      80000,
      JSON.stringify([{ method: "cash", amount_paise: 747000, reference: "" }]),
      747000,
      false,
    ],
  );
  const saleRow = await one("select tax_paise, total_paise, items from pos_sales where id=$1", [saleId]);
  assert.equal(Number(saleRow.tax_paise), 27000);
  assert.equal(Number(saleRow.total_paise), 747000);

  // Edit product GST rates after sale: old invoice must remain unchanged
  await db.query("update products set gst_enabled=false, gst_bps=0 where id=$1", [p5]);
  await db.query("update products set gst_enabled=true, gst_bps=500 where id=$1", [pDisabled]);
  const saleAfterEdit = await one("select tax_paise, total_paise, items from pos_sales where id=$1", [saleId]);
  assert.equal(Number(saleAfterEdit.tax_paise), 27000);
  assert.equal(Number(saleAfterEdit.total_paise), 747000);
  const p5ItemAfter = (saleAfterEdit.items as Array<Record<string, unknown>>).find((it) => it.product_id === p5);
  assert.equal(p5ItemAfter?.gst_bps, 500);
  assert.equal(p5ItemAfter?.gst_paise, 22500);
});

test("POS billing rounds saree prices, GST, and totals to nearest whole rupee (.1/.4 down, .5/.9 up)", async () => {
  const cases = [
    { rawPaise: 120010, expectedPaise: 120000, label: "1200.1 -> 1200" },
    { rawPaise: 120040, expectedPaise: 120000, label: "1200.4 -> 1200" },
    { rawPaise: 120050, expectedPaise: 120100, label: "1200.5 -> 1201" },
    { rawPaise: 120090, expectedPaise: 120100, label: "1200.9 -> 1201" },
  ];

  for (const c of cases) {
    const prod = await saree({ name: `Round ${c.label}`, price: c.rawPaise, total: 3, gst_enabled: true });
    const q = await scalar("select pos_quote($1,$2,0)", [
      cashier,
      JSON.stringify([{ product_id: prod, quantity: 1 }]),
    ]) as { subtotal_paise: number; tax_paise: number; total_paise: number; items: Array<Record<string, unknown>> };

    assert.equal(Number(q.items[0].unit_paise), c.expectedPaise, `${c.label} unit`);
    assert.equal(Number(q.subtotal_paise), c.expectedPaise, `${c.label} subtotal`);
    assert.equal(Number(q.tax_paise) % 100, 0, `${c.label} GST must be whole rupees`);
    assert.equal(Number(q.total_paise), Number(q.subtotal_paise) + Number(q.tax_paise), `${c.label} total reconciles`);

    const saleId = await scalar("select pos_checkout($1,$2,$3,$4,$5,$6,$7,$8)", [
      cashier,
      uid(),
      JSON.stringify([{ product_id: prod, quantity: 1 }]),
      JSON.stringify({ name: "Round Test", phone: "", discount_reason: "" }),
      0,
      JSON.stringify([{ method: "cash", amount_paise: Number(q.total_paise), reference: "" }]),
      Number(q.total_paise),
      false,
    ]);
    const saved = await one("select subtotal_paise, tax_paise, total_paise from pos_sales where id=$1", [saleId]);
    assert.equal(Number(saved.subtotal_paise), c.expectedPaise);
    assert.equal(Number(saved.total_paise), Number(q.total_paise));
    // Original DB product price remains preserved
    assert.equal(Number(await scalar("select price_paise from products where id=$1", [prod])), c.rawPaise);
  }
});

test("refund management: full, partial, quantity-wise, damaged stock, store credit, pending UPI, and idempotency", async () => {
  const p1 = await saree({ name: "Refund Silk One", price: 500000, total: 4 });
  const p2 = await saree({ name: "Refund Cotton Two", price: 200000, total: 3 });

  // 1. Complete a multi-item bill (2 x p1 + 1 x p2 = 12,000 Rs)
  const sale = await posSale(cashier, [
    { product_id: p1, quantity: 2 },
    { product_id: p2, quantity: 1 },
  ]);
  assert.equal(Number((await stock(p1)).stock_on_hand), 2);
  assert.equal(Number((await stock(p2)).stock_on_hand), 2);

  // Customer cannot execute refund
  await rejects(
    scalar("select process_pos_refund($1,$2,$3,'full','Other','','cash','',true,'good',$4)", [
      customer, uid(), sale, JSON.stringify([{ product_id: p1, refund_qty: 1 }]),
    ]),
    "FORBIDDEN",
  );

  // 2. Partial quantity-wise refund (1 of p1, Good Condition -> +1 sellable stock)
  const req1 = uid();
  const rf1 = await scalar(
    "select process_pos_refund($1,$2,$3,'quantity','Customer Changed Mind','Size exchange','cash','',true,'good',$4)",
    [cashier, req1, sale, JSON.stringify([{ product_id: p1, refund_qty: 1 }])],
  );
  assert.equal(Number((await stock(p1)).stock_on_hand), 3);

  // Idempotent retry with same req1 returns same refund_id and does NOT restore stock twice
  const rf1Replay = await scalar(
    "select process_pos_refund($1,$2,$3,'quantity','Customer Changed Mind','Size exchange','cash','',true,'good',$4)",
    [cashier, req1, sale, JSON.stringify([{ product_id: p1, refund_qty: 1 }])],
  );
  assert.equal(rf1Replay, rf1);
  assert.equal(Number((await stock(p1)).stock_on_hand), 3);

  // Exceeding remaining quantity fails
  await rejects(
    scalar("select process_pos_refund($1,$2,$3,'quantity','Other','','cash','',true,'good',$4)", [
      cashier, uid(), sale, JSON.stringify([{ product_id: p1, refund_qty: 2 }]),
    ]),
    "REFUND_QTY_EXCEEDS_PURCHASED",
  );

  // 3. Damaged-item refund (remaining 1 of p1 -> damaged_stock_on_hand +1, sellable stock unchanged)
  await scalar(
    "select process_pos_refund($1,$2,$3,'product','Product Damaged','Zari tear','store_credit','',true,'damaged',$4)",
    [owner, uid(), sale, JSON.stringify([{ product_id: p1, refund_qty: 1 }])],
  );
  assert.equal(Number((await stock(p1)).stock_on_hand), 3);
  assert.equal(Number(await scalar("select damaged_stock_on_hand from products where id=$1", [p1])), 1);
  assert.equal(Number(await scalar("select count(*) from store_credits")), 1);

  // 4. Pending external UPI refund without verified provider transaction (not_returned -> stock unchanged)
  const rf3 = await scalar(
    "select process_pos_refund($1,$2,$3,'partial','Wrong Product','Awaiting UPI payout','upi','',false,'not_returned',$4)",
    [owner, uid(), sale, JSON.stringify([{ product_id: p2, refund_qty: 1 }])],
  );
  assert.equal(await scalar("select status from pos_refunds where id=$1", [rf3]), "pending");
  assert.equal(Number((await stock(p2)).stock_on_hand), 2);

  // Original pos_sales record remains intact while pos_refunds tracks all 3 refunds totaling bill amount
  const saleTotal = Number(await scalar("select total_paise from pos_sales where id=$1", [sale]));
  const totalRefunded = Number(await scalar("select sum(total_refund_paise) from pos_refunds where sale_id=$1", [sale]));
  assert.equal(totalRefunded, saleTotal);
});

test("online order delete: super admin only, held stock is released, taken stock returns unless dispatched", async () => {
  const p = await saree({ total: 4, colours: [{ colour: "Red", quantity: 4 }] });
  const line = [{ product_id: p, colour_id: await colourId(p, "Red"), quantity: 1 }];
  const gone = async (o: string) => Number(await scalar("select count(*) from orders where id=$1", [o]));

  const held = await order(customer, line);
  assert.equal(Number((await stock(p)).reserved), 1);
  await rejects(scalar("select order_delete($1,$2)", [manager, held]), "FORBIDDEN");
  await scalar("select order_delete($1,$2)", [owner, held]);
  assert.equal(Number((await stock(p)).reserved), 0);
  assert.equal(await gone(held), 0);
  await invariants("after deleting a held order");

  const paid = await order(customer, line);
  await pay(paid);
  assert.equal(Number((await stock(p)).stock_on_hand), 3);
  await scalar("select order_delete($1,$2)", [owner, paid]);
  assert.equal(Number((await stock(p)).stock_on_hand), 4);
  assert.equal(await gone(paid), 0);
  await invariants("after deleting a paid order");

  const sent = await order(customer2, line);
  await pay(sent);
  await status(sent, "packing");
  await scalar("update orders set tracking_provider_id=$2, tracking_id='AB123' where id=$1", [sent, carrier]);
  await status(sent, "shipped");
  await scalar("select order_delete($1,$2)", [owner, sent]);
  assert.equal(Number((await stock(p)).stock_on_hand), 3);
  assert.equal(await gone(sent), 0);
  assert.equal(Number(await scalar("select count(*) from audit_log where action='order.deleted' and entity_id=$1", [sent])), 1);
  await invariants("after deleting a dispatched order");
});

test("delivery charges per state, PIN and quantity are quoted and charged on the order", async () => {
  const p = await saree({ total: 20, colours: [{ colour: "Red", quantity: 20 }], price: 100000 });
  const cid = await colourId(p, "Red");
  const cart = (n: number) => [{ product_id: p, colour_id: cid, quantity: n }];
  const quote = (state: string, pin: string, n: number) => scalar("select checkout_quote($1,$2,$3,$4,null)", [customer, JSON.stringify(cart(n)), state, pin]);
  const base = await quote("Tamil Nadu", "629003", 1);
  const rule = (state: string, pin: string, min: number, max: number | null, baseP: number, per: number, free = 0) =>
    db.query("insert into delivery_rates(state,pin_prefix,min_qty,max_qty,base_paise,per_saree_paise,free_above_paise) values($1,$2,$3,$4,$5,$6,$7)", [state, pin, min, max, baseP, per, free]);
  await rule("", "", 1, null, 0, 15000);
  await rule("Tamil Nadu", "", 1, null, 2000, 6000);
  await rule("Tamil Nadu", "629", 1, null, 0, 3000);
  await rule("Tamil Nadu", "", 5, null, 0, 4000, 700000);

  assert.equal(Number((await quote("tamil nadu", "600001", 2)).shipping_paise), 2000 + 12000);
  assert.equal(Number((await quote("Tamil Nadu", "629003", 2)).shipping_paise), 6000, "PIN rule beats the state rule");
  assert.equal(Number((await quote("Kerala", "695001", 3)).shipping_paise), 45000, "all other states");
  assert.equal(Number((await quote("Tamil Nadu", "600001", 5)).shipping_paise), 20000, "quantity slab");
  assert.equal(Number((await quote("Tamil Nadu", "600001", 8)).shipping_paise), 0, "free above");
  assert.ok(base);

  const q = await quote("Tamil Nadu", "629003", 2);
  const id = await order(customer, cart(2));
  const o = await one("select shipping_paise,total_paise from orders where id=$1", [id]);
  assert.equal(Number(o.shipping_paise), Number(q.shipping_paise));
  assert.equal(Number(o.total_paise), Number(q.total_paise), "the amount to pay includes delivery");
  await db.query("delete from delivery_rates");
  await scalar("select change_order_status($1,$2,'cancelled','')", [manager, id]);
  await invariants("after delivery quote order");
});

test("exchange / return: higher/lower value, saleable vs damaged stock, store credit, idempotency, and duplicate guard", async () => {
  const oldSaree = await saree({ name: "Old Exchange Silk", price: 120000, total: 2, gst_enabled: false });
  const newHigher = await saree({ name: "New Higher Silk", price: 150000, total: 2, gst_enabled: false });
  const newLower = await saree({ name: "New Lower Cotton", price: 90000, total: 2, gst_enabled: false });
  const outStock = await saree({ name: "Zero Stock Silk", price: 120000, total: 0, gst_enabled: false });

  // Original bill for 1 x oldSaree (Rs 1,200)
  const saleId = await posSale(cashier, [{ product_id: oldSaree, quantity: 1 }]);
  assert.equal(Number((await stock(oldSaree)).stock_on_hand), 1);

  // Out-of-stock replacement is rejected
  await rejects(
    scalar("select process_pos_exchange($1,$2,$3,$4,$5,'even','none','','')", [
      cashier,
      uid(),
      saleId,
      JSON.stringify([{ product_id: oldSaree, quantity: 1, condition: "saleable" }]),
      JSON.stringify([{ product_id: outStock, quantity: 1 }]),
    ]),
    "OUT_OF_STOCK",
  );

  // 1. Exchange Rs 1,200 -> Rs 1,500 (customer pays Rs 300 via UPI), saleable return restores oldSaree to 2, deducts newHigher to 1
  const exKey1 = uid();
  const ex1 = await scalar("select process_pos_exchange($1,$2,$3,$4,$5,'collect','upi','','')", [
    cashier,
    exKey1,
    saleId,
    JSON.stringify([{ product_id: oldSaree, quantity: 1, condition: "saleable" }]),
    JSON.stringify([{ product_id: newHigher, quantity: 1 }]),
  ]);
  const ex1Row = await one("select difference_paise, payment_status, settlement_type from pos_exchanges where id=$1", [ex1]);
  assert.equal(Number(ex1Row.difference_paise), 30000);
  assert.equal(ex1Row.payment_status, "collected");
  assert.equal(Number((await stock(oldSaree)).stock_on_hand), 2);
  assert.equal(Number((await stock(newHigher)).stock_on_hand), 1);

  // Idempotent repeat returns same exchange without double stock movement
  assert.equal(
    await scalar("select process_pos_exchange($1,$2,$3,$4,$5,'collect','upi','','')", [
      cashier,
      exKey1,
      saleId,
      JSON.stringify([{ product_id: oldSaree, quantity: 1, condition: "saleable" }]),
      JSON.stringify([{ product_id: newHigher, quantity: 1 }]),
    ]),
    ex1,
  );
  assert.equal(Number((await stock(oldSaree)).stock_on_hand), 2);

  // Duplicate exchange on already-exchanged unit is rejected
  await rejects(
    scalar("select process_pos_exchange($1,$2,$3,$4,$5,'collect','upi','','')", [
      cashier,
      uid(),
      saleId,
      JSON.stringify([{ product_id: oldSaree, quantity: 1, condition: "saleable" }]),
      JSON.stringify([{ product_id: newHigher, quantity: 1 }]),
    ]),
    "EXCHANGE_QTY_EXCEEDS_PURCHASED",
  );

  // 2. Second bill: damaged return -> lower replacement (Rs 1,200 -> Rs 900) issues Rs 300 store credit & does NOT increase oldSaree stock
  const sale2 = await posSale(cashier, [{ product_id: oldSaree, quantity: 1 }]);
  assert.equal(Number((await stock(oldSaree)).stock_on_hand), 1);
  const ex2 = await scalar("select process_pos_exchange($1,$2,$3,$4,$5,'store_credit','store_credit','','Damaged pallu')", [
    cashier,
    uid(),
    sale2,
    JSON.stringify([{ product_id: oldSaree, quantity: 1, condition: "damaged" }]),
    JSON.stringify([{ product_id: newLower, quantity: 1 }]),
  ]);
  const ex2Row = await one("select difference_paise, payment_status from pos_exchanges where id=$1", [ex2]);
  assert.equal(Number(ex2Row.difference_paise), -30000);
  assert.equal(ex2Row.payment_status, "store_credit_issued");
  assert.equal(Number((await stock(oldSaree)).stock_on_hand), 1, "Damaged return must not increase saleable stock");
  assert.equal(Number((await stock(newLower)).stock_on_hand), 1);
  assert.equal(Number(await scalar("select amount_paise from store_credits where exchange_id=$1", [ex2])), 30000);

  await invariants("after exchange / return checks");
});
