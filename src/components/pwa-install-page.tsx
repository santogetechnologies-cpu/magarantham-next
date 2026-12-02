"use client";

import React from "react";
import Link from "next/link";
import { usePwaInstallState } from "@/lib/pwa-client";

export function PwaInstallPage({ inAdmin = false }: { inAdmin?: boolean }) {
  const {
    snap,
    installing,
    feedback,
    copied,
    triggerNativeInstall,
    copyMobileLink,
  } = usePwaInstallState();

  const desktopCurrent = snap.ready && !snap.isMobile;
  const mobileCurrent = snap.ready && snap.isMobile;
  const openHref = inAdmin ? "/admin" : "/";

  return (
    <div className={`ms-pwa-page ${inAdmin ? "is-admin" : "is-public"}`}>
      <section className="ms-pwa-hero">
        <div className="ms-pwa-hero-copy">
          <span className="ms-pwa-eyebrow">✦ MAGARANTHAM · PROGRESSIVE WEB APP</span>
          <h1>Install Magarantham App</h1>
          <p>
            Install Magarantham on your Laptop/Desktop or Mobile for instant
            one-tap launch and a clean full-screen experience. Each device
            tracks its own installation state independently.
          </p>
        </div>
        <div className="ms-pwa-hero-badge">
          <img src="/icons/icon-192.png" alt="Magarantham App Icon" />
          <div>
            <strong>Magarantham</strong>
            <small>
              {snap.ready
                ? `Current device: ${snap.isMobile ? (snap.isIos ? "iPhone / iPad" : "Android Mobile") : "Laptop / Desktop"} · ${snap.browserLabel}`
                : "Detecting device capabilities…"}
            </small>
          </div>
        </div>
      </section>

      {!snap.isSecure && snap.ready && (
        <div className="ms-pwa-alert" role="alert">
          <strong>HTTPS Required for Mobile/Remote Installation:</strong> Browsers
          only allow PWA installation over <code>https://</code> or{" "}
          <code>localhost</code>. Open your live HTTPS site URL to install on
          remote devices.
        </div>
      )}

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
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="12" rx="2" />
                <path d="M2 20h20" />
              </svg>
            </div>
            <div>
              <span className="ms-pwa-card-kicker">WINDOWS CHROME &amp; EDGE</span>
              <h2>Laptop / Desktop</h2>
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
                    ? "Ready to Install"
                    : "Browser Menu"}
            </span>
          </div>

          <p className="ms-pwa-card-desc">
            Run Magarantham in its own desktop window with taskbar pinning.
          </p>

          {desktopCurrent ? (
            snap.installedOnThisDevice ? (
              <div className="ms-pwa-state-box is-success">
                <strong>✓ Already Installed on this Laptop / Desktop</strong>
                <p>
                  {snap.isStandalone
                    ? "You are currently running inside the installed desktop app."
                    : "Magarantham is installed on this computer."}
                </p>
                <div className="ms-pwa-actions">
                  <Link href={openHref} className="ms-pwa-btn-primary">
                    Open App →
                  </Link>
                </div>
              </div>
            ) : snap.canPrompt ? (
              <div className="ms-pwa-state-box">
                <strong>Native Desktop Installation Available</strong>
                <p>
                  Click below to install Magarantham using {snap.browserLabel}.
                </p>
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
                  <li>
                    Look for the <b>Install</b> icon on the right side of the
                    address bar.
                  </li>
                  <li>
                    Or click <b>⋮ Menu → Cast, save, and share → Install page as app</b>{" "}
                    (in Edge: <b>Apps → Install this site as an app</b>).
                  </li>
                </ol>
                <div className="ms-pwa-actions">
                  <Link href={openHref} className="ms-pwa-btn-secondary">
                    Open App
                  </Link>
                </div>
              </div>
            )
          ) : (
            <div className="ms-pwa-state-box is-muted">
              <strong>Open on your Laptop / Desktop</strong>
              <p>
                Laptop status is tracked separately on each computer. Open{" "}
                <code>{snap.originUrl || ""}/install</code> in Windows Chrome or
                Edge to install on your laptop.
              </p>
            </div>
          )}
        </article>

        {/* CARD 2: MOBILE (ANDROID & IPHONE) */}
        <article className={`ms-pwa-card ${mobileCurrent ? "is-current-device" : ""}`}>
          <div className="ms-pwa-card-top">
            <div className="ms-pwa-device-icon" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="6" y="2" width="12" height="20" rx="2.5" />
                <path d="M11 18h2" />
              </svg>
            </div>
            <div>
              <span className="ms-pwa-card-kicker">ANDROID CHROME &amp; IPHONE SAFARI</span>
              <h2>Mobile</h2>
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
                    ? "Safari Instructions"
                    : snap.canPrompt
                      ? "Ready to Install"
                      : "Chrome Menu"}
            </span>
          </div>

          <p className="ms-pwa-card-desc">
            Add Magarantham to your phone home screen for one-tap shopping and
            orders.
          </p>

          {mobileCurrent ? (
            snap.installedOnThisDevice ? (
              <div className="ms-pwa-state-box is-success">
                <strong>✓ Already Installed on this Mobile Device</strong>
                <p>
                  {snap.isStandalone
                    ? "Running in standalone mobile app mode."
                    : "Magarantham is installed on this phone."}
                </p>
                <div className="ms-pwa-actions">
                  <Link href={openHref} className="ms-pwa-btn-primary">
                    Open App →
                  </Link>
                </div>
              </div>
            ) : snap.isIos ? (
              <div className="ms-pwa-state-box">
                <strong>iPhone / iPad Safari Installation</strong>
                <ol className="ms-pwa-steps">
                  <li>
                    Make sure this page is open in <b>Safari</b>.
                  </li>
                  <li>
                    Tap the <b>Share</b> button (square with upward arrow).
                  </li>
                  <li>
                    Tap <b>Add to Home Screen</b>, then tap <b>Add</b>.
                  </li>
                </ol>
              </div>
            ) : snap.canPrompt ? (
              <div className="ms-pwa-state-box">
                <strong>Android Installation Ready</strong>
                <p>
                  Tap below to add Magarantham directly to your Android home
                  screen.
                </p>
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
                <strong>Android Chrome Manual Install</strong>
                <ol className="ms-pwa-steps">
                  <li>
                    Tap the <b>⋮ Menu</b> in the top-right corner of Chrome.
                  </li>
                  <li>
                    Tap <b>Add to Home screen</b> or <b>Install app</b>.
                  </li>
                </ol>
                <div className="ms-pwa-actions">
                  <Link href={openHref} className="ms-pwa-btn-secondary">
                    Open App
                  </Link>
                </div>
              </div>
            )
          ) : (
            <div className="ms-pwa-state-box is-muted">
              <strong>Install Independently on Your Phone</strong>
              <p>
                Installing on your laptop does not mark mobile as installed.
                Copy this link and open it in Android Chrome or iPhone Safari:
              </p>
              <div className="ms-pwa-actions">
                <button
                  type="button"
                  className="ms-pwa-btn-secondary"
                  onClick={() => void copyMobileLink()}
                >
                  {copied ? "✓ Link Copied" : "Copy Mobile Install Link"}
                </button>
              </div>
            </div>
          )}
        </article>
      </div>

      <section className="ms-pwa-footer-links" aria-label="Quick app launch links">
        <div>
          <strong>App Launch Destinations</strong>
          <span>Admin ERP and customer storefront remain accessible separately.</span>
        </div>
        <div className="ms-pwa-actions">
          {inAdmin && (
            <>
              <Link href="/admin" className="ms-pwa-btn-secondary">
                Open Admin ERP
              </Link>
              <Link href="/admin/pos" className="ms-pwa-btn-secondary">
                Open POS Billing
              </Link>
            </>
          )}
          <Link href="/" className="ms-pwa-btn-secondary">
            Open Customer Storefront
          </Link>
        </div>
      </section>
    </div>
  );
}
