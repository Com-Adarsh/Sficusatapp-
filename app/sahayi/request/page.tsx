"use client";
import FeatureIcon from "@/app/components/FeatureIcon";
import PageShell from "../../components/PageShell";
import AcademicSelectors from "../../components/AcademicSelectors";
import { useState, type FormEvent } from "react";
import { FormMessage } from "../../components/States";
import { CUSAT_PROGRAMMES, CUSAT_DEPARTMENT_BY_ID } from "@/lib/cusat-catalog";
import { requireBrowserUser } from "@/lib/supabase/require-user";
import { friendlyError } from "@/lib/supabase/errors";

export default function Request() {
  const [departmentId, setDepartmentId] = useState("");
  const [programmeId, setProgrammeId] = useState("");
  const [courseName, setCourseName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);
    const programme = CUSAT_PROGRAMMES.find((p) => p.id === programmeId)?.name;
    const department = CUSAT_DEPARTMENT_BY_ID[departmentId]?.name;
    const courseOrProgramme = programme ?? department;
    if (!courseOrProgramme) return setError("Please choose your department and programme.");
    const session = await requireBrowserUser();
    if (!session) return;
    setBusy(true);
    const text = (k: string) => String(f.get(k) ?? "").trim() || null;
    const { data, error } = await session.supabase.from("scribe_requests").insert({
      requester_id: session.user.id,
      course_or_programme: courseOrProgramme,
      paper_or_subject: courseName.trim(),
      exam_date: String(f.get("exam_date")),
      exam_time: String(f.get("exam_time")),
      duration: text("duration"),
      venue: text("venue"),
      language: text("language"),
      special_requirements: text("special_requirements"),
    }).select("id").single();
    setBusy(false);
    if (error) return setError(friendlyError(error));
    window.location.href = `/sahayi/request/${data.id}`;
  }

  return (
    <PageShell>
      <section className="hero compact form-hero">
        <div className="shell">
          <div className="eyebrow">Sahayi · Request Support</div>
          <h1>Request a <em>scribe.</em></h1>
          <p>Share only the information needed to coordinate exam support. Your accessibility information stays private and is used only for matching.</p>
          <div className="form-hero-meta"><span>Privacy first</span><span>Coordinator matching</span><span>Exam support</span></div>
        </div>
      </section>

      {(
        <section className="form-section">
          <div className="shell form-layout">
            <div className="form-card">
              <div className="form-card-head">
                <FeatureIcon name="scribe" className="form-card-icon" />
                <div>
                  <small>Step 1 · Exam details</small>
                  <h2>Tell us about the exam</h2>
                  <p>Only include information needed to arrange the scribe support.</p>
                </div>
              </div>
              <form className="polished-form" onSubmit={submit}>
                <div className="polished-grid">
                  <AcademicSelectors
                    departmentId={departmentId}
                    programmeId={programmeId}
                    onDepartmentChange={(value) => {
                      setDepartmentId(value);
                      setProgrammeId("");
                    }}
                    onProgrammeChange={setProgrammeId}
                  />
                  <label className="polished-field">
                    <span>Paper / subject <b>*</b></span>
                    <input required value={courseName} onChange={(e) => setCourseName(e.target.value)} placeholder="Paper or subject" />
                  </label>
                  <label className="polished-field">
                    <span>Exam date <b>*</b></span>
                    <input name="exam_date" type="date" required min={new Date().toISOString().slice(0, 10)} />
                  </label>
                  <label className="polished-field">
                    <span>Exam time <b>*</b></span>
                    <input name="exam_time" type="time" required />
                  </label>
                  <label className="polished-field">
                    <span>Duration</span>
                    <input name="duration" maxLength={40} placeholder="e.g. 3 hours" />
                  </label>
                  <label className="polished-field">
                    <span>Venue</span>
                    <input name="venue" maxLength={160} placeholder="Exam venue" />
                  </label>
                  <label className="polished-field">
                    <span>Language</span>
                    <select name="language" defaultValue="English"><option>English</option><option>Malayalam</option><option>Other</option></select>
                  </label>
                  <label className="polished-field full">
                    <span>Special requirements</span>
                    <textarea name="special_requirements" rows={5} maxLength={1000} placeholder="Only information needed to arrange support" />
                  </label>
                </div>
                <div className="form-actions">
                  <div className="form-note"><strong>Privacy first</strong><span>You need to be signed in. Share only the minimum information required.</span></div>
                  <button className="btn primary" disabled={busy} aria-busy={busy}>{busy ? "Submitting…" : "Submit support request"}</button>
                </div>
                {error && <FormMessage kind="error">{error}</FormMessage>}
              </form>
            </div>
            <aside className="form-aside">
              <div className="form-aside-card">
                <div className="form-aside-number">SUPPORT FLOW</div>
                <h3>From request to match.</h3>
                <p>Sahayi coordinators review the request and arrange a suitable volunteer.</p>
                <div className="form-aside-list"><div><i>1</i> Submit exam details</div><div><i>2</i> Coordinator reviews</div><div><i>3</i> Scribe is matched</div></div>
              </div>
            </aside>
          </div>
        </section>
      )}
    </PageShell>
  );
}
