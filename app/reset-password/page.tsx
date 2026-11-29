"use client";
import { ArrowLeft } from "lucide-react";
import PasswordInput from "../components/PasswordInput";
import { NoticeIcon } from "@/app/components/FeatureIcon";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type State = "checking" | "ready" | "no-session" | "done";

export default function ResetPassword() {
  const [state, setState] = useState<State>("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    // The recovery link lands on /auth/callback, which signs the user in and
    // sends them here. Without a session the link was missing, used or expired.
    supabase.auth.getSession().then(({ data }) => {
      if (active) setState(data.session ? "ready" : "no-session");
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY" || (session && event === "SIGNED_IN")) setState("ready");
    });
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password !== confirm) { setError("Passwords do not match."); return; }
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) setError(error.message);
    else {
      setState("done");
      setTimeout(() => { window.location.href = "/dashboard"; }, 1500);
    }
    setBusy(false);
  }

  return (
    <main className="auth">
      <div className="authcard">
        <a href="/sign-in" className="back"><ArrowLeft size={16} aria-hidden="true" /> Back to sign in</a>
        <img className="auth-logo" src="/logos/sfi-cusat.png" alt="SFI CUSAT" width={52} height={52} />
        <h1>Choose a new password</h1>
        {state === "checking" && <p>Checking your reset link…</p>}
        {state === "no-session" && (
          <>
            <div className="notice"><NoticeIcon kind="alert" /><div><strong>This reset link is invalid or has expired</strong><p>Reset links work once and expire after a short time. Request a new one to continue.</p></div></div>
            <a className="btn primary" href="/forgot-password">Request a new link</a>
          </>
        )}
        {state === "done" && (
          <div className="notice"><NoticeIcon kind="success" /><div><strong>Password updated</strong><p>Taking you to your dashboard…</p></div></div>
        )}
        {state === "ready" && (
          <form onSubmit={submit}>
            <label>New password<PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={8} required /></label>
            <label>Confirm new password<PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" minLength={8} required /></label>
            {error && <div className="notice"><NoticeIcon kind="alert" /><div><strong>Couldn&apos;t update password</strong><p>{error}</p></div></div>}
            <button className="btn primary" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : "Update password"}</button>
          </form>
        )}
      </div>
    </main>
  );
}
