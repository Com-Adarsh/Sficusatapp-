"use client";
import { ArrowLeft } from "lucide-react";
import PasswordInput from "../components/PasswordInput";
import { NoticeIcon } from "@/app/components/FeatureIcon";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { authCallbackUrl } from "@/lib/auth/redirect";
import { normalizeRollNumber, ROLL_NUMBER_TAKEN_MESSAGE } from "@/lib/auth/roll-number";
import Turnstile, { authErrorMessage } from "../components/Turnstile";

export default function Register() {
  const [name, setName] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [rollTaken, setRollTaken] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaKey, setCaptchaKey] = useState(0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    setRollTaken(false);
    const roll = rollNumber.trim();
    if (!normalizeRollNumber(roll)) {
      setError("Enter your roll number / student ID.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    setBusy(true);
    const supabase = createClient();

    // Friendly pre-check. The unique index on profiles is the real guarantee: if two
    // people race, the signup trigger rejects the second one.
    const { data: available, error: checkError } = await supabase.rpc("roll_number_available", { p_roll_number: roll });
    if (!checkError && available === false) {
      setRollTaken(true);
      setError(ROLL_NUMBER_TAKEN_MESSAGE);
      setBusy(false);
      return;
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: name, roll_number: roll },
        emailRedirectTo: authCallbackUrl("/dashboard"),
        captchaToken: captchaToken || undefined,
      },
    });
    setCaptchaKey((k) => k + 1);

    if (error) {
      // A duplicate caught by the signup trigger surfaces as a generic database
      // error, so re-check before blaming the roll number.
      let taken = false;
      if (/database error saving new user/i.test(error.message)) {
        const recheck = await supabase.rpc("roll_number_available", { p_roll_number: roll });
        taken = !recheck.error && recheck.data === false;
      }
      setRollTaken(taken);
      setError(taken ? ROLL_NUMBER_TAKEN_MESSAGE : authErrorMessage(error.message));
    } else if (data.session) {
      // The dashboard sends students with an unfinished profile to setup first.
      window.location.href = "/dashboard";
      return;
    } else {
      setMessage("Account created. Check your email to verify your account, then sign in.");
    }
    setBusy(false);
  }

  return (
    <main className="auth">
      <div className="authcard">
        <a href="/" className="back"><ArrowLeft size={16} aria-hidden="true" /> Back</a>
        <img className="auth-logo" src="/logos/sfi-cusat.png" alt="SFI CUSAT" width={52} height={52} />
        <h1>Create your account</h1>
        <p>Create a real student account and then complete your academic profile.</p>
        <form onSubmit={submit}>
          <label>Full name<input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Your full name" /></label>
          <label>Roll number / student ID<input value={rollNumber} onChange={(e) => setRollNumber(e.target.value)} required autoComplete="off" placeholder="e.g. 20221234" /></label>
          <label>CUSAT email<input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required placeholder="you@cusat.ac.in" /></label>
          <label>Password<PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required /></label>
          <label>Confirm password<PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} minLength={8} required /></label>
          <Turnstile key={captchaKey} onToken={setCaptchaToken} action="register" />
          {error && <div className="notice"><NoticeIcon kind="alert" /><div><strong>{rollTaken ? "Already registered" : "Registration failed"}</strong><p>{error}</p>{rollTaken && <p><a href="/sign-in" style={{ color: "var(--red)", fontWeight: 700 }}>Sign in</a> · <a href="/forgot-password" style={{ color: "var(--red)", fontWeight: 700 }}>Forgot password?</a></p>}</div></div>}
          {message && <div className="notice"><NoticeIcon kind="success" /><div><strong>Check your email</strong><p>{message}</p></div></div>}
          <button className="btn primary" disabled={busy} aria-busy={busy}>{busy ? "Creating account…" : "Create account"}</button>
        </form>
        <p className="fine">Already registered? <a href="/sign-in" style={{ color: "var(--red)", fontWeight: 700 }}>Sign in</a></p>
      </div>
    </main>
  );
}
