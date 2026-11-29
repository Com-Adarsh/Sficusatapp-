"use client";

import { useEffect, useRef } from "react";

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let scriptPromise: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromise = null;
        reject(new Error("Turnstile failed to load"));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

/** True when the Turnstile widget will render. */
export const turnstileRequired = Boolean(TURNSTILE_SITE_KEY);

/**
 * Forms never block on a missing token in the browser: if the widget fails to
 * load (ad blockers, a hostname missing from the Turnstile allow-list, strict
 * privacy settings), blocking would lock students out even when Supabase has
 * CAPTCHA switched off. Supabase enforces CAPTCHA server-side when it is on,
 * and this turns its rejection into an actionable message.
 */
export function authErrorMessage(message: string) {
  return /captcha/i.test(message)
    ? "The security check did not complete. Please wait for it to finish (or disable any blocker for challenges.cloudflare.com) and try again."
    : message;
}

/**
 * Cloudflare Turnstile widget. Tokens are single-use: remount it (change its
 * `key`) after each submit attempt to get a fresh one. Renders nothing when
 * NEXT_PUBLIC_TURNSTILE_SITE_KEY is not set.
 */
export default function Turnstile({ onToken, action }: { onToken: (token: string) => void; action?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !ref.current) return;
    let widgetId: string | null = null;
    let cancelled = false;
    onTokenRef.current("");
    loadScript()
      .then(() => {
        if (cancelled || !ref.current || !window.turnstile) return;
        widgetId = window.turnstile.render(ref.current, {
          sitekey: TURNSTILE_SITE_KEY,
          action,
          theme: "light",
          callback: (token: string) => onTokenRef.current(token),
          "expired-callback": () => onTokenRef.current(""),
          "error-callback": () => onTokenRef.current(""),
        });
      })
      .catch(() => onTokenRef.current(""));
    return () => {
      cancelled = true;
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, [action]);

  if (!TURNSTILE_SITE_KEY) return null;
  return <div ref={ref} className="turnstile-widget" style={{ minHeight: 65 }} />;
}
