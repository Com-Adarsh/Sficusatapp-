"use client";
import { SuccessMark } from "@/app/components/Celebrate";
import FeatureIcon from "@/app/components/FeatureIcon";
import PageShell from "../../components/PageShell";
import AcademicSelectors from "../../components/AcademicSelectors";
import { useState, type FormEvent } from "react";
import { FormMessage } from "../../components/States";
import { CUSAT_PROGRAMMES, CUSAT_DEPARTMENT_BY_ID } from "@/lib/cusat-catalog";
import { requireBrowserUser } from "@/lib/supabase/require-user";
import { friendlyError } from "@/lib/supabase/errors";

export default function Volunteer() {
  const [s, setS] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);
    const session = await requireBrowserUser();
    if (!session) return;
    setBusy(true);
    const text = (k: string) => String(f.get(k) ?? "").trim() || null;
    const programme = CUSAT_PROGRAMMES.find((p) => p.id === programmeId)?.name ?? CUSAT_DEPARTMENT_BY_ID[departmentId]?.name ?? null;
    const semester = Number(f.get("semester"));
    const { error } = await session.supabase.from("scribe_volunteers").insert({
      user_id: session.user.id,
      department_programme: programme,
      semester: Number.isFinite(semester) && semester > 0 ? semester : null,
      subjects: text("subjects"),
      languages: text("languages"),
      availability: text("availability"),
    });
    setBusy(false);
    if (error) return setError(error.code === "23505" ? "You have already applied. A coordinator will review your application." : friendlyError(error));
    setS(true);
  }
  const [departmentId, setDepartmentId] = useState("");
  const [programmeId, setProgrammeId] = useState("");

  return (
    <PageShell>
      <section className="hero compact form-hero">
        <div className="shell">
          <div className="eyebrow">Sahayi · Volunteer</div>
          <h1>Become a <em>scribe.</em></h1>
          <p>Register your academic strengths, languages and availability for coordinator review.</p>
          <div className="form-hero-meta"><span>Flexible availability</span><span>Coordinator review</span><span>Student support</span></div>
        </div>
      </section>

      {s ? (
        <div className="shell">
          <div className="form-success">
            <SuccessMark />
            <h2>Volunteer application <em>recorded.</em></h2>
            <p>Your application is saved and pending review by a Sahayi coordinator. Proposed assignments will appear on your assignments page.</p>
            <div className="actions">
              <a className="btn primary" href="/sahayi/assignments">View assignments</a>
            </div>
          </div>
        </div>
      ) : (
        <section className="form-section">
          <div className="shell form-layout">
            <div className="form-card">
              <div className="form-card-head">
                <FeatureIcon name="volunteer" className="form-card-icon" />
                <div>
                  <small>Step 1 · Volunteer profile</small>
                  <h2>Tell us how you can help</h2>
                  <p>Share your academic strengths, languages and available time.</p>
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
                    <span>Semester</span>
                    <input name="semester" type="number" min="1" max="12" placeholder="e.g. 4" />
                  </label>
                  <label className="polished-field">
                    <span>Subjects you can support</span>
                    <input name="subjects" maxLength={300} placeholder="Subjects" />
                  </label>
                  <label className="polished-field">
                    <span>Languages</span>
                    <input name="languages" maxLength={120} placeholder="English, Malayalam…" />
                  </label>
                  <label className="polished-field full">
                    <span>Availability <b>*</b></span>
                    <textarea name="availability" rows={4} required maxLength={500} placeholder="Days / times you are usually available" />
                  </label>
                </div>
                <div className="form-actions">
                  <div className="form-note"><strong>✓</strong><span>Your details are reviewed by the Sahayi coordinator before assignment.</span></div>
                  <button className="btn primary" disabled={busy} aria-busy={busy}>{busy ? "Submitting…" : "Apply as volunteer"}</button>
                </div>
                {error && <FormMessage kind="error">{error}</FormMessage>}
              </form>
            </div>
            <aside className="form-aside">
              <div className="form-aside-card">
                <div className="form-aside-number">VOLUNTEER JOURNEY</div>
                <h3>Use your skills to support a peer.</h3>
                <p>Tell us where you can help. Coordinators can match volunteers with suitable requests.</p>
                <div className="form-aside-list"><div><i>1</i> Share subjects & languages</div><div><i>2</i> Add availability</div><div><i>3</i> Review assignments</div></div>
              </div>
            </aside>
          </div>
        </section>
      )}
    </PageShell>
  );
}
