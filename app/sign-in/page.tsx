"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/auth/redirect";
import Turnstile, { turnstileRequired } from "../components/Turnstile";

function SignInForm() {
  const searchParams = useSearchParams();
  const safeNext = safeNextPath(searchParams.get("next"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaKey, setCaptchaKey] = useState(0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (turnstileRequired && !captchaToken) {
      setError("Please complete the security check.");
      return;
    }
    setBusy(true);
    setError("");
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken: captchaToken || undefined } });
    setCaptchaKey((k) => k + 1);
    if (error) setError(error.message);
    else window.location.href = safeNext;
    setBusy(false);
  }

  return (
    <main className="auth">
      <div className="authcard">
        <a href="/" className="back">← Back</a>
        <div className="mark big">SFI</div>
        <h1>Welcome back</h1>
        <p>Sign in to connect your academic profile, requests, resources and notifications.</p>
        <form onSubmit={submit}>
          <label>Email<input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required placeholder="you@cusat.ac.in" /></label>
          <label>Password<input value={password} onChange={(e) => setPassword(e.target.value)} type="password" required placeholder="••••••••" /></label>
          <a href="/forgot-password" style={{ justifySelf: "end", fontSize: 12, color: "var(--red)", fontWeight: 700, marginTop: -6 }}>Forgot password?</a>
          <Turnstile key={captchaKey} onToken={setCaptchaToken} action="sign_in" />
          {error && <div className="notice"><div className="icon" style={{ margin: 0 }}>!</div><div><strong>Sign-in failed</strong><p>{error}</p></div></div>}
          <button className="btn primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>
        <p className="fine">New here? <a href="/register" style={{ color: "var(--red)", fontWeight: 700 }}>Create an account</a></p>
      </div>
    </main>
  );
}


export default function SignIn() {
  return (
    <Suspense fallback={<main className="auth"><div className="authcard">Loading sign in…</div></main>}>
      <SignInForm />
    </Suspense>
  );
}
