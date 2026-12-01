"use client";
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";

const FOCUS_REFRESH_COOLDOWN_MS = 120_000;

export function StoreSync() {
  const router = useRouter();
  const pathname = usePathname();
  const lastSyncRef = useRef<number>(Date.now());

  useEffect(() => {
    // ERP/admin pages manage their own fetches and mutations directly.
    if (pathname?.startsWith("/admin")) return;

    function sync() {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastSyncRef.current < FOCUS_REFRESH_COOLDOWN_MS) return;
      lastSyncRef.current = now;
      router.refresh();
    }

    window.addEventListener("focus", sync);
    return () => {
      window.removeEventListener("focus", sync);
    };
  }, [router, pathname]);

  return null;
}
