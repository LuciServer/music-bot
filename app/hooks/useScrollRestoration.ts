"use client";

import { useEffect, useRef } from "react";

export function useScrollRestoration(key: string, ready: boolean) {
  const restoredFor = useRef<string | null>(null);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      const target = event.target as Element | null;
      if (!target?.closest("a")) return;
      try {
        sessionStorage.setItem(`scroll:${key}`, String(window.scrollY));
      } catch {
        // Storage unavailable.
      }
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [key]);

  useEffect(() => {
    if (!ready || restoredFor.current === key) return;
    restoredFor.current = key;
    let saved = 0;
    try {
      saved = Number(sessionStorage.getItem(`scroll:${key}`) || 0);
    } catch {
      // Storage unavailable.
    }
    if (saved > 0) {
      requestAnimationFrame(() => window.scrollTo(0, saved));
    }
  }, [key, ready]);
}
