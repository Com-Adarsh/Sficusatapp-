"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { authCallbackUrl } from "@/lib/auth/redirect";
import { normalizeRollNumber, ROLL_NUMBER_TAKEN_MESSAGE } from "@/lib/auth/roll-number";
import Turnstile, { turnstileRequired } from "../components/Turnstile";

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
    if (turnstileRequired && !captchaToken) {
      setError("Please complete the security check.");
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
        emailRedirectTo: authCallbackUrl("/profile"),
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
      setError(taken ? ROLL_NUMBER_TAKEN_MESSAGE : error.message);
    } else if (data.session) {
      window.location.href = "/profile";
      return;
    } else {
      setMessage("Account created. Check your email to verify your account, then sign in.");
    }
    setBusy(false);
  }

  return (
    <main className="auth">
      <div className="authcard">
        <a href="/" className="back">← Back</a>
        <div className="mark big">SFI</div>
        <h1>Create your account</h1>
        <p>Create a real student account and then complete your academic profile.</p>
        <form onSubmit={submit}>
          <label>Full name<input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Your full name" /></label>
          <label>Roll number / student ID<input value={rollNumber} onChange={(e) => setRollNumber(e.target.value)} required autoComplete="off" placeholder="e.g. 20221234" /></label>
          <label>CUSAT email<input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required placeholder="you@cusat.ac.in" /></label>
          <label>Password<input value={password} onChange={(e) => setPassword(e.target.value)} type="password" minLength={8} required /></label>
          <label>Confirm password<input value={confirm} onChange={(e) => setConfirm(e.target.value)} type="password" minLength={8} required /></label>
          <Turnstile key={captchaKey} onToken={setCaptchaToken} action="register" />
          {error && <div className="notice"><div className="icon" style={{ margin: 0 }}>!</div><div><strong>{rollTaken ? "Already registered" : "Registration failed"}</strong><p>{error}</p>{rollTaken && <p><a href="/sign-in" style={{ color: "var(--red)", fontWeight: 700 }}>Sign in</a> · <a href="/forgot-password" style={{ color: "var(--red)", fontWeight: 700 }}>Forgot password?</a></p>}</div></div>}
          {message && <div className="notice"><div className="icon" style={{ margin: 0 }}>✓</div><div><strong>Check your email</strong><p>{message}</p></div></div>}
          <button className="btn primary" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
        </form>
        <p className="fine">Already registered? <a href="/sign-in" style={{ color: "var(--red)", fontWeight: 700 }}>Sign in</a></p>
      </div>
    </main>
  );
}
