import type { Metadata } from "next";
import { ReactNode } from "react";
import { headers } from "next/headers";
import Link from "next/link";
import { defaultSettings, getStore } from "@/lib/store";
import { identity } from "@/lib/server";
import { Profile } from "@/lib/core";
import {StoreSync} from "@/components/store-sync";
import { Nav } from "@/components/nav";
import { Footer } from "@/components/footer";
import { ShopProvider } from "@/components/shop-context";
import { Inter, Fraunces } from "next/font/google";
import "./globals.css";
import "./erp-ui.css";
import "./banners.css";
const uiFont = Inter({ subsets: ["latin"], variable: "--font-ui", display: "swap" });
const displayFont = Fraunces({ subsets: ["latin"], variable: "--font-display", display: "swap", weight: ["500", "600", "700"] });
export const metadata: Metadata = {
  title: {
    default: "மகரந்தம் சில்க்ஸ் | Sarees for every occasion",
    template: "%s | மகரந்தம் சில்க்ஸ்",
  },
  description:
    "Shop silk, bridal, cotton, soft silk, Banarasi, organza and more at மகரந்தம் சில்க்ஸ்.",
};
export const dynamic = "force-dynamic";
export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const h = await headers();
  const pathname = h.get("x-pathname") || "";
  const isAdminRoute = pathname.startsWith("/admin");

  let settings = defaultSettings;
  let mainCategoryNames: string[] = [];
  let initialProfile: Profile | null = null;

  if (!isAdminRoute) {
    const [{ settings: storeSettings, products, categories: dbCategories }, session] = await Promise.all([
      getStore(),
      identity().catch(() => null),
    ]);
    settings = storeSettings;
    mainCategoryNames = [
      ...new Set([
        ...dbCategories.filter((c) => !c.parent_id).map((c) => c.name),
        ...products.map((p) => p.category),
      ]),
    ];
    initialProfile = session?.profile ?? null;
  }

  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${uiFont.variable} ${displayFont.variable}`}>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <ShopProvider><StoreSync/>
          <Nav
            settings={settings}
            categories={mainCategoryNames}
            initialProfile={initialProfile}
          />
          <main id="main">{children}</main>
          <Footer settings={settings} />
        </ShopProvider>
      </body>
    </html>
  );
}
