"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CUSTOMER_LOGIN_PWA_POPUP_KEY,
  clearCustomerLoginPwaPopup,
  usePwaInstallState,
} from "@/lib/pwa-client";

const BLOCKED_PREFIXES = ["/admin", "/login", "/mfa", "/reset-password", "/install"];
const POPUP_DELAY_MS = 10_000;
const VISIT_PWA_POPUP_STARTED_KEY = "ms_pwa_visit_started_at";
const VISIT_PWA_POPUP_DONE_KEY = "ms_pwa_visit_done";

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
          setOpen(true);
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
          setOpen(true);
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

  if (!open || isRestrictedRoute) return null;

  const desktopCurrent = snap.ready && !snap.isMobile;
  const mobileCurrent = snap.ready && snap.isMobile;

  return (
    <div
      className="ms-pwa-popup-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ms-pwa-popup-title"
      onClick={skipForNow}
    >
      <div className="ms-pwa-popup-card" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="ms-pwa-popup-close"
          onClick={skipForNow}
          aria-label="Skip for Now"
          title="Skip for Now"
        >
          ✕
        </button>

        <header className="ms-pwa-popup-head">
          <img src="/icons/icon-192.png" alt="Magarantham Silks logo" />
          <span className="ms-pwa-eyebrow">✦ MAGARANTHAM SILKS · APP</span>
          <h2 id="ms-pwa-popup-title">Install Magarantham App</h2>
          <p>
            Save Magarantham on your device for faster saree browsing and instant
            order tracking.
          </p>
        </header>

        {feedback && (
          <div className="ms-pwa-notice" role="status">
            {feedback}
          </div>
        )}

        <div className="ms-pwa-grid">
          {/* CARD 1: LAPTOP / DESKTOP */}
          <article className={`ms-pwa-card ${desktopCurrent ? "is-current-device" : ""}`}>
            <div className="ms-pwa-card-top">
              <div className="ms-pwa-device-icon" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="12" rx="2" />
                  <path d="M2 20h20" />
                </svg>
              </div>
              <div>
                <span className="ms-pwa-card-kicker">CHROME &amp; EDGE</span>
                <h3>Laptop / Desktop</h3>
              </div>
              <span
                className={`ms-pwa-status-pill ${
                  !desktopCurrent
                    ? "neutral"
                    : snap.installedOnThisDevice
                      ? "installed"
                      : snap.canPrompt
                        ? "ready"
                        : "manual"
                }`}
              >
                {!desktopCurrent
                  ? "Other Device"
                  : snap.installedOnThisDevice
                    ? "Already Installed"
                    : snap.canPrompt
                      ? "Ready"
                      : "Manual"}
              </span>
            </div>

            {desktopCurrent ? (
              snap.installedOnThisDevice ? (
                <div className="ms-pwa-state-box is-success">
                  <strong>✓ Already Installed</strong>
                  <div className="ms-pwa-actions">
                    <Link
                      href="/"
                      className="ms-pwa-btn-primary"
                      onClick={skipForNow}
                    >
                      Open App →
                    </Link>
                  </div>
                </div>
              ) : snap.canPrompt ? (
                <div className="ms-pwa-state-box">
                  <p>Install via {snap.browserLabel} for desktop access.</p>
                  <div className="ms-pwa-actions">
                    <button
                      type="button"
                      className="ms-pwa-btn-primary"
                      disabled={installing}
                      onClick={() => void triggerNativeInstall()}
                    >
                      {installing ? "Opening Installer…" : "Install App"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="ms-pwa-state-box">
                  <ol className="ms-pwa-steps">
                    <li>Click the <b>Install</b> icon in the address bar, or open <b>⋮ Menu → Install page as app</b>.</li>
                  </ol>
                </div>
              )
            ) : (
              <div className="ms-pwa-state-box is-muted">
                <p>Open on Windows Chrome or Edge to install on your laptop.</p>
              </div>
            )}
          </article>

          {/* CARD 2: MOBILE */}
          <article className={`ms-pwa-card ${mobileCurrent ? "is-current-device" : ""}`}>
            <div className="ms-pwa-card-top">
              <div className="ms-pwa-device-icon" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="6" y="2" width="12" height="20" rx="2.5" />
                  <path d="M11 18h2" />
                </svg>
              </div>
              <div>
                <span className="ms-pwa-card-kicker">ANDROID &amp; IPHONE</span>
                <h3>Mobile</h3>
              </div>
              <span
                className={`ms-pwa-status-pill ${
                  !mobileCurrent
                    ? "neutral"
                    : snap.installedOnThisDevice
                      ? "installed"
                      : snap.isIos
                        ? "ios"
                        : snap.canPrompt
                          ? "ready"
                          : "manual"
                }`}
              >
                {!mobileCurrent
                  ? "Other Device"
                  : snap.installedOnThisDevice
                    ? "Already Installed"
                    : snap.isIos
                      ? "Safari Steps"
                      : snap.canPrompt
                        ? "Ready"
                        : "Chrome Steps"}
              </span>
            </div>

            {mobileCurrent ? (
              snap.installedOnThisDevice ? (
                <div className="ms-pwa-state-box is-success">
                  <strong>✓ Already Installed</strong>
                  <div className="ms-pwa-actions">
                    <Link
                      href="/"
                      className="ms-pwa-btn-primary"
                      onClick={skipForNow}
                    >
                      Open App →
                    </Link>
                  </div>
                </div>
              ) : snap.isIos ? (
                <div className="ms-pwa-state-box">
                  <ol className="ms-pwa-steps">
                    <li>Tap <b>Share</b> in Safari → <b>Add to Home Screen</b> → <b>Add</b>.</li>
                  </ol>
                </div>
              ) : snap.canPrompt ? (
                <div className="ms-pwa-state-box">
                  <p>Add Magarantham to your mobile home screen.</p>
                  <div className="ms-pwa-actions">
                    <button
                      type="button"
                      className="ms-pwa-btn-primary"
                      disabled={installing}
                      onClick={() => void triggerNativeInstall()}
                    >
                      {installing ? "Installing…" : "Install App"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="ms-pwa-state-box">
                  <ol className="ms-pwa-steps">
                    <li>Tap <b>⋮ Menu</b> in Chrome → <b>Add to Home screen</b> / <b>Install app</b>.</li>
                  </ol>
                </div>
              )
            ) : (
              <div className="ms-pwa-state-box">
                <p>Install on Android Chrome or iPhone Safari for mobile access.</p>
                <div className="ms-pwa-actions">
                  {snap.canPrompt ? (
                    <button
                      type="button"
                      className="ms-pwa-btn-primary"
                      disabled={installing}
                      onClick={() => void triggerNativeInstall()}
                    >
                      {installing ? "Opening Installer…" : "Install App"}
                    </button>
                  ) : (
                    <Link
                      href="/install"
                      className="ms-pwa-btn-primary"
                      onClick={skipForNow}
                    >
                      Install App
                    </Link>
                  )}
                </div>
              </div>
            )}
          </article>
        </div>

        <div className="ms-pwa-popup-foot">
          <button
            type="button"
            className="ms-pwa-popup-skip-btn"
            onClick={skipForNow}
          >
            Skip for Now
          </button>
        </div>
      </div>
    </div>
  );
}
