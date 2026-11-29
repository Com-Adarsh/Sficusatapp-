"use client";
import { NoticeIcon } from "@/app/components/FeatureIcon";

import PageShell from "../components/PageShell";
import AcademicSelectors from "../components/AcademicSelectors";
import { api } from "@/lib/convex-api";
import { useOptionalConvex } from "../ConvexClientProvider";
import { useAcademicProfile } from "@/lib/hooks/use-academic-profile";
import { useEffect, useRef, useState } from "react";
import { CUSAT_DEPARTMENTS, CUSAT_PROGRAMMES } from "@/lib/cusat-catalog";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/auth/redirect";
import {
  FIELD_ORDER, PROFILE_COLUMNS, SCHEMES, isProfileComplete, profileSaveErrorMessage, rowToProfile, validateProfile,
  type AcademicProfile, type ProfileErrors, type ProfileField, type ProfileForm, type ProfileRow,
} from "@/lib/profile";
import ProfileGoal from "../components/ProfileGoal";
import Celebrate from "../components/Celebrate";

const EMPTY_FORM: ProfileForm = {
  fullName: "", studentId: "", rollNumber: "", departmentId: "", programmeId: "",
  semester: "", year: "", scheme: "", campus: "",
};

function profileToForm(profile: AcademicProfile): ProfileForm {
  return {
    fullName: profile.fullName ?? "",
    studentId: profile.studentId ?? "",
    rollNumber: profile.rollNumber ?? "",
    departmentId: profile.departmentId ?? "",
    programmeId: profile.programmeId ?? "",
    semester: profile.semester?.toString() ?? "",
    year: profile.year?.toString() ?? "",
    scheme: profile.scheme ?? "",
    campus: profile.campus ?? "",
  };
}

/** Where to go after first-time setup. Never back to /profile, so there is no loop. */
function nextDestination() {
  const raw = new URLSearchParams(window.location.search).get("next");
  const next = safeNextPath(raw, "/dashboard");
  return { next: next.startsWith("/profile") ? "/dashboard" : next, requested: Boolean(raw) };
}

type LegacyProfile = {
  studentId?: string | null; rollNumber?: string | null; departmentId?: string | null; programme?: string | null;
  semester?: number | null; year?: number | null; scheme?: string | null; campus?: string | null;
};

export default function Profile() {
  const convex = useOptionalConvex();
  const profileState = useAcademicProfile();
  const ready = profileState.status === "ready" ? profileState : null;
  const [form, setForm] = useState<ProfileForm>(EMPTY_FORM);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [saved, setSaved] = useState<"saved" | "redirecting" | null>(null);
  const [redirectTo, setRedirectTo] = useState("/dashboard");
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [rollLocked, setRollLocked] = useState(false);
  const [importedLegacy, setImportedLegacy] = useState(false);
  const [stored, setStored] = useState<AcademicProfile | null>(null);
  const loadedFor = useRef<string | null>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  // Fill the form once per account from the saved profile.
  useEffect(() => {
    if (!ready || loadedFor.current === ready.profile.userId) return;
    loadedFor.current = ready.profile.userId;
    setStored(ready.profile);
    setForm(profileToForm(ready.profile));
    setRollLocked(ready.exists && Boolean(ready.profile.rollNumber));

    // Profiles used to be saved in Convex. If this student saved one there and
    // has nothing in Supabase yet, offer those details so they are not lost.
    const p = ready.profile;
    const hasAcademic = p.departmentId || p.programmeId || p.semester || p.scheme;
    if (hasAcademic || !convex) return;
    let cancelled = false;
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000));
    Promise.race([convex.query(api.platform.myAcademicProfile, {}) as Promise<LegacyProfile | null>, timeout])
      .then((legacy) => {
        if (cancelled || !legacy) return;
        const programme =
          CUSAT_PROGRAMMES.find((x) => x.departmentId === legacy.departmentId && x.name === legacy.programme) ??
          CUSAT_PROGRAMMES.find((x) => x.name === legacy.programme);
        const departmentId = programme?.departmentId ?? (CUSAT_DEPARTMENTS.some((d) => d.id === legacy.departmentId) ? legacy.departmentId! : "");
        const found = { departmentId, programmeId: programme?.id ?? "", semester: legacy.semester?.toString() ?? "", year: legacy.year?.toString() ?? "", scheme: legacy.scheme ?? "", campus: legacy.campus ?? "", studentId: legacy.studentId ?? "" };
        if (!Object.values(found).some(Boolean)) return;
        setForm((old) => ({
          ...old,
          ...Object.fromEntries(Object.entries(found).filter(([k, v]) => v && !old[k as ProfileField])),
          rollNumber: old.rollNumber || legacy.rollNumber || "",
        }));
        setImportedLegacy(true);
      })
      .catch(() => { /* Older store unreachable: start from the Supabase profile. */ });
    return () => { cancelled = true; };
  }, [ready, convex]);

  useEffect(() => {
    if (saved) statusRef.current?.focus();
  }, [saved]);
  useEffect(() => {
    if (saveError) errorRef.current?.focus();
  }, [saveError]);

  function set(key: ProfileField, value: string) {
    setForm((old) => ({ ...old, [key]: value }));
    setErrors((old) => (old[key] ? { ...old, [key]: undefined } : old));
    setSaved(null);
  }

  function changeDepartment(value: string) {
    setForm((old) => ({ ...old, departmentId: value, programmeId: "" }));
    setErrors((old) => ({ ...old, departmentId: undefined, programmeId: undefined }));
    setSaved(null);
  }

  function changeProgramme(value: string) {
    set("programmeId", value);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setSaved(null);
    setSaveError("");

    const found = validateProfile(form);
    setErrors(found);
    const firstInvalid = FIELD_ORDER.find((key) => found[key]);
    if (firstInvalid) {
      document.getElementById(`profile-${firstInvalid}`)?.focus();
      return;
    }

    setBusy(true);
    try {
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user || auth.user.id !== ready.profile.userId) {
        setSaveError("Your session has ended. Sign in again, then save.");
        return;
      }
      const values = {
        full_name: form.fullName.trim(),
        student_id: form.studentId.trim() || null,
        department_id: form.departmentId,
        programme_id: form.programmeId,
        semester: Number(form.semester),
        year_of_study: form.year ? Number(form.year) : null,
        scheme: form.scheme,
        campus: form.campus.trim() || null,
        ...(rollLocked ? {} : { roll_number: form.rollNumber.trim() || null }),
      };

      // Update the row the signup trigger created. Only if there is none
      // (older accounts) insert it. Row level security limits both to the
      // signed-in user's own row.
      let result = await supabase.from("profiles").update(values).eq("id", auth.user.id).select(PROFILE_COLUMNS).maybeSingle<ProfileRow>();
      if (!result.error && !result.data) {
        result = await supabase.from("profiles").insert({ id: auth.user.id, ...values }).select(PROFILE_COLUMNS).single<ProfileRow>();
      }
      if (result.error || !result.data) {
        setSaveError(profileSaveErrorMessage(result.error));
        return;
      }

      const wasComplete = isProfileComplete({
        department_id: stored?.departmentId ?? null, programme_id: stored?.programmeId ?? null,
        semester: stored?.semester ?? null, scheme: stored?.scheme ?? null,
      });
      const savedProfile = rowToProfile(result.data, form.fullName.trim());
      setStored(savedProfile);
      setForm(profileToForm(savedProfile));
      setRollLocked(Boolean(savedProfile.rollNumber));
      setImportedLegacy(false);

      const { next, requested } = nextDestination();
      if (!wasComplete || requested) {
        setRedirectTo(next);
        setSaved("redirecting");
        window.setTimeout(() => window.location.assign(next), 1200);
      } else {
        setSaved("saved");
      }
    } catch {
      setSaveError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (profileState.status === "loading") {
    return <PageShell><section className="section"><div className="shell"><div className="authcard wide" role="status" aria-busy="true"><div className="eyebrow">Student Profile</div><h1>Loading your <em>profile.</em></h1><p>Checking your secure session before loading academic details.</p></div></div></section></PageShell>;
  }

  if (profileState.status === "unavailable") {
    return <PageShell><section className="section"><div className="shell"><div className="authcard" role="alert"><div className="eyebrow">Student Profile</div><h1>Profile could not <em>load.</em></h1><p>{profileState.message} Your account is fine; please try again.</p><div className="actions"><button className="btn primary" type="button" onClick={profileState.reload}>Try again</button><a className="btn" href="/dashboard">Back to dashboard</a></div></div></div></section></PageShell>;
  }

  if (profileState.status === "signed-out") {
    return <PageShell><section className="section"><div className="shell"><div className="authcard"><h1>Sign in to manage your profile</h1><p>Your department, programme and semester are stored against your student account.</p><a className="btn primary" href="/sign-in?next=/profile">Sign in</a></div></div></section></PageShell>;
  }

  const fieldProps = (key: ProfileField, hint?: boolean) => ({
    id: `profile-${key}`,
    name: key,
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": [errors[key] ? `profile-${key}-error` : "", hint ? `profile-${key}-hint` : ""].filter(Boolean).join(" ") || undefined,
  });
  const fieldError = (key: ProfileField) =>
    errors[key] ? <small className="field-error" id={`profile-${key}-error`}>{errors[key]}</small> : null;
  const errorCount = Object.values(errors).filter(Boolean).length;
  const complete = isProfileComplete({
    department_id: stored?.departmentId ?? null, programme_id: stored?.programmeId ?? null,
    semester: stored?.semester ?? null, scheme: stored?.scheme ?? null,
  });
  const selectedProgramme = CUSAT_PROGRAMMES.find((p) => p.id === form.programmeId);
  const maxSemester = Math.min(10, (selectedProgramme?.durationYears ?? 5) * 2);
  const maxYear = Math.min(6, selectedProgramme?.durationYears ?? 6);

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <div className="eyebrow"><i className="dot" /> Student profile</div>
          <h1>Your <em>academic identity.</em></h1>
          <p>
            {complete
              ? "Keep this up to date so resources, question papers, scholarships and Study AI start from your course."
              : "Finish this once so resources, question papers, scholarships and Study AI start from your course. Then you will go to your dashboard."}
          </p>
        </div>
      </section>

      <section className="section">
        <div className="shell">
          <div style={{ maxWidth: 720, margin: "0 auto 16px" }}>
            <ProfileGoal
              compact
              signedIn
              allowCelebrate={Boolean(saved) || complete}
              profile={{ ...(stored ?? ready!.profile), departmentId: form.departmentId || null, programme: selectedProgramme?.name ?? null, semester: form.semester ? Number(form.semester) : null, scheme: form.scheme || null }}
            />
          </div>
          <div className="authcard wide">
            {importedLegacy && (
              <div className="notice" role="status" style={{ marginBottom: 16 }}>
                <NoticeIcon kind="info" />
                <div>
                  <strong>We found details you saved earlier</strong>
                  <p>Check them below and press save to keep them.</p>
                </div>
              </div>
            )}
            {errorCount > 0 && (
              <div className="notice" role="alert" style={{ marginBottom: 16 }}>
                <NoticeIcon kind="alert" />
                <div>
                  <strong>{errorCount === 1 ? "1 field needs attention" : `${errorCount} fields need attention`}</strong>
                  <p>Fix the highlighted fields, then save again.</p>
                </div>
              </div>
            )}
            <p className="field-hint" style={{ marginBottom: 12 }}>Fields marked <b aria-hidden="true">*</b><span className="sr-only">with an asterisk</span> are required.</p>
            <form className="formgrid" onSubmit={submit} noValidate aria-busy={busy}>
              <label className="upload-field">
                <span>Full name <b aria-hidden="true">*</b></span>
                <input {...fieldProps("fullName")} value={form.fullName} onChange={(e) => set("fullName", e.target.value)} required autoComplete="name" maxLength={120} />
                {fieldError("fullName")}
              </label>
              <label className="upload-field">
                <span>Student ID</span>
                <input {...fieldProps("studentId")} value={form.studentId} onChange={(e) => set("studentId", e.target.value)} placeholder="CUSAT ID" autoComplete="off" maxLength={40} />
                {fieldError("studentId")}
              </label>
              <label className="upload-field">
                <span>Roll number</span>
                <input
                  {...fieldProps("rollNumber", rollLocked)}
                  value={form.rollNumber}
                  onChange={(e) => set("rollNumber", e.target.value)}
                  readOnly={rollLocked}
                  placeholder="Roll number"
                  autoComplete="off"
                  maxLength={40}
                />
                {rollLocked && <small className="field-hint" id="profile-rollNumber-hint">Set when you registered. Ask an admin if it needs correcting.</small>}
                {fieldError("rollNumber")}
              </label>

              <AcademicSelectors
                idPrefix="profile"
                departmentId={form.departmentId}
                programmeId={form.programmeId}
                onDepartmentChange={changeDepartment}
                onProgrammeChange={changeProgramme}
                departmentError={errors.departmentId}
                programmeError={errors.programmeId}
              />

              <label className="upload-field">
                <span>Scheme <b aria-hidden="true">*</b></span>
                <select {...fieldProps("scheme")} value={form.scheme} onChange={(e) => set("scheme", e.target.value)} required>
                  <option value="">Select scheme</option>
                  {SCHEMES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
                {fieldError("scheme")}
              </label>

              <label className="upload-field">
                <span>Semester <b aria-hidden="true">*</b></span>
                <select {...fieldProps("semester")} value={form.semester} onChange={(e) => set("semester", e.target.value)} required>
                  <option value="">Select semester</option>
                  {Array.from({ length: maxSemester }, (_, i) => (
                    <option key={i + 1} value={i + 1}>{i + 1}</option>
                  ))}
                </select>
                {fieldError("semester")}
              </label>

              <label className="upload-field">
                <span>Year of study</span>
                <select {...fieldProps("year")} value={form.year} onChange={(e) => set("year", e.target.value)}>
                  <option value="">Select year</option>
                  {Array.from({ length: maxYear }, (_, i) => (
                    <option key={i + 1} value={i + 1}>{i + 1}</option>
                  ))}
                </select>
                {fieldError("year")}
              </label>

              <label className="upload-field">
                <span>Campus</span>
                <input {...fieldProps("campus")} value={form.campus} onChange={(e) => set("campus", e.target.value)} placeholder="CUSAT campus" maxLength={80} />
                {fieldError("campus")}
              </label>

              <div className="full actions">
                <button className="btn primary" type="submit" disabled={busy || saved === "redirecting"} aria-busy={busy}>
                  {busy ? "Saving…" : complete ? "Save changes" : "Save and continue"}
                </button>
                {complete && <a className="btn" href="/dashboard">Go to dashboard</a>}
              </div>
            </form>

            {saved && (
              <div className="notice celebrate" role="status" tabIndex={-1} ref={statusRef} style={{ marginTop: 16 }}>
                <NoticeIcon kind="success" />
                <Celebrate x="36px" y="36px" />
                <div>
                  <strong>Profile saved</strong>
                  <p>
                    {saved === "redirecting"
                      ? (redirectTo === "/dashboard" ? "Taking you to your dashboard…" : "Taking you back to where you were going…")
                      : "Your academic details are saved to your account and will be here next time you sign in."}
                  </p>
                </div>
              </div>
            )}
            {saveError && (
              <div className="notice" role="alert" tabIndex={-1} ref={errorRef} style={{ marginTop: 16 }}>
                <NoticeIcon kind="alert" />
                <div>
                  <strong>Could not save</strong>
                  <p>{saveError}</p>
                  {/session/i.test(saveError) && <p><a className="text-link" href="/sign-in?next=/profile">Sign in again</a></p>}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </PageShell>
  );
}
