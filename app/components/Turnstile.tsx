"use client";

import { useEffect, useRef, useState } from "react";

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
  if (!/captcha/i.test(message)) return message;
  if (/secret/i.test(message)) {
    return `The security check is misconfigured on the server (${message}). An admin needs to put the Turnstile secret key that matches this site key into Supabase.`;
  }
  return `The security check did not complete (${message}). Wait for the check under the password field to show "Verified", then try again.`;
}

/** Plain-language reasons for Turnstile client error codes. */
function describeTurnstileError(code: string) {
  if (code.startsWith("1102")) return "this website's address is not on the security check's allowed list (an admin must add it in Cloudflare Turnstile)";
  if (code.startsWith("1101") || code.startsWith("4000")) return "the security check's site key is invalid (an admin must fix NEXT_PUBLIC_TURNSTILE_SITE_KEY)";
  if (code === "load" || code.startsWith("2005")) return "the security check could not load; allow challenges.cloudflare.com in any ad or tracker blocker";
  if (code.startsWith("3") || code.startsWith("6")) return "the check could not confirm this browser; retry, or try another browser";
  return "the security check failed";
}

type Status = { state: "idle" | "checking" | "verified" | "expired" | "error"; code?: string };

/**
 * Cloudflare Turnstile widget. Tokens are single-use: remount it (change its
 * `key`) after each submit attempt to get a fresh one. Renders nothing when
 * NEXT_PUBLIC_TURNSTILE_SITE_KEY is not set.
 */
export default function Turnstile({ onToken, action }: { onToken: (token: string) => void; action?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;
  const [status, setStatus] = useState<Status>({ state: "idle" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !ref.current) return;
    let widgetId: string | null = null;
    let cancelled = false;
    onTokenRef.current("");
    setStatus({ state: "checking" });
    loadScript()
      .then(() => {
        if (cancelled || !ref.current || !window.turnstile) return;
        widgetId = window.turnstile.render(ref.current, {
          sitekey: TURNSTILE_SITE_KEY,
          action,
          theme: "light",
          callback: (token: string) => { setStatus({ state: "verified" }); onTokenRef.current(token); },
          "expired-callback": () => { setStatus({ state: "expired" }); onTokenRef.current(""); },
          "error-callback": (code: string | number) => {
            setStatus({ state: "error", code: String(code) });
            onTokenRef.current("");
            return true;
          },
        });
      })
      .catch(() => { setStatus({ state: "error", code: "load" }); onTokenRef.current(""); });
    return () => {
      cancelled = true;
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, [action, attempt]);

  if (!TURNSTILE_SITE_KEY) return null;
  return (
    <div className="turnstile-block">
      <div key={attempt} ref={ref} className="turnstile-widget" style={{ minHeight: 65 }} />
      <p className="turnstile-status" role="status" aria-live="polite" style={{ fontSize: 12, margin: "4px 0 0", color: status.state === "error" ? "var(--sfi-red, #c8102e)" : "var(--sfi-muted, #52525b)" }}>
        {status.state === "checking" && "Running security check…"}
        {status.state === "verified" && "Verified. You can continue."}
        {status.state === "expired" && <>Security check expired. <button type="button" className="text-link" onClick={() => setAttempt((n) => n + 1)}>Run it again</button></>}
        {status.state === "error" && <>Security check failed: {describeTurnstileError(status.code ?? "")} (code {status.code}). <button type="button" className="text-link" onClick={() => setAttempt((n) => n + 1)}>Retry</button></>}
      </p>
    </div>
  );
}
