import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabasePublicKey, supabaseUrl } from "./lib/env";
function decodeJwtExp(token: string): number | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
    return typeof json?.exp === "number" ? json.exp : null;
  } catch {
    return null;
  }
}

function getAccessTokenFromCookies(cookies: Array<{ name: string; value: string }>): string | null {
  const authCookies = cookies.filter((c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"));
  if (!authCookies.length) return null;
  const base = authCookies.find((c) => c.name.endsWith("-auth-token"));
  let raw = base ? base.value : "";
  if (!raw) {
    raw = authCookies
      .filter((c) => /\.\d+$/.test(c.name))
      .sort((a, b) => Number(a.name.split(".").pop()) - Number(b.name.split(".").pop()))
      .map((c) => c.value)
      .join("");
  }
  if (!raw) return null;
  try {
    const decoded = raw.startsWith("base64-")
      ? Buffer.from(raw.slice(7), "base64").toString("utf8")
      : raw;
    const parsed = JSON.parse(decoded);
    if (typeof parsed?.access_token === "string") return parsed.access_token;
    if (Array.isArray(parsed) && typeof parsed[0] === "string") return parsed[0];
  } catch {
    if (raw.split(".").length === 3) return raw;
  }
  return null;
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", pathname);

  let response = NextResponse.next({ request: { headers: requestHeaders } });
  const url = supabaseUrl(), key = supabasePublicKey();
  if (!url || !key) return response;

  // Skip remote auth refresh on public/webhook/cron/auth endpoints
  if (
    pathname === "/api/store" ||
    pathname === "/api/checkout/quote" ||
    pathname.startsWith("/api/auth/") ||
    pathname.startsWith("/api/webhooks/") ||
    pathname.startsWith("/api/cron/")
  ) {
    return response;
  }

  // Fast path: if there are no Supabase auth cookies, skip remote network call in middleware
  const allCookies = request.cookies.getAll();
  const hasAuthCookies = allCookies.some(
    (c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"),
  );
  if (!hasAuthCookies) {
    return response;
  }

  // Only hit Supabase Auth to refresh if the JWT is missing, unreadable, or expiring within 90s
  const token = getAccessTokenFromCookies(allCookies);
  const exp = token ? decodeJwtExp(token) : null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (exp !== null && exp - nowSec > 90) {
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }

  const supabase = createServerClient(
    url,
    key,
    {
      cookieOptions: {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
      },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (items) => {
          for (const i of items) request.cookies.set(i.name, i.value);
          response = NextResponse.next({ request: { headers: requestHeaders } });
          for (const i of items)
            response.cookies.set(i.name, i.value, i.options);
        },
      },
    },
  );
  await supabase.auth.getUser();
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export const config = {
  matcher: [
    "/account/:path*",
    "/admin/:path*",
    "/api/:path*",
    "/mfa",
    "/reset-password",
  ],
};
