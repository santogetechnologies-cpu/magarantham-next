"use client";

import { useEffect, useState } from "react";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt(): Promise<void>;
}

declare global {
  interface Window {
    __msDeferredPwaPrompt?: BeforeInstallPromptEvent | null;
    __msPwaAppInstalled?: boolean;
  }
}

export const DEVICE_INSTALLED_STORAGE_KEY = "ms_pwa_installed_this_device_v1";
export const ADMIN_TAB_SESSION_KEY = "ms_admin_tab_session";
export const ADMIN_PWA_SESSION_KEY = "ms_admin_pwa_session";
export const CUSTOMER_LOGIN_PWA_POPUP_KEY = "ms_show_pwa_login_popup";

export type PwaDeviceSnapshot = {
  ready: boolean;
  isMobile: boolean;
  isIos: boolean;
  isAndroid: boolean;
  browserLabel: string;
  isStandalone: boolean;
  isSecure: boolean;
  installedOnThisDevice: boolean;
  canPrompt: boolean;
  originUrl: string;
};

export function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    window.matchMedia?.("(display-mode: window-controls-overlay)")?.matches ||
    nav.standalone === true
  );
}

const SERVER_SNAPSHOT: PwaDeviceSnapshot = {
  ready: false,
  isMobile: false,
  isIos: false,
  isAndroid: false,
  browserLabel: "Browser",
  isStandalone: false,
  isSecure: true,
  installedOnThisDevice: false,
  canPrompt: false,
  originUrl: "",
};

export function detectPwaDeviceSnapshot(): PwaDeviceSnapshot {
  if (typeof window === "undefined") {
    return SERVER_SNAPSHOT;
  }

  const ua = navigator.userAgent || "";
  const navUad = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  const isIos =
    /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isMobile = Boolean(navUad?.mobile) || isIos || isAndroid || /Mobile/i.test(ua);

  const browserLabel = /Edg\//i.test(ua)
    ? "Microsoft Edge"
    : /CriOS|Chrome\//i.test(ua) && !/OPR\//i.test(ua)
      ? "Google Chrome"
      : /Safari\//i.test(ua) && !/Chrome|CriOS|FxiOS/i.test(ua)
        ? "Safari"
        : "Browser";

  const standalone = isStandalonePwa();
  const promptEvt = window.__msDeferredPwaPrompt || null;
  let storedInstalled = false;
  try {
    storedInstalled = localStorage.getItem(DEVICE_INSTALLED_STORAGE_KEY) === "1";
  } catch {}

  const installedOnThisDevice =
    standalone || Boolean(window.__msPwaAppInstalled) || (storedInstalled && !promptEvt);

  return {
    ready: true,
    isMobile,
    isIos,
    isAndroid,
    browserLabel,
    isStandalone: standalone,
    isSecure: window.isSecureContext,
    installedOnThisDevice,
    canPrompt: Boolean(promptEvt) && !standalone,
    originUrl: window.location.origin,
  };
}

export function usePwaInstallState() {
  const [snap, setSnap] = useState<PwaDeviceSnapshot>(SERVER_SNAPSHOT);
  const [installing, setInstalling] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const sync = () => setSnap(detectPwaDeviceSnapshot());
    sync();

    const navRel = navigator as Navigator & {
      getInstalledRelatedApps?: () => Promise<Array<{ platform: string; url?: string }>>;
    };
    if (typeof navRel.getInstalledRelatedApps === "function") {
      navRel
        .getInstalledRelatedApps()
        .then((apps) => {
          if (Array.isArray(apps) && apps.length > 0) {
            window.__msPwaAppInstalled = true;
            try {
              localStorage.setItem(DEVICE_INSTALLED_STORAGE_KEY, "1");
            } catch {}
            sync();
          }
        })
        .catch(() => {});
    }

    const mq = window.matchMedia?.("(display-mode: standalone)");
    mq?.addEventListener?.("change", sync);
    window.addEventListener("ms-pwa-state", sync);
    window.addEventListener("appinstalled", sync);
    window.addEventListener("beforeinstallprompt", sync);
    return () => {
      mq?.removeEventListener?.("change", sync);
      window.removeEventListener("ms-pwa-state", sync);
      window.removeEventListener("appinstalled", sync);
      window.removeEventListener("beforeinstallprompt", sync);
    };
  }, []);

  async function triggerNativeInstall() {
    const promptEvt = window.__msDeferredPwaPrompt;
    if (!promptEvt) return;
    setInstalling(true);
    setFeedback("");
    try {
      await promptEvt.prompt();
      const choice = await promptEvt.userChoice;
      if (choice.outcome === "accepted") {
        window.__msDeferredPwaPrompt = null;
        window.__msPwaAppInstalled = true;
        try {
          localStorage.setItem(DEVICE_INSTALLED_STORAGE_KEY, "1");
        } catch {}
        setFeedback("Magarantham App has been installed on this device.");
      } else {
        setFeedback("Installation was dismissed. You can install anytime.");
      }
      setSnap(detectPwaDeviceSnapshot());
    } catch {
      setFeedback("Unable to open the install prompt in this browser window.");
    } finally {
      setInstalling(false);
    }
  }

  async function copyMobileLink() {
    const url = `${snap.originUrl || ""}/install`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setFeedback(`Open on your phone: ${url}`);
    }
  }

  return {
    snap,
    installing,
    feedback,
    copied,
    triggerNativeInstall,
    copyMobileLink,
  };
}

export function triggerCustomerLoginPwaPopup(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(CUSTOMER_LOGIN_PWA_POPUP_KEY, String(Date.now()));
  } catch {}
  window.dispatchEvent(new Event("ms-customer-login-success"));
}

export function clearCustomerLoginPwaPopup(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(CUSTOMER_LOGIN_PWA_POPUP_KEY);
  } catch {}
  window.dispatchEvent(new Event("ms-customer-logout"));
}

export function markAdminSessionActive(): void {
  try {
    sessionStorage.setItem(ADMIN_TAB_SESSION_KEY, "1");
    localStorage.setItem(ADMIN_PWA_SESSION_KEY, "1");
  } catch {}
}

export function clearAdminSessionActive(): void {
  try {
    sessionStorage.removeItem(ADMIN_TAB_SESSION_KEY);
    localStorage.removeItem(ADMIN_PWA_SESSION_KEY);
  } catch {}
}

export function hasAdminSessionFlag(): boolean {
  try {
    if (sessionStorage.getItem(ADMIN_TAB_SESSION_KEY) === "1") return true;
    if (isStandalonePwa() && localStorage.getItem(ADMIN_PWA_SESSION_KEY) === "1") {
      sessionStorage.setItem(ADMIN_TAB_SESSION_KEY, "1");
      return true;
    }
  } catch {}
  return false;
}
