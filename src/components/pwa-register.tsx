"use client";
import { useEffect } from "react";
import {
  BeforeInstallPromptEvent,
  DEVICE_INSTALLED_STORAGE_KEY,
  isStandalonePwa,
} from "@/lib/pwa-client";

export function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    if (isStandalonePwa()) {
      window.__msPwaAppInstalled = true;
      try {
        localStorage.setItem(DEVICE_INSTALLED_STORAGE_KEY, "1");
      } catch { }
    }

    function onBeforeInstallPrompt(e: Event) {
      e.preventDefault();
      window.__msDeferredPwaPrompt = e as BeforeInstallPromptEvent;
      window.__msPwaAppInstalled = false;
      try {
        // Browser only fires beforeinstallprompt when not installed on this device.
        localStorage.removeItem(DEVICE_INSTALLED_STORAGE_KEY);
      } catch { }
      window.dispatchEvent(new Event("ms-pwa-state"));
    }

    function onAppInstalled() {
      window.__msDeferredPwaPrompt = null;
      window.__msPwaAppInstalled = true;
      try {
        localStorage.setItem(DEVICE_INSTALLED_STORAGE_KEY, "1");
      } catch { }
      window.dispatchEvent(new Event("ms-pwa-state"));
    }

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);

    if ("serviceWorker" in navigator) {
      const isSecureOrigin =
        window.location.protocol === "https:" ||
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1";
      if (isSecureOrigin) {
        navigator.serviceWorker
          .register("/sw.js", { scope: "/", updateViaCache: "none" })
          .catch(() => { });
      }
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  return null;
}
