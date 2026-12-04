import type { Metadata, Viewport } from "next";
import { ReactNode } from "react";
import { headers } from "next/headers";
import Link from "next/link";
import { defaultSettings, getStore } from "@/lib/store";
import { identity } from "@/lib/server";
import { Profile } from "@/lib/core";
import { StoreSync } from "@/components/store-sync";
import { PwaRegister } from "@/components/pwa-register";
import { CustomerPwaLoginPopup } from "@/components/customer-pwa-login-popup";
import { Nav } from "@/components/nav";
import { Footer } from "@/components/footer";
import { ShopProvider } from "@/components/shop-context";
import { SiteLoader } from "@/components/luxe/site-loader";
import { CinemaLayer } from "@/components/luxe/cinema-layer";
import { Inter, Fraunces } from "next/font/google";
import "./globals.css";
import "./erp-ui.css";
import "./admin-polish.css";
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
  applicationName: "Magarantham",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Magarantham",
  },
  other: {
    "apple-mobile-web-app-capable": "yes",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};
export const viewport: Viewport = {
  themeColor: "#850F32",
  width: "device-width",
  initialScale: 1,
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
        {!isAdminRoute && <SiteLoader />}
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <ShopProvider><CinemaLayer /><PwaRegister /><CustomerPwaLoginPopup /><StoreSync/>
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
