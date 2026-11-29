"use client";

import { useEffect } from "react";

/**
 * Keeps the screen from dimming or sleeping while `active` is true.
 * Browsers drop the lock when the tab is hidden, so it's re-requested when
 * the page becomes visible again.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let stopped = false;

    const acquire = async () => {
      if (stopped || document.visibilityState !== "visible" || (sentinel && !sentinel.released)) return;
      try {
        sentinel = await navigator.wakeLock.request("screen");
      } catch {
        // Denied (e.g. low battery or not allowed). Nothing to do.
      }
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", acquire);
      sentinel?.release().catch(() => {});
    };
  }, [active]);
}
