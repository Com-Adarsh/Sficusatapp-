"use client";
import { SuccessMark } from "@/app/components/Celebrate";
import FeatureIcon, { NoticeIcon } from "@/app/components/FeatureIcon";
import PageShell from "../../components/PageShell";
import ModuleLogo from "../../components/ModuleLogo";
import AcademicSelectors from "../../components/AcademicSelectors";
import Turnstile, { turnstileRequired } from "../../components/Turnstile";
import { submitOpportunity } from "@/lib/submit-opportunity";
import { FormEvent, useState } from "react";

export default function SubmitOpportunity() {
  const [s, setS] = useState(false);
  const [departmentId, setDepartmentId] = useState("");
  const [programmeId, setProgrammeId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
      category: String(f.get("category") ?? "internship"),
      organisation: String(f.get("organisation") ?? ""),
      title: String(f.get("title") ?? ""),
      location: String(f.get("location") ?? ""),
      deadline: String(f.get("deadline") ?? ""),
      amount: String(f.get("amount") ?? ""),
      eligibility: String(f.get("eligibility") ?? ""),
      description: String(f.get("description") ?? ""),
      applyUrl: String(f.get("applyUrl") ?? ""),
      departmentId,
      programmeId,
      turnstileToken: token,
    });
    setBusy(false);
    setCaptchaKey((k) => k + 1);
    if (result.unauthenticated) { window.location.href = "/sign-in?next=/opportunities/submit"; return; }
    if (result.error) { setError(result.error); return; }
    form.reset();
    setDepartmentId("");
    setProgrammeId("");
    setS(true);
  }

  return (
    <PageShell>
      <section className="hero compact form-hero">
        <div className="shell">
          <div className="module-brand-row"><ModuleLogo type="scholarx" size="md" /><div className="eyebrow">SCHOLARX · Verified Opportunity Submission</div></div>
          <h1>Add a <em>job or internship.</em></h1>
          <p>Help students discover verified opportunities. Every submission goes through moderation before it becomes public.</p>
          <div className="form-hero-meta"><span>Verified contributor access</span><span>Moderator review</span><span>Official link required</span></div>
        </div>
      </section>

      {s ? (
        <div className="shell">
          <div className="form-success">
            <SuccessMark />
            <h2>Submitted for <em>verification.</em></h2>
            <p>Your opportunity is now in the moderation queue. It will appear in SCHOLARX once a moderator verifies and publishes it.</p>
            <div className="actions"><a className="btn primary" href="/opportunities">Back to SCHOLARX</a><button className="btn" onClick={() => setS(false)}>Submit another</button></div>
          </div>
        </div>
      ) : (
        <section className="form-section">
          <div className="shell form-layout">
            <div className="form-card">
              <div className="form-card-head">
                <FeatureIcon name="internship" className="form-card-icon" />
                <div><small>Step 1 · Opportunity details</small><h2>Make the opportunity clear</h2><p>Give students the information they need to decide whether to apply.</p></div>
              </div>
              <form className="polished-form" onSubmit={submit}>
                <div className="polished-grid">
                  <label className="polished-field"><span>Opportunity type</span><select name="category" defaultValue="internship"><option value="internship">Internship</option><option value="job">Job</option><option value="fellowship">Fellowship</option></select></label>
                  <label className="polished-field"><span>Organisation <b>*</b></span><input name="organisation" required maxLength={200} placeholder="Organisation name" /></label>
                  <label className="polished-field"><span>Role / title <b>*</b></span><input name="title" required maxLength={200} placeholder="e.g. Data Analyst Intern" /></label>
                  <label className="polished-field"><span>Location</span><input name="location" maxLength={200} placeholder="Remote / city" /></label>
                  <label className="polished-field"><span>Deadline</span><input name="deadline" type="date" /></label>
                  <label className="polished-field"><span>Stipend / salary</span><input name="amount" maxLength={200} placeholder="Optional" /></label>

                  <div className="polished-field full">
                    <span>Academic eligibility</span>
                    <div className="polished-grid" style={{ marginTop: 10 }}>
                      <AcademicSelectors
                        departmentId={departmentId}
                        programmeId={programmeId}
                        onDepartmentChange={(value) => { setDepartmentId(value); setProgrammeId(""); }}
                        onProgrammeChange={setProgrammeId}
                        departmentRequired={false}
                        programmeRequired={false}
                      />
                    </div>
                    <small style={{ display: "block", marginTop: 8, opacity: 0.65 }}>Optional: select the CUSAT department and programme this opportunity is intended for.</small>
                  </div>

                  <label className="polished-field full"><span>Eligibility <b>*</b></span><textarea name="eligibility" rows={3} required maxLength={2000} placeholder="Who can apply? Include year, programme or skills if relevant." /></label>
                  <label className="polished-field full"><span>Description <b>*</b></span><textarea name="description" rows={4} required maxLength={5000} placeholder="Summarise the role, responsibilities and important details." /></label>
                  <label className="polished-field full"><span>Official application link <b>*</b></span><input name="applyUrl" type="url" required placeholder="https://..." /></label>
                  <div className="polished-field full"><Turnstile key={captchaKey} onToken={setToken} action="opportunity_submit" /></div>
                </div>
                {error && <div className="notice" style={{ marginTop: 12 }}><NoticeIcon kind="alert" /><div><strong>Could not submit</strong><p>{error}</p></div></div>}
                <div className="form-actions"><div className="form-note"><strong>Moderated</strong><span>Sign in required. Only verified opportunities are published.</span></div><button className="btn primary" disabled={busy} aria-busy={busy}>{busy ? "Submitting…" : "Submit for moderation →"}</button></div>
              </form>
            </div>
            <aside className="form-aside"><div className="form-aside-card"><div className="form-aside-number">PUBLISHING CHECK</div><h3>Keep it verifiable.</h3><p>Use an official organisation or application link. Moderators will review the submission before publication.</p><div className="form-aside-list"><div><i>1</i> Add accurate details</div><div><i>2</i> Include official link</div><div><i>3</i> Wait for moderation</div></div></div></aside>
          </div>
        </section>
      )}
    </PageShell>
  );
}
