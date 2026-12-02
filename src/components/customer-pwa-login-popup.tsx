"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CUSTOMER_LOGIN_PWA_POPUP_KEY,
  clearCustomerLoginPwaPopup,
  detectPwaDeviceSnapshot,
  usePwaInstallState,
} from "@/lib/pwa-client";

const BLOCKED_PREFIXES = ["/admin", "/login", "/mfa", "/reset-password", "/install"];
const POPUP_DELAY_MS = 10_000;
const VISIT_PWA_POPUP_STARTED_KEY = "ms_pwa_visit_started_at";
const VISIT_PWA_POPUP_DONE_KEY = "ms_pwa_visit_done";
const SNOOZE_KEY = "ms_pwa_popup_snooze_until";
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

/** True when the app is installed / running as the app, or the visitor said "not now" recently. */
function suppressed(): boolean {
  try {
    const snap = detectPwaDeviceSnapshot();
    if (snap.isStandalone || snap.installedOnThisDevice) return true;
    return Number(localStorage.getItem(SNOOZE_KEY) || 0) > Date.now();
  } catch {
    return false;
  }
}

export function CustomerPwaLoginPopup() {
  const pathname = usePathname() || "";
  const [open, setOpen] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const {
    snap,
    installing,
    feedback,
    triggerNativeInstall,
  } = usePwaInstallState();

  const isRestrictedRoute = BLOCKED_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix),
  );

  function clearScheduledTimer() {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  function skipForNow() {
    clearScheduledTimer();
    clearCustomerLoginPwaPopup();
    try {
      sessionStorage.setItem(VISIT_PWA_POPUP_DONE_KEY, "1");
      sessionStorage.removeItem(VISIT_PWA_POPUP_STARTED_KEY);
      localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_MS));
    } catch {}
    setOpen(false);
  }

  useEffect(() => {
    if (typeof window === "undefined" || isRestrictedRoute) {
      clearScheduledTimer();
      setOpen(false);
      return;
    }

    function schedulePopup() {
      if (suppressed()) return;
      const params = new URLSearchParams(window.location.search);
      if (params.get("pwa_login") === "1") {
        try {
          sessionStorage.setItem(CUSTOMER_LOGIN_PWA_POPUP_KEY, String(Date.now()));
        } catch {}
        params.delete("pwa_login");
        const nextQs = params.toString();
        const nextUrl = `${window.location.pathname}${nextQs ? `?${nextQs}` : ""}${window.location.hash}`;
        window.history.replaceState({}, "", nextUrl);
      }

      let rawLoginTs: string | null = null;
      let visitDone = false;
      let rawVisitTs: string | null = null;
      try {
        rawLoginTs = sessionStorage.getItem(CUSTOMER_LOGIN_PWA_POPUP_KEY);
        visitDone = sessionStorage.getItem(VISIT_PWA_POPUP_DONE_KEY) === "1";
        rawVisitTs = sessionStorage.getItem(VISIT_PWA_POPUP_STARTED_KEY);
      } catch {}

      if (rawLoginTs) {
        const loginAt = Number(rawLoginTs);
        const elapsed = Number.isFinite(loginAt) && loginAt > 0 ? Math.max(0, Date.now() - loginAt) : 0;
        const remaining = Math.max(0, POPUP_DELAY_MS - elapsed);

        // Prevent duplicate timers across route navigations within the 10s window
        clearScheduledTimer();
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          try {
            if (!sessionStorage.getItem(CUSTOMER_LOGIN_PWA_POPUP_KEY)) return;
            sessionStorage.removeItem(CUSTOMER_LOGIN_PWA_POPUP_KEY);
            sessionStorage.setItem(VISIT_PWA_POPUP_DONE_KEY, "1");
          } catch {}
          if (!suppressed()) setOpen(true);
        }, remaining);
        return;
      }

      if (!visitDone) {
        let visitAt = Number(rawVisitTs);
        if (!Number.isFinite(visitAt) || visitAt <= 0) {
          visitAt = Date.now();
          try {
            sessionStorage.setItem(VISIT_PWA_POPUP_STARTED_KEY, String(visitAt));
          } catch {}
        }
        const elapsed = Math.max(0, Date.now() - visitAt);
        const remaining = Math.max(0, POPUP_DELAY_MS - elapsed);

        clearScheduledTimer();
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          try {
            if (sessionStorage.getItem(VISIT_PWA_POPUP_DONE_KEY) === "1") return;
            sessionStorage.setItem(VISIT_PWA_POPUP_DONE_KEY, "1");
            sessionStorage.removeItem(VISIT_PWA_POPUP_STARTED_KEY);
          } catch {}
          if (!suppressed()) setOpen(true);
        }, remaining);
      }
    }

    function handleLogout() {
      clearScheduledTimer();
      setOpen(false);
    }

    schedulePopup();
    window.addEventListener("ms-customer-login-success", schedulePopup);
    window.addEventListener("ms-customer-logout", handleLogout);
    return () => {
      clearScheduledTimer();
      window.removeEventListener(
        "ms-customer-login-success",
        schedulePopup,
      );
      window.removeEventListener("ms-customer-logout", handleLogout);
    };
  }, [isRestrictedRoute, pathname]);

  // Never nag once the app is installed or already running as the app.
  if (!open || isRestrictedRoute || !snap.ready || snap.isStandalone || snap.installedOnThisDevice) return null;
  // Only offer when the browser can really install, or on iPhone where it is a manual step.
  if (!snap.canPrompt && !snap.isIos) return null;

  return (
    <div className="ms-pwa-mini" role="dialog" aria-label="Install app">
      <img src="/icons/icon-192.png" alt="" width={40} height={40} />
      <strong>Install app</strong>
      {snap.canPrompt ? (
        <button type="button" className="ms-pwa-mini-go" disabled={installing} onClick={() => void triggerNativeInstall().then(skipForNow)}>
          {installing ? "…" : "Install"}
        </button>
      ) : (
        <span className="ms-pwa-mini-hint">Share → Add to Home Screen</span>
      )}
      <button type="button" className="ms-pwa-mini-x" onClick={skipForNow} aria-label="Not now">✕</button>
      {feedback && <span className="sr-only" role="status">{feedback}</span>}
    </div>
  );
}
