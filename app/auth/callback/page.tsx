"use client";
import { NoticeIcon } from "@/app/components/FeatureIcon";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/auth/redirect";

const OTP_TYPES: EmailOtpType[] = ["signup", "invite", "magiclink", "recovery", "email_change", "email"];

function Callback() {
  const params = useSearchParams();
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function run() {
      const linkError = params.get("error_description") || params.get("error");
      const type = params.get("type") as EmailOtpType | null;
      const next = safeNextPath(params.get("next"), type === "recovery" ? "/reset-password" : "/dashboard");
      if (linkError) { setError(linkError); return; }

      const supabase = createClient();
      const tokenHash = params.get("token_hash");
      if (tokenHash && type && OTP_TYPES.includes(type)) {
        // Email templates that use {{ .TokenHash }} links.
        const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
        if (error) { if (!cancelled) setError(error.message); return; }
      } else {
        // PKCE links (?code=...) are exchanged automatically when the browser client
        // initialises; getSession() waits for that to finish.
        const { data, error } = await supabase.auth.getSession();
        if (error || !data.session) {
          if (!cancelled) setError(error?.message || "This link is invalid or has expired.");
          return;
        }
      }
      if (!cancelled) window.location.replace(next);
    }
    run();
    return () => { cancelled = true; };
  }, [params]);

  return (
    <main className="auth">
      <div className="authcard">
        <img className="auth-logo" src="/logos/sfi-cusat.png" alt="SFI CUSAT" width={52} height={52} />
        {error ? (
          <>
            <h1>That link didn&apos;t work</h1>
            <div className="notice"><NoticeIcon kind="alert" /><div><strong>Couldn&apos;t verify your link</strong><p>{error}</p></div></div>
            <p className="fine">Links work once and expire after a short time. <a href="/forgot-password" style={{ color: "var(--red)", fontWeight: 700 }}>Request a new reset link</a> or <a href="/sign-in" style={{ color: "var(--red)", fontWeight: 700 }}>sign in</a>.</p>
          </>
        ) : (
          <>
            <h1>Signing you in…</h1>
            <p>Verifying your link. This only takes a moment.</p>
          </>
        )}
      </div>
    </main>
  );
}

export default function AuthCallback() {
  return (
    <Suspense fallback={<main className="auth"><div className="authcard">Verifying…</div></main>}>
      <Callback />
    </Suspense>
  );
}
