"use client";
import { ArrowLeft } from "lucide-react";
import { NoticeIcon } from "@/app/components/FeatureIcon";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { authCallbackUrl } from "@/lib/auth/redirect";
import Turnstile, { authErrorMessage } from "../components/Turnstile";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaKey, setCaptchaKey] = useState(0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const supabase = createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: authCallbackUrl("/reset-password"),
      captchaToken: captchaToken || undefined,
    });
    setCaptchaKey((k) => k + 1);
    // Rate limits and network failures are worth surfacing; everything else gets the
    // same neutral message so the form never reveals which emails have accounts.
    if (error && (error.status === 429 || !error.status)) setError(authErrorMessage(error.message));
    else setSent(true);
    setBusy(false);
  }

  return (
    <main className="auth">
      <div className="authcard">
        <a href="/sign-in" className="back"><ArrowLeft size={16} aria-hidden="true" /> Back to sign in</a>
        <img className="auth-logo" src="/logos/sfi-cusat.png" alt="SFI CUSAT" width={52} height={52} />
        <h1>Reset your password</h1>
        {sent ? (
          <>
            <div className="notice"><NoticeIcon kind="success" /><div><strong>Check your email</strong><p>If an account exists for {email.trim()}, a password reset link is on its way. The link works once and expires soon.</p></div></div>
            <p className="fine">Didn&apos;t get it? Check spam, or <button type="button" onClick={() => setSent(false)} style={{ color: "var(--red)", fontWeight: 700, background: "none", border: 0, padding: 0, cursor: "pointer", font: "inherit" }}>try again</button>.</p>
          </>
        ) : (
          <>
            <p>Enter the email you registered with and we&apos;ll send you a link to choose a new password.</p>
            <form onSubmit={submit}>
              <label>Email<input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" required placeholder="you@cusat.ac.in" /></label>
              <Turnstile key={captchaKey} onToken={setCaptchaToken} action="forgot_password" />
              {error && <div className="notice"><NoticeIcon kind="alert" /><div><strong>Couldn&apos;t send the link</strong><p>{error}</p></div></div>}
              <button className="btn primary" disabled={busy} aria-busy={busy}>{busy ? "Sending…" : "Send reset link"}</button>
            </form>
          </>
        )}
        <p className="fine">Remembered it? <a href="/sign-in" style={{ color: "var(--red)", fontWeight: 700 }}>Sign in</a></p>
      </div>
    </main>
  );
}
