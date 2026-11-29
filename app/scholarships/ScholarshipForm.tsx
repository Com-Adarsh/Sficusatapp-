"use client";
import { NoticeIcon } from "@/app/components/FeatureIcon";

import { FormEvent, useState } from "react";
import AcademicSelectors from "../components/AcademicSelectors";
import Turnstile, { turnstileRequired } from "../components/Turnstile";
import { submitOpportunity } from "@/lib/submit-opportunity";

export default function ScholarshipForm() {
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [programmeId, setProgrammeId] = useState("");
  const [token, setToken] = useState("");
  const [captchaKey, setCaptchaKey] = useState(0);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (turnstileRequired && !token) { setError("Please complete the security check."); return; }
    const form = e.currentTarget;
    const f = new FormData(form);
    setBusy(true);
    setError("");
    const result = await submitOpportunity({
      category: "scholarship",
      title: String(f.get("title") ?? ""),
      organisation: String(f.get("organisation") ?? ""),
      eligibility: String(f.get("eligibility") ?? ""),
      deadline: String(f.get("deadline") ?? ""),
      amount: String(f.get("amount") ?? ""),
      description: String(f.get("description") ?? ""),
      applyUrl: String(f.get("applyUrl") ?? ""),
      departmentId,
      programmeId,
      turnstileToken: token,
    });
    setBusy(false);
    setCaptchaKey((k) => k + 1);
    if (result.unauthenticated) { window.location.href = "/sign-in?next=/scholarships%23add"; return; }
    if (result.error) { setError(result.error); return; }
    form.reset();
    setDepartmentId("");
    setProgrammeId("");
    setDone(true);
  }

  if (done) {
    return (
      <>
        <h2>Scholarship submitted</h2>
        <p>Thanks! It is now waiting for moderator verification and will appear on this page once published.</p>
        <button className="btn primary" onClick={() => setDone(false)}>Add another</button>
      </>
    );
  }

  return (
    <form className="formgrid" onSubmit={submit}>
      <label>Scholarship name<input name="title" required maxLength={200} /></label>
      <label>Provider / organisation<input name="organisation" required maxLength={200} /></label>

      <div className="full">
        <AcademicSelectors
          departmentId={departmentId}
          programmeId={programmeId}
          onDepartmentChange={(value) => { setDepartmentId(value); setProgrammeId(""); }}
          onProgrammeChange={setProgrammeId}
          departmentRequired={false}
          programmeRequired={false}
        />
        <small style={{ display: "block", marginTop: 8, opacity: 0.65 }}>Optional academic targeting for CUSAT students.</small>
      </div>

      <label>Eligibility<input name="eligibility" required maxLength={2000} /></label>
      <label>Deadline<input name="deadline" type="date" /></label>
      <label className="full">Amount / benefits<input name="amount" maxLength={200} /></label>
      <label className="full">Details<textarea name="description" rows={4} required maxLength={5000} /></label>
      <label className="full">Official source / application link<input name="applyUrl" type="url" required placeholder="https://…" /></label>
      <div className="full"><Turnstile key={captchaKey} onToken={setToken} action="scholarship_submit" /></div>
      {error && <div className="full notice"><NoticeIcon kind="alert" /><div><strong>Could not submit</strong><p>{error}</p></div></div>}
      <div className="full"><button className="btn primary" disabled={busy} aria-busy={busy}>{busy ? "Submitting…" : "Submit scholarship for verification"}</button><small style={{ display: "block", marginTop: 8, opacity: 0.65 }}>You need to be signed in to submit.</small></div>
    </form>
  );
}
