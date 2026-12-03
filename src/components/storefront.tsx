"use client";
import { FormEvent, useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CategoryItem, Product, Profile, Settings, money, unitPrice, unitSuffix } from "@/lib/core";
import { Catalogue, ProductCard } from "./catalogue";
import { useShop, checkoutLines } from "./shop-context";
import { api } from "./api";
import { BannerSlot } from "./banner-slot";
import { LuxHero, LuxFilmstrip, LuxStoryPhoto } from "./luxe/luxe-home";
import { Reveal, Heading, CollectionStack, StyleIndex, BulkFinale } from "./luxe/showcase";
import { isTestName } from "@/lib/core";
import { INDIA_STATES, matchState } from "@/lib/india-states";
export type Banner = {
  id: string;
  title: string;
  subtitle: string;
  image_path: string;
  button_label: string;
  link_path: string;
  position: string;
};
export function Wave() {
  return (
    <svg
      className="silk-wave"
      viewBox="0 0 1440 180"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="silk">
          <stop stopColor="#a16822" />
          <stop offset=".3" stopColor="#ffe8c5" />
          <stop offset=".65" stopColor="#9b2945" />
          <stop offset="1" stopColor="#efb6aa" />
        </linearGradient>
      </defs>
      <path
        className="wave-back"
        fill="#b78b51"
        opacity=".28"
        d="M0 20C260 220 350 -60 720 70S1200 170 1440 10V180H0Z"
      />
      <path
        className="wave-front"
        fill="url(#silk)"
        d="M0 75C230 -40 410 210 740 110S1190 -20 1440 80V180H0Z"
      />
      <path
        fill="#fae0c9"
        d="M0 120C230 40 470 230 770 135S1200 80 1440 120V180H0Z"
      />
    </svg>
  );
}
export function BannerStrip({ banners }: { banners: Banner[] }) {
  return (
    <>
      {banners.map((b) => (
        <section key={b.id} className="promo-banner" data-reveal>
          <img src={b.image_path} alt={b.title} />
          <div>
            <p className="eyebrow">From our store</p>
            <h2>{b.title}</h2>
            <p>{b.subtitle}</p>
            <Link className="button" href={b.link_path}>
              {b.button_label} ↗
            </Link>
          </div>
        </section>
      ))}
    </>
  );
}
export function Home({
  settings: s,
  products,
  banners,
  categories = [],
  offers = [],
}: {
  settings: Settings;
  products: Product[];
  banners: Banner[];
  categories?: CategoryItem[];
  offers?: any[];
}) {
  const discountedProducts = products.filter(
    (p) => Boolean(p.offer_badge || p.discount_percent > 0 || (p.effective_price_paise && p.effective_price_paise < p.price_paise)),
  );
  const featuredProducts = products.filter((p) => p.featured);
  const homeProducts = (featuredProducts.length > 0 ? featuredProducts : products).slice(0, 8);
  const topCategories = categories.filter((c) => !c.parent_id && c.active !== false && !isTestName(c.name));
  const styles = [...new Set(products.map((p) => p.category))].filter((c) => !isTestName(c));
  const collections = topCategories.length
    ? topCategories.map((c) => ({ key: c.id, name: c.name, href: `/category/${c.slug}`, note: c.description?.slice(0, 110) || "Handpicked sarees, chosen for colour, weave and fall.", image: c.image_path }))
    : styles.slice(0, 4).map((c) => ({ key: c, name: c, href: `/shop?category=${encodeURIComponent(c)}`, note: "Handpicked sarees, chosen for colour, weave and fall.", image: "" }));

  return (
    <div className="lx-home">
      {/* Top Promotional Offer Banner */}
      {offers && offers.length > 0 && (
        <div
          style={{
            background: "linear-gradient(135deg, #800020 0%, #4A0012 100%)",
            color: "#FFFDF9",
            padding: "10px 18px",
            textAlign: "center",
            borderBottom: "2px solid #C49A52",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: 16 }}>✨</span>
          <span style={{ fontSize: 13, fontWeight: 600 }}>
            <strong style={{ color: "#FFE8C5" }}>{offers[0].title}:</strong>{" "}
            {offers[0].kind === "percent"
              ? `${offers[0].value}% OFF`
              : `₹${Math.round(offers[0].value / 100)} OFF`}{" "}
            on eligible collections!
            {offers[0].code && (
              <span
                style={{
                  marginLeft: 8,
                  background: "#C49A52",
                  color: "#800020",
                  padding: "2px 8px",
                  borderRadius: 4,
                  fontWeight: 700,
                  fontSize: 11,
                }}
              >
                Code: {offers[0].code}
              </span>
            )}
          </span>
          <Link
            href="/shop?offers=true"
            style={{
              color: "#FFE8C5",
              fontWeight: 700,
              textDecoration: "underline",
              fontSize: 12,
            }}
          >
            Shop Offers ↗
          </Link>
        </div>
      )}

      <BannerSlot banners={banners} position="home_hero" />
      <LuxHero
        custom={s.hero_title !== "Sarees for every occasion."}
        title={s.hero_title}
        text={s.hero_text}
      />
      <LuxFilmstrip />
      <Reveal>
        <section className="sc-section" id="collections">
          <Heading fx="split" eyebrow="Collections" title="Find your" accent="favourite." link="/shop" linkLabel="View all sarees" />
          <CollectionStack items={collections} />
        </section>

        <section className="sc-section">
          <Heading eyebrow="Fresh from the loom" title="Sarees you will" accent="love." link="/shop" linkLabel="See all styles" fx="flip" />
          <div className="product-grid fx-curtain">
            {homeProducts.length > 0 ? (
              homeProducts.map((p) => <ProductCard key={p.id} product={p} ordering={s.ordering_enabled} />)
            ) : (
              <p className="sc-note">
                New saree colours and photos are being prepared. Check back soon or browse{" "}
                <Link href="/shop" className="text-link">all collections</Link>.
              </p>
            )}
          </div>
        </section>

        {discountedProducts.length > 0 && (
          <section className="sc-offers cn-scrub">
            <Heading eyebrow="Limited-time discounts" title="Shop by" accent="offers." link="/shop?offers=true" linkLabel={`View all (${discountedProducts.length})`} fx="split" />
            <div className="product-grid fx-swing">
              {discountedProducts.slice(0, 8).map((p) => <ProductCard key={p.id} product={p} ordering={s.ordering_enabled} />)}
            </div>
          </section>
        )}

        <section className="sc-bridal cn-scrub">
          <LuxStoryPhoto />
          <div>
            <div className="rv">
              <span className="sc-eyebrow"><i />The big day</span>
              <h2>Wedding silk, woven to be remembered.</h2>
              <p>Rich colours. Real zari. Made for the moment.</p>
              <Link className="sc-btn" href="/shop?category=Bridal">Shop bridal sarees ↗</Link>
            </div>
          </div>
        </section>
        <BannerSlot banners={banners} position="home" />

        {styles.length > 0 && (
          <section className="sc-section">
            <Heading fx="paint" eyebrow="Browse by style" title="Your style is" accent="here." />
            <StyleIndex items={styles} />
          </section>
        )}
        <BulkFinale />
      </Reveal>
      <BannerSlot banners={banners} position="home_bottom" />
    </div>
  );
}
function colourHex(name?: string): string {
  const map: Record<string, string> = {
    purple: "#7C3AED",
    green: "#2E7D32",
    red: "#C62828",
    "crimson red": "#B91C1C",
    maroon: "#800020",
    beige: "#D4A373",
    blue: "#1D4ED8",
    gold: "#C49A52",
    pink: "#DB2777",
    magenta: "#A21CAF",
    ivory: "#E7DFD3",
    yellow: "#CA8A04",
    teal: "#0F766E",
    orange: "#EA580C",
    terracotta: "#B45309",
    wine: "#650019",
  };
  const key = (name || "").trim().toLowerCase();
  return map[key] || "#800020";
}

export function ProductDetail({
  p,
  settings: s,
}: {
  p: Product;
  settings: Settings;
}) {
  const router = useRouter();
  const { add } = useShop();
  // One saree, one price; customers choose among the colours that have a photo.
  const colours = p.colours || [];
  const firstFree = colours.find((c) => c.quantity - c.reserved > 0) || colours[0] || null;
  const [selected, setSelected] = useState(firstFree);
  const free = selected ? Math.max(0, selected.quantity - selected.reserved) : p.available;

  const rawPrice = p.price_paise;
  const effectivePrice = unitPrice(p);
  const savings = Math.max(0, rawPrice - effectivePrice);
  const isSoldOut = free < 1;

  return (
    <section className="section detail-layout">
      <div style={{ gridColumn: "1 / -1", marginBottom: -16 }}>
        <button
          type="button"
          onClick={() => {
            if (typeof window !== "undefined" && window.history.length > 1) {
              router.back();
            } else {
              router.push("/shop");
            }
          }}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 16px",
            borderRadius: 999,
            border: "1px solid #E2D2C2",
            background: "#FAF5EE",
            color: "#650019",
            fontSize: 13.5,
            fontWeight: 600,
            cursor: "pointer",
          }}
          aria-label="Go back to previous page"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M19 12H5" />
            <path d="m12 19-7-7 7-7" />
          </svg>
          <span>Back</span>
        </button>
      </div>
      <div className="detail-photo">
        <img src={selected?.image_path || p.image_path} alt={selected ? `${p.name} in ${selected.colour}` : p.name} />
      </div>
      <div className="detail-copy">
        <nav className="shop-breadcrumbs" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span aria-hidden="true">/</span>
          <Link href="/shop">All sarees</Link>
          <span aria-hidden="true">/</span>
          <Link href={`/shop/${encodeURIComponent((p.category || "sarees").toLowerCase().replace(/[^a-z0-9]+/g, "-"))}`}>
            {p.category}
          </Link>
          {p.subcategory_name &&
            p.subcategory_name.toLowerCase() !== "all styles" && (
              <>
                <span aria-hidden="true">/</span>
                <Link
                  href={`/shop/${encodeURIComponent((p.category || "sarees").toLowerCase().replace(/[^a-z0-9]+/g, "-"))}/${encodeURIComponent(p.subcategory_name.toLowerCase().replace(/[^a-z0-9]+/g, "-"))}`}
                >
                  {p.subcategory_name}
                </Link>
              </>
            )}
        </nav>
        <p className="eyebrow">
          {p.category}
          {p.subcategory_name && p.subcategory_name.toLowerCase() !== "all styles"
            ? ` · ${p.subcategory_name}`
            : ""}{" "}
          {p.fabric ? ` · ${p.fabric}` : ""}
        </p>

        {/* Dynamic Promotional Offer Pill */}
        {(p.offer_badge || p.applied_offer_title) && (
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              background: "#FFFDF9",
              border: "1px solid #C49A52",
              borderRadius: 20,
              padding: "4px 14px",
              marginBottom: 10,
            }}
          >
            <span style={{ color: "#C49A52", fontSize: 16 }}>✨</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: "#800020" }}>
              {p.applied_offer_title ? `${p.applied_offer_title}: ` : "Festive Offer: "}
              <span style={{ color: "#166534" }}>{p.offer_badge}</span>
            </span>
          </div>
        )}

        <h1>{p.name}</h1>
        <p className="price">
          <span style={{ color: "#800020", fontWeight: 800 }}>{money(effectivePrice)}</span>{unitSuffix(p.sale_unit) && <small className="price-unit"> {unitSuffix(p.sale_unit)}</small>}{" "}
          {savings > 0 && (
            <>
              <del style={{ color: "#888", marginLeft: 8 }}>{money(rawPrice)}</del>
              <span
                style={{
                  marginLeft: 10,
                  background: "#DCFCE7",
                  color: "#166534",
                  padding: "3px 8px",
                  borderRadius: 4,
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                You Save {money(savings)}
              </span>
            </>
          )}
        </p>
        <p>{p.description}</p>

        {colours.length > 0 && (
          <div className="colour-picker" role="radiogroup" aria-label="Choose colour">
            <p className="colour-picker-label">
              Colour: <strong>{selected?.colour || "Choose"}</strong>
              {selected && <span className="subtle"> · {free > 0 ? `${free} available` : "sold out"}</span>}
            </p>
            <div className="colour-swatches">
              {colours.map((c) => {
                const left = Math.max(0, c.quantity - c.reserved);
                const isSel = selected?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={isSel}
                    className={`colour-swatch ${isSel ? "selected" : ""} ${left < 1 ? "sold" : ""}`}
                    onClick={() => setSelected(c)}
                    title={left < 1 ? `${c.colour} - sold out` : `${c.colour} - ${left} available`}
                  >
                    <img src={c.image_path} alt="" />
                    <span className="colour-swatch-name">
                      <i style={{ background: c.colour_hex || colourHex(c.colour) }} aria-hidden="true" />
                      {c.colour}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <p className="subtle">
          {rawPrice === 0
            ? "Please contact us for the price."
            : isSoldOut
              ? `${selected?.colour || "This saree"} is currently sold out.`
              : "Available to order"}
        </p>
        <button
          className="button"
          disabled={!s.ordering_enabled || rawPrice === 0 || isSoldOut || !selected}
          onClick={() => selected && add(p.id, { id: selected.id, colour: selected.colour, image_path: selected.image_path }, free)}
        >
          {isSoldOut ? "Sold out" : `Add ${selected?.colour || ""} to bag ＋`}
        </button>
        <Link href={`/bulk?saree=${encodeURIComponent(p.slug)}${selected?.colour ? `&colour=${encodeURIComponent(selected.colour)}` : ""}`} className="button button-outline">
          Ask about bulk orders ↗
        </Link>
        <details>
          <summary>Delivery &amp; payment</summary>
          <p>
            Shipping, tax and any offer are shown in your saved order before you
            pay. Your order is confirmed after payment is checked.
          </p>
        </details>
        <details>
          <summary>Returns &amp; help</summary>
          <p>
            Contact the store before returning a saree. You can request a return
            from your delivered order. Staff will confirm the return and refund.
          </p>
        </details>
      </div>
    </section>
  );
}
const colourOf = (p: Product, colourId: string) => (p.colours || []).find((c) => c.id === colourId);
const colourLeft = (p: Product, colourId: string) => {
  const c = colourOf(p, colourId);
  return c ? Math.max(0, c.quantity - c.reserved) : 0;
};
export function Cart({
  products,
  settings: s,
}: {
  products: Product[];
  settings: Settings;
}) {
  const { cart, quantity, clear, remove, notice } = useShop();
  // Drop sarees that are no longer sold online so checkout does not fail on them.
  useEffect(() => {
    if (!products.length) return;
    const gone = [...new Set(cart.filter((l) => !products.some((p) => p.id === l.product_id)).map((l) => l.product_id))];
    // A colour that was sold out at the counter or had its photo removed is no longer sellable online.
    const goneColours = cart.filter((l) => {
      const prod = products.find((p) => p.id === l.product_id);
      return prod && !colourOf(prod, l.colour_id);
    });
    for (const l of goneColours) quantity(l.product_id, 0, l.colour_id);
    if (gone.length) remove(gone);
    const n = gone.length + goneColours.length;
    if (n) notice(`${n} item${n === 1 ? " is" : "s are"} no longer available and ${n === 1 ? "was" : "were"} removed from your bag.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, cart.length]);
  const items = cart.map((l) => {
    const prod = products.find((p) => p.id === l.product_id);
    // Checkout charges the saree's current price, so show exactly that.
    const linePrice = prod ? unitPrice(prod) : 0;
    return {
      l,
      p: prod,
      linePrice,
    };
  });
  const subtotal = items.reduce(
    (t, { l, linePrice }) => t + linePrice * l.quantity,
    0,
  );
  return (
    <section className="section narrow">
      <p className="eyebrow">Your picks</p>
      <h1>Shopping bag.</h1>
      {!cart.length ? (
        <div className="empty">
          <p>Your bag is empty.</p>
          <Link className="button" href="/shop">
            Shop sarees ↗
          </Link>
        </div>
      ) : (
        <>
          {items.map(({ l, p, linePrice }) => (
            <article className="cart-line" key={`${l.product_id}-${l.colour_id}`}>
              {p ? (
                <>
                  <img src={colourOf(p, l.colour_id)?.image_path || l.colour_image || p.image_path} alt={`${p.name} ${l.colour}`} />
                  <div>
                    <Link href={`/products/${p.slug}`}>
                      <h3>{p.name}</h3>
                    </Link>
                    <span className="cart-piece-tag">
                      Colour: <strong>{l.colour}</strong>
                    </span>
                    <p>{money(linePrice)}</p>
                    <p className="subtle">
                      {!colourOf(p, l.colour_id)
                        ? "This colour is no longer available."
                        : colourLeft(p, l.colour_id) < l.quantity
                          ? `Only ${colourLeft(p, l.colour_id)} ${l.colour} available.`
                          : ""}
                    </p>
                    {(
                      <div className="cart-qty-control">
                        <span className="cart-qty-label">Quantity:</span>
                        <div className="cart-qty-stepper">
                          <button
                            type="button"
                            className="cart-qty-btn"
                            disabled={l.quantity <= 1}
                            onClick={() => quantity(p.id, Math.max(1, l.quantity - 1), l.colour_id)}
                            aria-label="Decrease quantity"
                            title="Decrease quantity"
                          >
                            −
                          </button>
                          <input
                            type="number"
                            min="1"
                            max={Math.min(20, colourLeft(p, l.colour_id) || 1)}
                            value={l.quantity}
                            onChange={(e) => {
                              const n = Number(e.target.value);
                              if (e.target.value !== "" && Number.isInteger(n) && n >= 1) {
                                quantity(p.id, Math.min(Math.min(20, colourLeft(p, l.colour_id) || 1), n), l.colour_id);
                              }
                            }}
                            className="cart-qty-input"
                            aria-label="Quantity"
                          />
                          <button
                            type="button"
                            className="cart-qty-btn"
                            disabled={l.quantity >= Math.min(20, colourLeft(p, l.colour_id))}
                            onClick={() =>
                              quantity(p.id, Math.min(20, Math.min(colourLeft(p, l.colour_id), l.quantity + 1)), l.colour_id)
                            }
                            aria-label="Increase quantity"
                            title="Increase quantity"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <p>This saree is no longer available.</p>
              )}
              <button
                type="button"
                onClick={() => quantity(l.product_id, 0, l.colour_id)}
                className="cart-remove-btn"
                title="Remove saree from bag"
              >
                <span>Remove</span>
                <span aria-hidden="true" style={{ fontSize: "14px", lineHeight: 1 }}>×</span>
              </button>
            </article>
          ))}
          <div className="total-row">
            <span>Items total</span>
            <b>{money(subtotal)}</b>
          </div>
          <p className="subtle">
            Offers, delivery and tax are calculated securely when your order is
            saved.
          </p>
          <div className="button-row">
            <Link
              href="/checkout"
              className={`button ${!s.ordering_enabled ? "muted" : ""}`}
            >
              Continue to order ↗
            </Link>
            <button
              type="button"
              className="button button-outline"
              onClick={clear}
            >
              Clear bag
            </button>
          </div>
          {!s.ordering_enabled && (
            <p>Online ordering will open soon. Contact us for help.</p>
          )}
        </>
      )}
    </section>
  );
}
export const addressFields = [
  ["name", "Full name"],
  ["phone", "Phone number"],
  ["line1", "Address line 1"],
  ["line2", "Address line 2 (optional)"],
  ["city", "City"],
  ["state", "State"],
  ["pin", "PIN code"],
] as const;
export function Checkout({
  products,
  settings: s,
  profile,
}: {
  products: Product[];
  settings: Settings;
  profile?: Profile | null;
}) {
  const { cart, clear, notice } = useShop();
  const [busy, setBusy] = useState(false),
    [checkoutError, setCheckoutError] = useState(""),
    [channel, setChannel] = useState(
      s.checkout_mode === "online_only"
        ? s.online_method === "manual_upi"
          ? "upi"
          : "razorpay"
        : "whatsapp",
    ),
    [addresses, setAddresses] = useState<
      {
        id: string;
        label: string;
        address: Record<string, string>;
      }[]
    >([]),
    [selected, setSelected] = useState<Record<string, string>>({});
  // Delivery charge and total, recalculated as the state, PIN, coupon or bag changes.
  const [where, setWhere] = useState({ state: "", pin: "", coupon: "" });
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteNote, setQuoteNote] = useState("");
  const quoteLines = JSON.stringify(checkoutLines(cart, new Set(products.map((p) => p.id))));
  useEffect(() => {
    setQuote(null);
    setQuoteNote("");
    if (!profile || !where.state || quoteLines === "[]") return;
    let live = true;
    const t = setTimeout(() => {
      api<Quote>("/api/checkout/quote", { cart: JSON.parse(quoteLines), state: where.state, pin: where.pin, coupon: where.coupon })
        .then((r) => live && setQuote(r))
        .catch((e) => live && setQuoteNote((e as Error).message));
    }, 450);
    return () => { live = false; clearTimeout(t); };
  }, [where, quoteLines, profile]);
  useEffect(() => {
    api<{
      rows: typeof addresses;
    }>("/api/account/addresses")
      .then((r) => setAddresses(r.rows))
      .catch(() => {});
  }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setCheckoutError("");
    const form = new FormData(e.currentTarget);
    const address = Object.fromEntries(
      addressFields.map(([k]) => [k, String(form.get(k) || "")]),
    );
    const store = {
      get: (k: string) => {
        try {
          return sessionStorage.getItem(k);
        } catch {
          return null;
        }
      },
      set: (k: string, v: string) => {
        try {
          sessionStorage.setItem(k, v);
        } catch {}
      },
      del: (k: string) => {
        try {
          sessionStorage.removeItem(k);
        } catch {}
      },
    };
    const lines = checkoutLines(cart, new Set(products.map((p) => p.id)));
    if (!lines.length) {
      notice("The sarees in your bag are no longer available.");
      setBusy(false);
      return;
    }
    let key = store.get("ms-checkout-key");
    if (!key) {
      key = crypto.randomUUID();
      store.set("ms-checkout-key", key);
    }
    const request = {
      key,
      cart: lines,
      address,
      channel,
      coupon: String(form.get("coupon") || ""),
      whatsapp_consent: form.get("consent") === "on",
    };
    const fingerprint = JSON.stringify({ ...request, key: undefined });
    if (store.get("ms-checkout-input") !== fingerprint) {
      request.key = crypto.randomUUID();
      store.set("ms-checkout-key", request.key);
      store.set("ms-checkout-input", fingerprint);
    }
    try {
      const result = await api<{
        redirect: string;
      }>("/api/checkout", request);
      clear();
      store.del("ms-checkout-key");
      store.del("ms-checkout-input");
      window.location.assign(result.redirect);
    } catch (error) {
      const msg = (error as Error).message || "Could not place order. Please try again.";
      setCheckoutError(msg);
      notice(msg);
      setBusy(false);
    }
  }
  return (
    <section className="section narrow">
      <p className="eyebrow">One step closer</p>
      <h1>Place your order.</h1>
      {!s.ordering_enabled ? (
        <p>Ordering is currently paused. Please contact the store.</p>
      ) : !cart.length ? (
        <Link href="/shop" className="button">
          Add sarees first ↗
        </Link>
      ) : (
        <form
          onSubmit={submit}
          className="form-panel"
          onChange={(e) => {
            const t = e.target as unknown as HTMLInputElement;
            if (t.name === "state" || t.name === "pin" || t.name === "coupon") setWhere((w) => ({ ...w, [t.name]: t.value.trim() }));
          }}
        >
          {profile ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "12px 16px",
                background: "rgba(128, 0, 32, 0.04)",
                border: "1px solid rgba(128, 0, 32, 0.15)",
                borderRadius: "8px",
                marginBottom: "20px",
              }}
            >
              <div>
                <span style={{ fontSize: "12px", color: "var(--erp-text-muted, #7E6551)", display: "block" }}>
                  Ordering as
                </span>
                <strong style={{ color: "var(--erp-maroon, #800020)", fontSize: "15px" }}>
                  {profile.display_name || profile.phone || profile.email}
                </strong>
                {profile.phone && profile.display_name && (
                  <span style={{ fontSize: "13px", color: "#666", marginLeft: "8px" }}>
                    · {profile.phone}
                  </span>
                )}
              </div>
              <Link href="/account" className="text-link" style={{ fontSize: "13px" }}>
                My Account ↗
              </Link>
            </div>
          ) : (
            <p>
              Sign in before placing an order.{" "}
              <Link href="/login?returnTo=/checkout" className="text-link">
                Sign in ↗
              </Link>
            </p>
          )}
          {addresses.length > 0 && (
            <label>
              Use a saved address
              <select
                onChange={(e) => {
                  const address = addresses.find((a) => a.id === e.target.value)?.address || {};
                  setSelected(address);
                  setWhere((w) => ({ ...w, state: matchState(address.state || ""), pin: address.pin || "" }));
                }}
              >
                <option value="">Enter a new address</option>
                {addresses.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="form-grid">
            {addressFields.map(([key, label]) => {
              const defaultVal =
                selected[key] ||
                (key === "name"
                  ? profile?.display_name || ""
                  : key === "phone"
                    ? profile?.phone || ""
                    : "");
              if (key === "state") {
                return (
                  <label key={key}>
                    {label}
                    <select key={`${key}-${defaultVal}`} name={key} defaultValue={matchState(defaultVal)} required>
                      <option value="">Choose your state</option>
                      {INDIA_STATES.map((name) => (
                        <option key={name} value={name}>{name}</option>
                      ))}
                    </select>
                  </label>
                );
              }
              return (
                <label key={key}>
                  {label}
                  <input
                    key={`${key}-${defaultVal}`}
                    name={key}
                    defaultValue={defaultVal}
                    required={key !== "line2"}
                    maxLength={key === "pin" ? 6 : key === "phone" ? 20 : 180}
                    autoComplete={
                      key === "name"
                        ? "name"
                        : key === "phone"
                          ? "tel"
                          : key === "pin"
                            ? "postal-code"
                            : "off"
                    }
                  />
                </label>
              );
            })}
          </div>
          <label>
            Coupon code (optional)
            <input name="coupon" maxLength={40} />
          </label>
          <fieldset>
            <legend>How would you like to order?</legend>
            {s.checkout_mode !== "online_only" && (
              <label className="check">
                <input
                  type="radio"
                  name="channel"
                  checked={channel === "whatsapp"}
                  onChange={() => setChannel("whatsapp")}
                />
                WhatsApp order · staff check your payment
              </label>
            )}
            {s.checkout_mode !== "whatsapp_only" && (
              <label className="check">
                <input
                  type="radio"
                  name="channel"
                  checked={channel !== "whatsapp"}
                  onChange={() =>
                    setChannel(
                      s.online_method === "manual_upi" ? "upi" : "razorpay",
                    )
                  }
                />
                {s.online_method === "manual_upi"
                  ? "UPI · staff check your payment"
                  : "UPI · secure online payment"}
              </label>
            )}
          </fieldset>
          {channel === "whatsapp" && (
            <label className="check">
              <input required type="checkbox" name="consent" />I agree to share
              my order and delivery details with the store on WhatsApp. I will
              press Send in WhatsApp.
            </label>
          )}
          <div className="checkout-summary">
            {cart.map((l) => {
              const p = products.find((p) => p.id === l.product_id);
              return (
                <p key={`${l.product_id}-${l.colour_id}`}>
                  {p?.name || "Unavailable saree"}{l.colour ? ` (${l.colour})` : ""} × {l.quantity}{" "}
                  <b>{p ? money(unitPrice(p) * l.quantity) : "Unavailable"}</b>
                </p>
              );
            })}
          </div>
          <div aria-live="polite" style={{ border: "1px solid #EAD5C0", borderRadius: 12, padding: "14px 16px", background: "#FFFDF9", display: "grid", gap: 6 }}>
            {quote ? (
              <>
                <Total label={`Sarees (${quote.quantity})`} value={money(quote.subtotal_paise)} />
                {quote.discount_paise > 0 && <Total label="Offer discount" value={`− ${money(quote.discount_paise)}`} />}
                <Total label={`Delivery to ${where.state}${quote.courier ? ` · ${quote.courier}` : ""}`} value={quote.shipping_paise ? money(quote.shipping_paise) : "Free"} />
                {quote.tax_paise > 0 && <Total label="Tax" value={money(quote.tax_paise)} />}
                <Total strong label="Total to pay" value={money(quote.total_paise)} />
                {quote.shipping_paise > 0 && quote.free_above_paise > 0 && (
                  <small className="subtle">Free delivery for orders above {money(quote.free_above_paise)}.</small>
                )}
                {!quote.coupon_ok && <small style={{ color: "#B42318" }}>That coupon does not apply to this order.</small>}
              </>
            ) : (
              <span className="subtle">
                {quoteNote || (!profile ? "Sign in to see the delivery charge." : !where.state ? "Choose your state to see the delivery charge and total." : "Working out delivery…")}
              </span>
            )}
          </div>
          <p className="subtle">
            Saving an order does not take payment. The next screen shows the same total to pay.
          </p>
          {checkoutError && (
            <div
              role="alert"
              style={{
                padding: "10px 14px",
                borderRadius: 8,
                background: "#FEE2E2",
                border: "1px solid #FCA5A5",
                color: "#991B1B",
                fontSize: 13.5,
                fontWeight: 600,
              }}
            >
              {checkoutError}
            </div>
          )}
          <button className="button" disabled={busy}>
            {busy ? "Saving order…" : "Save order & view final total ↗"}
          </button>
        </form>
      )}
    </section>
  );
}
type Quote = { quantity: number; subtotal_paise: number; discount_paise: number; shipping_paise: number; tax_paise: number; total_paise: number; courier: string; free_above_paise: number; coupon_ok: boolean };

function Total({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: strong ? 18 : 14, fontWeight: strong ? 800 : 500, borderTop: strong ? "1px solid #EAD5C0" : "none", paddingTop: strong ? 8 : 0 }}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

type BulkPick = { id: string; colour: string; quantity: number };

export function Bulk({ settings: s, products = [] }: { settings: Settings; products?: Product[] }) {
  const { notice, cart } = useShop();
  const [busy, setBusy] = useState(false);
  const [picks, setPicks] = useState<BulkPick[]>([]);
  const [total, setTotal] = useState(String(s.bulk_min_quantity));
  // Start with the saree the customer came from, or what is already in their bag.
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || !products.length) return;
    const q = new URLSearchParams(window.location.search);
    const from = products.find((p) => p.slug === q.get("saree"));
    const start: BulkPick[] = from
      ? [{ id: from.id, colour: q.get("colour") || "", quantity: s.bulk_min_quantity }]
      : cart.filter((l) => products.some((p) => p.id === l.product_id)).map((l) => ({ id: l.product_id, colour: l.colour, quantity: l.quantity }));
    if (!start.length) return;
    seeded.current = true;
    setPicks(start);
  }, [products, cart, s.bulk_min_quantity]);
  useEffect(() => {
    if (picks.length) setTotal(String(picks.reduce((n, x) => n + (x.quantity || 0), 0)));
  }, [picks]);
  const lines = picks
    .map((x) => {
      const p = products.find((y) => y.id === x.id);
      return p ? `• ${p.name} (${p.sku})${x.colour ? `, ${x.colour}` : ""} × ${x.quantity}` : "";
    })
    .filter(Boolean);
  const change = (i: number, patch: Partial<BulkPick>) => setPicks((all) => all.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <section className="section narrow">
      <span className="eyebrow">More sarees. More happy moments.</span>
      <h1>Bulk purchase.</h1>
      <p>
        For weddings, gifts, shops and large orders. Ask us about{" "}
        {s.bulk_min_quantity} or more sarees.
      </p>
      {s.bulk_phone && (
        <a className="button" href={`tel:${s.bulk_phone}`}>
          Call {s.bulk_phone} ↗
        </a>
      )}
      <form
        className="form-panel"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const note = String(f.get("message") || "").trim();
          const message = [lines.length ? `Sarees asked for:\n${lines.join("\n")}` : "", note].filter(Boolean).join("\n\n");
          if (!message) {
            notice("Choose a saree or tell us what you need.");
            return;
          }
          setBusy(true);
          try {
            const r = await api<{
              message: string;
            }>("/api/account/bulk", {
              name: f.get("name"),
              phone: f.get("phone"),
              quantity: Number(f.get("quantity")),
              message: message.slice(0, 2000),
            });
            notice(r.message);
          } catch (error) {
            notice((error as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <p>Sign in to send an inquiry, or call us.</p>
        <label>
          Your name
          <input name="name" required maxLength={80} />
        </label>
        <label>
          Phone number
          <input name="phone" required maxLength={20} />
        </label>
        {products.length > 0 && (
          <fieldset style={{ border: "1px solid #EAD5C0", borderRadius: 14, padding: 14, display: "grid", gap: 10 }}>
            <legend>Which sarees?</legend>
            {picks.map((x, i) => (
              <div key={`${x.id}-${i}`} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ flex: "1 1 180px" }}>
                  {products.find((p) => p.id === x.id)?.name}
                  {x.colour ? ` · ${x.colour}` : ""}
                </span>
                <input type="number" min={1} max={100000} value={x.quantity || ""} aria-label="Quantity" style={{ width: 96 }} onChange={(e) => change(i, { quantity: Number(e.target.value) })} />
                <button type="button" className="text-link" onClick={() => setPicks((all) => all.filter((_, j) => j !== i))}>Remove</button>
              </div>
            ))}
            <select
              value=""
              aria-label="Add a saree"
              onChange={(e) => {
                if (e.target.value && picks.length < 20) setPicks((all) => [...all, { id: e.target.value, colour: "", quantity: 1 }]);
              }}
            >
              <option value="">＋ Add a saree…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
              ))}
            </select>
          </fieldset>
        )}
        <label>
          Number of sarees
          <input name="quantity" type="number" required min={1} max={100000} value={total} onChange={(e) => setTotal(e.target.value)} />
        </label>
        <label>
          {picks.length ? "Anything else? (optional)" : "What do you need?"}
          <textarea name="message" required={!picks.length} maxLength={1200} />
        </label>
        <button disabled={busy} className="button">
          Send inquiry ↗
        </button>
      </form>
    </section>
  );
}
