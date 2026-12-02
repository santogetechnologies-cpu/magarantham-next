"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CUSTOMER_LOGIN_PWA_POPUP_KEY,
  usePwaInstallState,
} from "@/lib/pwa-client";

const BLOCKED_PREFIXES = ["/admin", "/login", "/mfa", "/reset-password", "/install"];

export function CustomerPwaLoginPopup() {
  const pathname = usePathname() || "";
  const [open, setOpen] = useState(false);
  const {
    snap,
    installing,
    feedback,
    copied,
    triggerNativeInstall,
    copyMobileLink,
  } = usePwaInstallState();

  const isRestrictedRoute = BLOCKED_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix),
  );

  useEffect(() => {
    if (typeof window === "undefined" || isRestrictedRoute) {
      setOpen(false);
      return;
    }

    function checkAndConsumeTrigger() {
      let shouldOpen = false;
      try {
        if (sessionStorage.getItem(CUSTOMER_LOGIN_PWA_POPUP_KEY) === "1") {
          sessionStorage.removeItem(CUSTOMER_LOGIN_PWA_POPUP_KEY);
          shouldOpen = true;
        }
      } catch {}

      const params = new URLSearchParams(window.location.search);
      if (params.get("pwa_login") === "1") {
        shouldOpen = true;
        params.delete("pwa_login");
        const nextQs = params.toString();
        const nextUrl = `${window.location.pathname}${nextQs ? `?${nextQs}` : ""}${window.location.hash}`;
        window.history.replaceState({}, "", nextUrl);
      }

      if (shouldOpen) {
        setOpen(true);
      }
    }

    checkAndConsumeTrigger();
    window.addEventListener("ms-customer-login-success", checkAndConsumeTrigger);
    return () => {
      window.removeEventListener(
        "ms-customer-login-success",
        checkAndConsumeTrigger,
      );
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
      onClick={() => setOpen(false)}
    >
      <div className="ms-pwa-popup-card" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="ms-pwa-popup-close"
          onClick={() => setOpen(false)}
          aria-label="Close install popup"
        >
          ✕
        </button>

        <header className="ms-pwa-popup-head">
          <img src="/icons/icon-192.png" alt="Magarantham Silks logo" />
          <span className="ms-pwa-eyebrow">✦ MAGARANTHAM SILKS · APP</span>
          <h2 id="ms-pwa-popup-title">Install Magarantham App</h2>
          <p>
            Save Magarantham on your Laptop or Mobile for faster saree browsing,
            instant order tracking, and a full-screen app experience.
          </p>
        </header>

        {feedback && (
          <div className="ms-pwa-notice" role="status">
            {feedback}
          </div>
        )}

        <div className="ms-pwa-grid">
          {/* LEFT: LAPTOP / DESKTOP */}
          <article className={`ms-pwa-card ${desktopCurrent ? "is-current-device" : ""}`}>
            <div className="ms-pwa-card-top">
              <div className="ms-pwa-device-icon" aria-hidden="true">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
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
                  <p>
                    {snap.isStandalone
                      ? "You are using the installed Magarantham app."
                      : "Magarantham is installed on this laptop/desktop."}
                  </p>
                  <div className="ms-pwa-actions">
                    <Link
                      href="/"
                      className="ms-pwa-btn-primary"
                      onClick={() => setOpen(false)}
                    >
                      Open App →
                    </Link>
                  </div>
                </div>
              ) : snap.canPrompt ? (
                <div className="ms-pwa-state-box">
                  <strong>Install on this {snap.browserLabel}</strong>
                  <p>Launch Magarantham right from your desktop or taskbar.</p>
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
                  <strong>Install via {snap.browserLabel}</strong>
                  <ol className="ms-pwa-steps">
                    <li>Click the <b>Install</b> icon in the address bar.</li>
                    <li>Or open <b>⋮ Menu → Install page as app</b>.</li>
                  </ol>
                </div>
              )
            ) : (
              <div className="ms-pwa-state-box is-muted">
                <strong>For Laptop / Desktop</strong>
                <p>Open on Windows Chrome or Edge to install on your computer.</p>
              </div>
            )}
          </article>

          {/* RIGHT: MOBILE */}
          <article className={`ms-pwa-card ${mobileCurrent ? "is-current-device" : ""}`}>
            <div className="ms-pwa-card-top">
              <div className="ms-pwa-device-icon" aria-hidden="true">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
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
                  <p>
                    {snap.isStandalone
                      ? "Running in standalone mobile app mode."
                      : "Magarantham is installed on this mobile device."}
                  </p>
                  <div className="ms-pwa-actions">
                    <Link
                      href="/"
                      className="ms-pwa-btn-primary"
                      onClick={() => setOpen(false)}
                    >
                      Open App →
                    </Link>
                  </div>
                </div>
              ) : snap.isIos ? (
                <div className="ms-pwa-state-box">
                  <strong>iPhone / iPad Safari</strong>
                  <ol className="ms-pwa-steps">
                    <li>Tap the <b>Share</b> button in Safari.</li>
                    <li>Tap <b>Add to Home Screen</b> → <b>Add</b>.</li>
                  </ol>
                </div>
              ) : snap.canPrompt ? (
                <div className="ms-pwa-state-box">
                  <strong>Install on Android</strong>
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
                  <strong>Android Chrome</strong>
                  <ol className="ms-pwa-steps">
                    <li>Tap the <b>⋮ Menu</b> in Chrome.</li>
                    <li>Tap <b>Add to Home screen</b> / <b>Install app</b>.</li>
                  </ol>
                </div>
              )
            ) : (
              <div className="ms-pwa-state-box is-muted">
                <strong>For Android &amp; iPhone</strong>
                <p>Copy the link below to install independently on your phone.</p>
                <div className="ms-pwa-actions">
                  <button
                    type="button"
                    className="ms-pwa-btn-secondary"
                    onClick={() => void copyMobileLink()}
                  >
                    {copied ? "✓ Link Copied" : "Copy Mobile Link"}
                  </button>
                </div>
              </div>
            )}
          </article>
        </div>

        <div className="ms-pwa-popup-foot">
          <button
            type="button"
            className="ms-pwa-popup-skip"
            onClick={() => setOpen(false)}
          >
            Continue browsing website
          </button>
        </div>
      </div>
    </div>
  );
}
