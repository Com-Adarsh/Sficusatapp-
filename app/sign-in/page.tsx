"use client";
import { ArrowLeft } from "lucide-react";
import PasswordInput from "../components/PasswordInput";
import { NoticeIcon } from "@/app/components/FeatureIcon";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/auth/redirect";
import Turnstile, { authErrorMessage } from "../components/Turnstile";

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
    setBusy(true);
    setError("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken: captchaToken || undefined } });
      setCaptchaKey((k) => k + 1);
      if (error) setError(authErrorMessage(error.message));
      else { window.location.href = safeNext; return; }
    } catch {
      setError("Could not reach the sign-in service. Check your connection and try again.");
    }
    setBusy(false);
  }

  return (
    <main className="auth">
      <div className="authcard">
        <a href="/" className="back"><ArrowLeft size={16} aria-hidden="true" /> Back</a>
        <img className="auth-logo" src="/logos/sfi-cusat.png" alt="SFI CUSAT" width={52} height={52} />
        <h1>Welcome back</h1>
        <p>Sign in to connect your academic profile, requests, resources and notifications.</p>
        <form onSubmit={submit}>
          <label>Email<input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required autoComplete="email" placeholder="you@cusat.ac.in" /></label>
          <label>Password<PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></label>
          <a href="/forgot-password" className="text-link" style={{ justifySelf: "end", fontSize: 14, marginTop: -4 }}>Forgot password?</a>
          <Turnstile key={captchaKey} onToken={setCaptchaToken} action="sign_in" />
          {error && <div className="notice" role="alert"><NoticeIcon kind="alert" /><div><strong>Sign-in failed</strong><p>{error}</p></div></div>}
          <button className="btn primary" disabled={busy} aria-busy={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>
        <p className="fine">New here? <a href="/register" className="text-link">Create an account</a></p>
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
