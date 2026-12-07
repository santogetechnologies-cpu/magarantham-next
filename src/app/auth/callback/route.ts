import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { authClient, service } from "@/lib/server";
import { safeReturn } from "@/lib/core";
import { resendApiKey } from "@/lib/env";
import { ensureCustomerCode, sendAndTrackCustomerWelcomeEmail } from "@/lib/customer-accounts";
export async function GET(req: Request) {
  const u = new URL(req.url);
  const base = process.env.NEXT_PUBLIC_SITE_URL || u.origin;
  try {
    const auth = await authClient();
    let error: unknown;
    const code = u.searchParams.get("code"),
      hash = u.searchParams.get("token_hash"),
      type = u.searchParams.get("type");
    if (code) {
      const res = await auth.auth.exchangeCodeForSession(code);
      error = res.error;
      // Ensure OAuth users (e.g. Google) always receive customer role, never superadmin
      const user = res.data?.user;
      if (!error && user && !user.app_metadata?.store_role) {
        try {
          await service().auth.admin.updateUserById(user.id, {
            app_metadata: { store_role: "customer" },
          });
        } catch {}
        if (user.email && resendApiKey()) {
          try {
            const customerCode = await ensureCustomerCode(user.id);
            const displayName = String(
              user.user_metadata?.name ||
                user.user_metadata?.full_name ||
                user.email.split("@")[0] ||
                "Valued Customer",
            );
            await sendAndTrackCustomerWelcomeEmail({
              userId: user.id,
              email: user.email,
              customerName: displayName,
              customerCode,
              includePasswordSetup: false,
              fallbackOrigin: u.origin,
              idempotencyKey: `welcome-oauth:${user.id}`,
            });
          } catch {}
        }
      }
    } else if (
      hash &&
      ["signup", "recovery", "email", "invite"].includes(type || "")
    )
      ({ error } = await auth.auth.verifyOtp({
        token_hash: hash,
        type: type as EmailOtpType,
      }));
    else error = true;
    const nextDest = safeReturn(u.searchParams.get("next"));
    const isRecovery = type === "recovery" || nextDest === "/reset-password";
    if (error) {
      return NextResponse.redirect(
        new URL(
          isRecovery ? "/reset-password?error=invalid_or_expired" : "/login?error=confirmation",
          base,
        ),
      );
    }
    const dest = new URL(nextDest, base);
    if (code && !dest.pathname.startsWith("/admin")) {
      dest.searchParams.set("pwa_login", "1");
    }
    return NextResponse.redirect(dest);
  } catch {
    return NextResponse.redirect(new URL("/login?error=setup", base));
  }
}
