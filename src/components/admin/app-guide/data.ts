// Content of the "App Workflows" guide. Everything here describes behaviour that exists in this codebase
// (routes, components, database functions). Items marked `unverified` could not be confirmed end-to-end.

export type RoleId = "superadmin" | "manager" | "billing" | "customer";
export type Feature = {
  name: string;
  icon?: string;
  what: string;
  how?: string[];
  options?: string[];
  rules?: string[];
  outcome?: string;
  unverified?: string;
};
export type Screen = { id: string; name: string; href?: string; summary: string; features: Feature[]; demo?: DemoId; mock?: MockId };
export type Module = {
  id: string; name: string; group: string; icon: string; cap: string; tone: string;
  tagline: string; screens: Screen[]; links: string[];
};
export type DemoId = "pos-colour" | "website-toggle" | "order-status" | "whatsapp-template" | "price-calc" | "colour-split";
export type MockId = "pos" | "store-setup" | "order";

export const CAPS: Record<string, string> = {
  catalogue: "Catalogue", inventory: "Inventory", orders: "Orders", payments: "Payments", content: "Content (banners)",
  offers: "Offers", shipping: "Shipping", bulk: "Bulk inquiries", pos: "POS billing", purchases: "Purchases",
  expenses: "Expenses", attendance: "Attendance", reports: "Reports", superadmin: "Owner only", customer: "Customers",
};

export const ROLES: { id: RoleId; name: string; icon: string; tone: string; who: string; how: string; does: string[]; caps: string[] }[] = [
  {
    id: "superadmin", name: "Owner (Superadmin)", icon: "crown", tone: "wine",
    who: "The first account created directly in Supabase Auth becomes the owner automatically.",
    how: "Signs in at /login. Staff MFA (authenticator app) is asked only when enrolled or when REQUIRE_STAFF_MFA=true.",
    does: ["Everything every other role can do", "Categories, shared discounts, POS & store settings", "Staff accounts, permissions and payroll", "Approves staff expenses", "WhatsApp message templates"],
    caps: ["catalogue", "inventory", "orders", "payments", "content", "offers", "shipping", "bulk", "pos", "purchases", "expenses", "attendance", "reports", "superadmin"],
  },
  {
    id: "manager", name: "Manager", icon: "badge", tone: "gold",
    who: "Created by the owner under Administration → Staff Access.",
    how: "Each manager gets only the permissions the owner ticks (up to 8 at a time in the Staff Access form).",
    does: ["Works only in modules whose permission is ticked", "Expenses they post wait for owner approval", "Cannot open owner-only screens"],
    caps: ["catalogue", "inventory", "orders", "payments", "content", "offers", "shipping", "bulk", "pos", "purchases", "expenses", "attendance", "reports"],
  },
  {
    id: "billing", name: "Billing Staff (Cashier)", icon: "till", tone: "teal",
    who: "A staff login linked to an active employee record (Staff → employee → login).",
    how: "Lands on a dedicated Cashier dashboard. Access stops automatically when the employee is made inactive.",
    does: ["POS billing: scan, pick colour, take payment", "Sees only their own bills", "Records shop expenses (wait for approval)"],
    caps: ["pos", "expenses"],
  },
  {
    id: "customer", name: "Customer", icon: "user", tone: "rose",
    who: "Anyone who signs up on the website with an email and password (name optional).",
    how: "Signed in immediately after sign-up. Email verification / OTP is not switched on yet.",
    does: ["Browse categories and sarees, pick a colour", "Bag, checkout, pay, upload UPI proof", "Track, cancel unpaid orders, request returns", "Addresses, wishlist, notifications, profile photo"],
    caps: ["customer"],
  },
];

const F = (name: string, what: string, extra: Partial<Feature> = {}): Feature => ({ name, what, ...extra });

export const MODULES: Module[] = [
  {
    id: "dashboard", name: "Dashboard", group: "Overview", icon: "grid", cap: "staff", tone: "wine",
    tagline: "Today at a glance, and what needs doing next.", links: ["orders", "online-store", "purchases", "expenses", "inventory"],
    screens: [{
      id: "dash", name: "Owner / Manager Dashboard", href: "/admin", summary: "Opens after sign-in. Billing staff see the Cashier dashboard instead.",
      features: [
        F("Quick action buttons", "Three buttons in the welcome banner.", { icon: "bolt", options: ["+ Add New Saree → Add Saree form", "Stock Adjustment → stock modal", "Open POS Register ↗ → POS Billing"] }),
        F("What needs doing", "Cards for pending jobs, each opening the right list already filtered.", { icon: "check", options: ["Sarees to set up for the website", "Sarees missing a description", "Payments to check (UPI proof submitted)", "Paid orders to pack", "Packed orders to dispatch", "Return requests", "Purchases to receive", "Expenses to approve (owner)", "Sarees running low"], rules: ["Each card appears only if you have that permission", "Cards with zero jobs are hidden; 'All clear' shows when nothing waits"], outcome: "One tap takes you to the exact job." }),
        F("KPI cards", "Ten live numbers.", { icon: "chart", options: ["Total Sarees", "Total Stock Pieces", "Low Stock Sarees", "Out of Stock", "Total Staff", "Present Today", "Absent / Off", "Active Offers & Coupons", "Today's Sales", "Monthly Revenue"] }),
        F("Charts", "Visual summaries.", { icon: "chart", options: ["Daily Sales Trend (7 days, online vs POS)", "Stock by Saree Category", "Staff Attendance (today)"] }),
        F("Tables", "Recent activity lists.", { icon: "list", options: ["Low Stock Inventory", "Recent Saree Orders", "Recent Stock Movement audit trail"] }),
        F("Top bar search (Ctrl+K)", "Command palette that jumps to any sidebar screen you can open.", { icon: "search", how: ["Press Ctrl+K (or click search)", "Type part of a screen name", "Press Enter; Back returns to the list"] }),
        F("New order alerts", "Admin notifications for new online orders appear in the top bar.", { icon: "bell", unverified: "Exact alert sound/popup timing not checked on a live session." }),
      ],
    }],
  },
  {
    id: "pos", name: "POS Billing", group: "Overview", icon: "till", cap: "pos", tone: "teal",
    tagline: "Scan, pick the colour, take payment, print or WhatsApp the bill.", links: ["online-store", "inventory", "reports"],
    screens: [{
      id: "register", name: "Billing Register", href: "/admin/pos", mock: "pos", demo: "pos-colour",
      summary: "One barcode per saree. Every piece also has its own MSU sticker. Colours never have barcodes.",
      features: [
        F("Scanner / search box", "Scan a barcode, MSU sticker or SKU, or type a name, colour or category.", { icon: "scan", how: ["Press F3 to focus", "Scan or type and press Enter", "Pick from suggestions if typing"], rules: ["Scanner suffix characters (Tab/Enter) are ignored", "Archived sarees and hidden categories cannot be billed"] }),
        F("Mobile camera scanner", "Scan with the phone camera alongside the USB scanner.", { icon: "camera", unverified: "Camera permission behaviour varies by phone/browser." }),
        F("Colour popup", "Appears when the scanned saree has any colour set.", { icon: "palette", options: ["Every colour with pieces in stock", "Sold-out colours greyed out, with 'held for online orders' if reserved", "'Colour not set' pieces"], how: ["Press 1–9 or click a row", "Esc cancels"], rules: ["Saree with no colours set: added directly, no popup"], outcome: "The right colour's stock goes down, so the website stays in sync." }),
        F("Bill line", "One line per saree.", { icon: "list", options: ["Colour chips with − / + per colour (and 'Colour not set')", "Quantity stepper (+ asks for colour again)", "Spot discount % per line (quick options from POS Settings)", "Remove line"], rules: ["Lines scanned by MSU sticker change quantity only by scanning"] }),
        F("Hold / resume bills", "Park the current bill and serve the next customer.", { icon: "pause", options: ["Hold with a note", "Recall a held bill", "Print a hold slip", "Swap the current bill with a held one"] }),
        F("Customer details", "Name and mobile for the bill.", { icon: "user", rules: ["Mobile can be made mandatory in POS Settings"] }),
        F("Bill discount", "Extra counter discount, fixed ₹ or %, with quick buttons.", { icon: "percent", rules: ["A reason is required", "Cannot exceed the Max walk-in discount % in POS Settings", "Festival offers marked 'Apply in POS' are added automatically; the best one wins"] }),
        F("Round off", "Quick round-off buttons (e.g. ₹10, ₹100) from POS Settings.", { icon: "coin" }),
        F("Payment", "Cash, UPI, Card or Split.", { icon: "wallet", rules: ["UPI/Card need a reference (6–100 characters) and the 'checked in bank' tick", "Payments must add up exactly to the total", "Cash received ≥ cash part; change is calculated"] }),
        F("Complete & Print (F10)", "Saves the bill, removes stock, prints if Auto print is on.", { icon: "print", outcome: "Invoice number from the POS prefix, stock and colours reduced, MSU stickers marked sold.", rules: ["A retry of the same bill never creates a second sale"] }),
        F("WhatsApp popup", "After each bill: customer number + editable warm message → Open WhatsApp.", { icon: "chat", rules: ["Message text comes from Store Settings → WhatsApp messages", "Can be turned off there", "You still tap Send inside WhatsApp"] }),
        F("Receipt actions", "On any bill.", { icon: "receipt", options: ["Print Receipt", "Download PDF", "Send on WhatsApp", "Return (full bill)"], rules: ["Return needs Inventory permission (not billing staff), a reason and a refund reference", "Return puts stock and the same colours back, once"] }),
        F("Bills list", "Previous bills with UPI / Cash / Card breakdown.", { icon: "list", rules: ["Billing staff see only their own bills"] }),
      ],
    }],
  },
  {
    id: "orders", name: "Online Orders", group: "Overview", icon: "bag", cap: "orders", tone: "rose",
    tagline: "Confirm payment, pack, dispatch with tracking, deliver, handle returns.", links: ["online-store", "inventory", "settings"],
    screens: [
      {
        id: "list", name: "Orders list", href: "/admin/orders", summary: "Summary cards and a filterable table.",
        features: [
          F("Summary cards", "Totals by stage.", { icon: "chart", options: ["Total Orders", "New", "Processing", "Dispatched Orders"] }),
          F("Filters", "Narrow the list.", { icon: "filter", options: ["Search", "Status", "Payment status", "From / To date"], how: ["Dashboard job cards open this list pre-filtered"] }),
          F("Status pills", "Colour-coded order and payment status.", { icon: "dot", options: ["awaiting payment", "confirmed", "packed", "dispatched", "delivered", "cancelled", "expired", "review required", "return requested", "returned"] }),
        ],
      },
      {
        id: "detail", name: "Order detail", href: "/admin/orders/<id>", mock: "order", demo: "order-status",
        summary: "Everything about one order, with the actions staff can take next.",
        features: [
          F("Progress stepper", "Order Placed → Confirmed → Packed → Dispatched → Delivered.", { icon: "steps" }),
          F("Items", "Each saree with its colour, quantity and price.", { icon: "list" }),
          F("Payment proofs", "UPI screenshots / references sent by the customer (secure short-lived links).", { icon: "image", rules: ["Needs Payments permission"] }),
          F("Confirm payment", "Mark a UPI / WhatsApp order as paid after checking the bank.", { icon: "check", rules: ["Reference of at least 6 characters", "Amount must equal the order total", "Razorpay orders are verified with the gateway instead"], outcome: "Stock and colour holds become a sale; customer is notified." }),
          F("Tracking", "Choose courier and enter tracking ID (2–100 characters).", { icon: "truck", options: ["Open <courier> tracking ↗", "💬 Send dispatch on WhatsApp"], rules: ["Needs Shipping permission", "Only for confirmed, packed or dispatched orders"] }),
          F("Order status", "Move to the next allowed status with an optional note.", { icon: "flow", rules: ["Confirmed → Packed or Cancelled", "Packed → Dispatched (tracking required) or Cancelled", "Dispatched → Delivered", "Return requested → Returned (note required, after checking the saree)"], outcome: "Customer gets an in-app notification for every change." }),
          F("Refunds", "Full-order refunds after cancel/return.", { icon: "coin", options: ["Record manual refund with bank reference", "Gateway refund (Razorpay)", "Check existing refund"], rules: ["Needs Payments permission", "Unknown gateway results go to manual review, never retried automatically"] }),
          F("WhatsApp & invoice", "Click-to-chat link with the order message and invoice PDF link.", { icon: "chat" }),
        ],
      },
    ],
  },
  {
    id: "online-store", name: "Online Store Setup", group: "Online Store Setup", icon: "store", cap: "catalogue", tone: "gold",
    tagline: "Give each saree its colours and photos. Only set-up sarees go online.", links: ["pos", "products", "orders"],
    screens: [{
      id: "setup", name: "Setup lists & saree panel", href: "/admin/online-store", mock: "store-setup", demo: "website-toggle",
      summary: "Sub-bar of lists on the left, one saree's setup on the right.",
      features: [
        F("KPI row", "Sarees, On website, Need setup, Ready for POS.", { icon: "chart" }),
        F("Sub-bar lists", "Click a list (also in the sidebar).", { icon: "tabs", options: ["Needs setup: in stock, no colour with photo", "Partly set up: online, but some pieces/colours incomplete", "Ready for store: fully set", "Ready for POS: everything billable now", "Hidden from website", "Missing description", "Sold out"] }),
        F("Search & category filter", "Find by name, barcode or colour; filter by main category.", { icon: "search" }),
        F("Setup steps", "4 ticks: split by colour → photo per colour → description → show on website.", { icon: "steps" }),
        F("Colour stock editor", "Split pieces by colour.", { icon: "palette", options: ["Colour presets & 'Other colour'", "Shade picker", "Pieces per colour", "Add / change / remove photo", "Total pieces in shop (logged as stock adjustment)", "Use an older piece list (if found)"], rules: ["Colours can't add up to more than total pieces", "A colour held by an unpaid online order can't be removed or reduced below the hold", "Names must be unique per saree"] }),
        F("Description", "Text customers read on the saree page.", { icon: "text", rules: ["At least 15 characters"] }),
        F("Show on website", "Toggle per saree.", { icon: "toggle", rules: ["Still hidden until at least one colour has a photo", "POS billing is never affected"] }),
        F("Edit all saree details / Next saree →", "Opens the full saree form, or jumps to the next saree in the list.", { icon: "arrow" }),
      ],
    }],
  },
  {
    id: "products", name: "Sarees & Categories", group: "Catalogue & Stock", icon: "layers", cap: "catalogue", tone: "wine",
    tagline: "One saree = one barcode, one price, pieces split by colour.", links: ["online-store", "inventory", "labels", "discounts"],
    screens: [
      {
        id: "form", name: "Add / Edit Saree", href: "/admin/products?action=new", demo: "colour-split",
        summary: "Save details first, then the colour editor opens on the same screen.",
        features: [
          F("Photo", "Cover photo, compressed automatically to WebP.", { icon: "image", rules: ["JPG, PNG or WebP"] }),
          F("Name, category, subcategory", "Pick main category, then subcategory (or add a new one).", { icon: "tag" }),
          F("Published / Featured", "Website visibility and featured collection.", { icon: "toggle" }),
          F("Sold per, fabric, design, description", "Unit: piece, set, pair, metre, pack, dozen, box.", { icon: "text" }),
          F("Price, barcode & pieces", "Selling price (required), cost, MRP, barcode (blank = SKU), pieces received, low-stock alert.", { icon: "coin", rules: ["Barcode must be unique; codes starting MSU are reserved for stickers"] }),
          F("Colours & stock", "Same colour editor as Online Store Setup.", { icon: "palette" }),
          F("Delete saree", "Hard-deletes a saree with no orders or purchases; otherwise archives it to keep history.", { icon: "trash" }),
        ],
      },
      {
        id: "cats", name: "Catalogue drill-down & Categories", href: "/admin/categories",
        summary: "Main category → Subcategory → Saree → Colours & stock.",
        features: [
          F("Category cards", "Image, saree and piece counts per category.", { icon: "grid" }),
          F("Add / edit category", "Name, page name, image, description, show/hide.", { icon: "edit", rules: ["Owner only", "Hidden category hides its sarees from POS and website"] }),
          F("Delete category", "Refused while sarees are inside; move them first.", { icon: "trash" }),
          F("Move a saree", "Change its subcategory in Edit Saree.", { icon: "arrow" }),
        ],
      },
    ],
  },
  {
    id: "inventory", name: "Stock & Labels", group: "Catalogue & Stock", icon: "box", cap: "inventory", tone: "teal",
    tagline: "Every stock change is recorded. Every piece has a sticker.", links: ["pos", "purchases", "labels"],
    screens: [
      {
        id: "ledger", name: "Stock Ledger & Low Stock", href: "/admin/inventory", summary: "Movements and stock adjustments.",
        features: [
          F("Stock adjustment", "Stock In, Stock Out, Manual Adjustment, Transfer, Damaged, Returned.", { icon: "plusminus", rules: ["Reason required (3+ characters)", "Cannot go below pieces held by online orders", "Cannot remove pieces that belong to a colour — reduce the colour first"], outcome: "Logged with before/after balance; stickers added or removed to match." }),
          F("Description while adding stock", "Edit the saree description in the same form.", { icon: "text" }),
          F("Low stock tab", "Sarees at or below their alert level.", { icon: "alert" }),
        ],
      },
      {
        id: "labels", name: "Barcode Labels", href: "/admin/labels", summary: "Print MSU stickers (one per piece).",
        features: [
          F("Choose saree or purchase", "Stickers load as soon as you pick.", { icon: "barcode" }),
          F("Batch quantity", "How many stickers to print.", { icon: "list" }),
          F("Print & mark printed", "Printed stickers are marked so you don't print twice.", { icon: "print" }),
        ],
      },
    ],
  },
  {
    id: "purchases", name: "Purchases & Suppliers", group: "Purchases & Suppliers", icon: "truck", cap: "purchases", tone: "gold",
    tagline: "Order → receive → stickers → stock everywhere → pay supplier.", links: ["inventory", "online-store", "reports"],
    screens: [
      {
        id: "po", name: "Purchases", href: "/admin/purchases", summary: "KPIs, list and the purchase builder.",
        features: [
          F("KPIs", "Units to receive, due to suppliers, supplier credit.", { icon: "chart" }),
          F("Purchase builder", "Supplier, invoice no., expected date, note, lines.", { icon: "edit", options: ["Saree picker (search name/SKU/barcode)", "＋ New saree not in the list (name, category, prices, barcode, description required)", "Colour of these pieces (Undefined = set later)", "Qty, unit cost, tax %, margin badge"], rules: ["Each saree once per purchase", "Drafts never change stock"] }),
          F("Statuses", "Draft → Ordered → Part received → Received; Cancelled (only before anything is received).", { icon: "flow" }),
          F("Receive / Return", "Enter quantities that arrived or go back.", { icon: "truck", rules: ["Cannot receive more than ordered", "Return needs a note", "Retrying the same receipt never doubles stock"], outcome: "Stock + one MSU sticker per piece; pieces go into the line's colour if set." }),
          F("Pay supplier", "Paid or refund, method, reference, 'checked' tick.", { icon: "wallet", rules: ["Cannot pay more than due"] }),
          F("Print PO / Copy / CSV", "Printable purchase order, duplicate as new, export.", { icon: "print" }),
        ],
      },
      {
        id: "sup", name: "Suppliers", href: "/admin/suppliers", summary: "Weavers and mills.",
        features: [
          F("Supplier form", "Name, phone, email, address, GSTIN, active.", { icon: "building" }),
          F("Delete / deactivate", "Deleted if no purchases, otherwise deactivated to keep history.", { icon: "trash" }),
        ],
      },
    ],
  },
  {
    id: "discounts", name: "Offers & Marketing", group: "Offers & Marketing", icon: "spark", cap: "offers", tone: "rose",
    tagline: "One price engine for the counter and the website.", links: ["pos", "products"],
    screens: [
      { id: "disc", name: "Discounts (POS + Online)", href: "/admin/discounts", demo: "price-calc", summary: "Owner only.",
        features: [F("Discount rule", "All sarees, a category, subcategory or one saree; % off; on/off; optional start & end.", { icon: "percent", rules: ["When several rules match, the biggest wins", "Applies identically in POS and online"] })] },
      { id: "fest", name: "Festival Offers", href: "/admin/offers", summary: "Automatic offers or coupon codes.",
        features: [F("Offer", "Name, code (blank = automatic), % or fixed, minimum purchase, max discount, total & per-customer limits, start/end, priority, targets, Apply in POS.", { icon: "spark", rules: ["One coupon or one automatic offer per order", "Best automatic offer wins"] })] },
      { id: "coup", name: "Coupon Codes", href: "/admin/coupons", summary: "Code, description, type, value, limits, dates.",
        features: [F("Coupon form", "Saves coupon codes.", { icon: "ticket", unverified: "Online checkout validates codes created under Festival Offers. Whether Coupon Codes entries are applied at checkout could not be confirmed." })] },
      { id: "ban", name: "Offer Banners", href: "/admin/banners", summary: "Desktop + mobile images.",
        features: [F("Banner", "Title, text, desktop & mobile image, button text & link, position, category, text align, theme, show text, order, publish, start/end.", { icon: "image" })] },
      { id: "bulk", name: "Bulk Inquiries", href: "/admin/bulk", summary: "Wholesale requests from the website.",
        features: [F("Inquiry status", "New → Contacted → Closed.", { icon: "mail" })] },
    ],
  },
  {
    id: "staff", name: "Staff & Payroll", group: "Staff & Payroll", icon: "people", cap: "attendance", tone: "teal",
    tagline: "Profiles, daily roll call, salary from attendance.", links: ["expenses", "reports", "access"],
    screens: [
      { id: "emp", name: "Employees & Departments", href: "/admin/employees", summary: "Owner only.",
        features: [
          F("Employee profile", "Code, name, phone, employment, salary basis & rate, daily minutes, overtime rate, policy, joining/last date, allowances, deductions, active.", { icon: "user" }),
          F("Login link", "Give an employee a billing login.", { icon: "key", rules: ["Billing access ends when the employee is made inactive"] }),
          F("Departments & staff reports", "Tabs inside Employees.", { icon: "tabs", unverified: "Department storage details not fully traced." }),
        ] },
      { id: "att", name: "Attendance", href: "/admin/attendance", summary: "Daily roll call, monthly view, leaves, overtime.",
        features: [F("Day status", "Full day, half day, leave (½ or 1), permission minutes, weekly off, holiday, absent; worked & overtime minutes; note.", { icon: "calendar", rules: ["Locked once that month's payroll is approved"] })] },
      { id: "pay", name: "Payroll & Salary Rules", href: "/admin/payroll", summary: "Owner only.",
        features: [
          F("Salary rules", "Working days, paid leave, leave loss-of-pay tiers, half-day %, paid permission minutes, holidays paid.", { icon: "rules" }),
          F("Monthly payroll", "Preview from attendance → add bonus/allowances/deductions → approve → paid.", { icon: "coin", rules: ["Reopen to change", "Paid needs method + reference"], outcome: "Paid salary is posted as an expense." }),
        ] },
      { id: "log", name: "Staff Logins", href: "/admin/staff-logins", summary: "Who signed in today.", features: [F("Login list", "Staff sign-ins with filters.", { icon: "key" })] },
    ],
  },
  {
    id: "expenses", name: "Finance & Reports", group: "Finance & Reports", icon: "chart", cap: "reports", tone: "gold",
    tagline: "Spending with approval, and one report for any date range.", links: ["staff", "pos", "purchases"],
    screens: [
      { id: "exp", name: "Expenses & Expense Heads", href: "/admin/expenses", summary: "Shop spending and petty cash.",
        features: [F("Expense", "Head, date, description, amount, method, reference, payee.", { icon: "receipt", rules: ["Staff entries wait for owner approval", "Owner can approve, reject (note required) or void"] })] },
      { id: "rep", name: "ERP Reports", href: "/admin/reports", summary: "Pick a date range (up to 366 days).",
        features: [F("Report", "POS gross, returns, bills, walk-in discounts, tender split, online paid, expenses, purchase dues, stock & reserved units.", { icon: "chart", rules: ["Figures you lack permission for are hidden"] })] },
    ],
  },
  {
    id: "access", name: "Administration", group: "Administration", icon: "shield", cap: "superadmin", tone: "wine",
    tagline: "Who can do what, and how the store behaves.", links: ["pos", "orders", "online-store"],
    screens: [
      { id: "acc", name: "Staff Access", href: "/admin/staff", summary: "Owner only.",
        features: [F("Permissions & suspend", "Tick up to 8 permissions per manager; suspend accounts.", { icon: "shield", rules: ["The last active owner can't be suspended", "You can't suspend yourself"] })] },
      { id: "set", name: "Store Settings", href: "/admin/settings", demo: "whatsapp-template", summary: "Owner only.",
        features: [
          F("Store", "Brand, tagline, support email/phone, bulk contact & minimum, WhatsApp number, announcement, home heading/text/images, logo.", { icon: "store" }),
          F("Checkout", "Order channels (WhatsApp only / online only / both), online method (manual UPI / Razorpay UPI), UPI ID & name, enable orders, shipping fee, free-shipping threshold, tax, stock hold minutes.", { icon: "cart", rules: ["Razorpay needs server keys, else saving is refused"] }),
          F("WhatsApp messages", "POS bill, online order, order dispatched templates with placeholders; POS popup on/off.", { icon: "chat" }),
        ] },
      { id: "posset", name: "POS Settings", href: "/admin/pos-settings", summary: "Owner only.",
        features: [F("POS", "Enable POS, shop names, address, phone, GSTIN, bill prefix, footer, tax %, max walk-in discount %, paper 58/80 mm, spot & bill discount buttons, round-off buttons, default pay mode, auto print, mobile required.", { icon: "sliders" })] },
      { id: "ship", name: "Shipping & Tracking", href: "/admin/shipping", summary: "Courier list.",
        features: [F("Courier", "Name, HTTPS link containing {tracking_id}, enabled.", { icon: "truck", options: ["Seeded: ST Courier, India Post, DTDC, The Professional Couriers, Blue Dart, Delhivery"] })] },
      { id: "audit", name: "Activity Logs", href: "/admin/audit", summary: "Owner only.", features: [F("Audit trail", "Every configuration, stock, payment and status change with who and when.", { icon: "activity" })] },
    ],
  },
  {
    id: "storefront", name: "Customer Website", group: "Customers", icon: "globe", cap: "customer", tone: "rose",
    tagline: "What customers see and do.", links: ["online-store", "orders"],
    screens: [
      { id: "browse", name: "Browse & saree page", href: "/shop", summary: "Categories, sarees, colours.",
        features: [
          F("Category pages", "6 main categories and their subcategories.", { icon: "grid" }),
          F("Colour picker", "Photo swatch per colour with stock left.", { icon: "palette", rules: ["Only colours with a photo appear", "Sold-out colours are shown crossed out"] }),
          F("Add to bag", "Per colour; quick add on cards when only one colour.", { icon: "bag" }),
        ] },
      { id: "checkout", name: "Bag & checkout", href: "/checkout", summary: "Sign-in required to order.",
        features: [
          F("Sign up / sign in", "Email + password; name optional.", { icon: "key" }),
          F("Checkout", "Address, payment channel per Store Settings, coupon, WhatsApp consent.", { icon: "cart", rules: ["Stock and the colour are held for the stock-hold time", "Max 10 pending orders per customer"] }),
        ] },
      { id: "account", name: "My account & orders", href: "/account", summary: "After ordering.",
        features: [
          F("Order page", "Pay by UPI link, upload payment proof, cancel unpaid order, request return after delivery, tracking link, invoice.", { icon: "bag" }),
          F("Account", "Addresses (default), wishlist, notifications, profile photo.", { icon: "user" }),
        ] },
    ],
  },
];

export type Lane = { id: string; name: string; icon: string };
export type Step = { lane: string; title: string; detail: string; module?: string };
export const WORKFLOWS: { id: string; name: string; icon: string; summary: string; lanes: Lane[]; steps: Step[] }[] = [
  {
    id: "stock-to-sale", name: "New stock → sold everywhere", icon: "truck",
    summary: "How a supplier delivery becomes stock at the counter and on the website.",
    lanes: [{ id: "buy", name: "Purchases", icon: "truck" }, { id: "store", name: "Online Store Setup", icon: "store" }, { id: "sell", name: "POS & Website", icon: "till" }],
    steps: [
      { lane: "buy", title: "Draft purchase", detail: "Supplier, sarees (or ＋ New saree with description), qty, cost, optional colour.", module: "purchases" },
      { lane: "buy", title: "Mark Ordered", detail: "Lines lock; nothing in stock yet.", module: "purchases" },
      { lane: "buy", title: "Receive", detail: "Stock + one MSU sticker per piece. Colour line → that colour; else 'not set'.", module: "purchases" },
      { lane: "sell", title: "Billable at POS", detail: "Immediately — scanning adds it (popup if colours set).", module: "pos" },
      { lane: "store", title: "Split by colour + photo", detail: "Needs setup list → colours, photos, description.", module: "online-store" },
      { lane: "store", title: "Show on website", detail: "Toggle on; at least one colour with photo.", module: "online-store" },
      { lane: "sell", title: "Live online", detail: "Customers buy a colour; POS and website share the same count.", module: "storefront" },
    ],
  },
  {
    id: "online-order", name: "Online order lifecycle", icon: "bag",
    summary: "From bag to doorstep, across customer, staff and courier.",
    lanes: [{ id: "cust", name: "Customer", icon: "user" }, { id: "staff", name: "Store staff", icon: "badge" }, { id: "courier", name: "Courier", icon: "truck" }],
    steps: [
      { lane: "cust", title: "Places order", detail: "Picks colour, checks out. Stock & colour held for the hold time.", module: "storefront" },
      { lane: "cust", title: "Pays / sends proof", detail: "UPI link + reference, or Razorpay (when enabled).", module: "storefront" },
      { lane: "staff", title: "Confirm payment", detail: "Exact amount + bank reference → stock becomes a sale.", module: "orders" },
      { lane: "staff", title: "Packed", detail: "Status → Packed.", module: "orders" },
      { lane: "staff", title: "Courier + tracking ID", detail: "Then WhatsApp the dispatch message.", module: "orders" },
      { lane: "courier", title: "Dispatched", detail: "Customer sees the tracking link.", module: "orders" },
      { lane: "courier", title: "Delivered", detail: "Staff mark Delivered.", module: "orders" },
      { lane: "cust", title: "Return (optional)", detail: "Request return → staff receive with note → refund.", module: "orders" },
    ],
  },
  {
    id: "pos-bill", name: "Counter bill", icon: "till",
    summary: "A walk-in purchase from scan to WhatsApp.",
    lanes: [{ id: "cash", name: "Cashier", icon: "till" }, { id: "sys", name: "System", icon: "bolt" }],
    steps: [
      { lane: "cash", title: "Scan saree", detail: "Barcode, MSU sticker or search.", module: "pos" },
      { lane: "sys", title: "Colour popup", detail: "Only when colours are set; shows every variant + not-set pieces.", module: "pos" },
      { lane: "cash", title: "Discount & payment", detail: "Reason for discount; UPI/Card need reference + bank tick.", module: "pos" },
      { lane: "sys", title: "Bill saved", detail: "Stock & colour reduced; offers applied; invoice number.", module: "pos" },
      { lane: "cash", title: "Print / WhatsApp", detail: "Auto print + WhatsApp popup with the warm message.", module: "pos" },
    ],
  },
  {
    id: "expense", name: "Expense approval", icon: "receipt",
    summary: "Staff spending only counts after the owner approves.",
    lanes: [{ id: "st", name: "Staff", icon: "badge" }, { id: "own", name: "Owner", icon: "crown" }],
    steps: [
      { lane: "st", title: "Post expense", detail: "Head, amount, method, payee.", module: "expenses" },
      { lane: "own", title: "Review", detail: "Dashboard card 'Expenses to approve'.", module: "dashboard" },
      { lane: "own", title: "Approve / reject", detail: "Reject needs a note. Only approved entries reach reports.", module: "expenses" },
    ],
  },
  {
    id: "payroll", name: "Month-end payroll", icon: "coin",
    summary: "Attendance drives salary.",
    lanes: [{ id: "att", name: "Attendance", icon: "calendar" }, { id: "own", name: "Owner", icon: "crown" }],
    steps: [
      { lane: "att", title: "Daily roll call", detail: "Full/half day, leave, permission, overtime.", module: "staff" },
      { lane: "own", title: "Preview payroll", detail: "Salary rules turn the month into pay.", module: "staff" },
      { lane: "own", title: "Approve", detail: "Month locks; attendance can't change.", module: "staff" },
      { lane: "own", title: "Mark paid", detail: "Method + reference; posted as an expense.", module: "expenses" },
    ],
  },
];
