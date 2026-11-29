"use client";
import { NoticeIcon } from "@/app/components/FeatureIcon";

import PageShell from "../components/PageShell";
import AcademicSelectors from "../components/AcademicSelectors";
import { api } from "@/lib/convex-api";
import { useOptionalConvex } from "../ConvexClientProvider";
import { useAcademicProfile } from "@/lib/hooks/use-academic-profile";
import { useEffect, useState } from "react";
import { CUSAT_DEPARTMENTS, CUSAT_PROGRAMMES } from "@/lib/cusat-catalog";
import ProfileGoal from "../components/ProfileGoal";
import Celebrate from "../components/Celebrate";

export default function Profile() {
  const convex = useOptionalConvex();
  const profileState = useAcademicProfile();
  const signedIn = profileState.status === "loading" ? null : profileState.status !== "signed-out";
  const profile = profileState.status === "ready" ? profileState.profile : null;
  const [departments, setDepartments] = useState<{ legacyId: string; name: string }[] | undefined>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [form, setForm] = useState({
    fullName: "",
    studentId: "",
    rollNumber: "",
    departmentId: "",
    programmeId: "",
    programme: "",
    semester: "",
    year: "",
    scheme: "",
    campus: "",
  });

  useEffect(() => {
    if (!convex || profileState.status !== "ready") return;
    convex.query(api.platform.listDepartments, {})
      .then((rows) => setDepartments(rows as { legacyId: string; name: string }[]))
      .catch(() => setDepartments([]));
  }, [convex, profileState.status]);

  useEffect(() => {
    if (!profile) return;

    const legacyDepartmentName = departments?.find(
      (department: { legacyId: string; name: string }) =>
        department.legacyId === profile.departmentId,
    )?.name;
    const canonicalDepartmentId = CUSAT_DEPARTMENTS.find(
      (department) =>
        department.id === profile.departmentId ||
        department.name === legacyDepartmentName,
    )?.id;
    const matchedProgramme =
      CUSAT_PROGRAMMES.find(
        (programme) =>
          programme.departmentId === (canonicalDepartmentId ?? profile.departmentId) &&
          programme.name === profile.programme,
      ) ??
      CUSAT_PROGRAMMES.find((programme) => programme.name === profile.programme);

    setForm({
      fullName: profile.fullName,
      studentId: profile.studentId ?? "",
      rollNumber: profile.rollNumber ?? "",
      departmentId: matchedProgramme?.departmentId ?? canonicalDepartmentId ?? profile.departmentId ?? "",
      programmeId: matchedProgramme?.id ?? "",
      programme: matchedProgramme?.name ?? profile.programme ?? "",
      semester: profile.semester?.toString() ?? "",
      year: profile.year?.toString() ?? "",
      scheme: profile.scheme ?? "",
      campus: profile.campus ?? "",
    });
  }, [profile, departments]);

  const set = (key: keyof typeof form, value: string) =>
    setForm((old) => ({ ...old, [key]: value }));

  function changeDepartment(value: string) {
    setForm((old) => ({
      ...old,
      departmentId: value,
      programmeId: "",
      programme: "",
    }));
  }

  function changeProgramme(value: string) {
    const selected = CUSAT_PROGRAMMES.find((programme) => programme.id === value);
    setForm((old) => ({
      ...old,
      programmeId: value,
      programme: selected?.name ?? "",
    }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setSaved(false);
    setError("");
    try {
      if (!convex) throw new Error("The profile service is not configured.");
      await convex.mutation(api.platform.saveAcademicProfile, {
        studentId: form.studentId || undefined,
        rollNumber: form.rollNumber || undefined,
        departmentId: form.departmentId || undefined,
        programme: form.programme || undefined,
        semester: form.semester ? Number(form.semester) : undefined,
        year: form.year ? Number(form.year) : undefined,
        scheme: form.scheme || undefined,
        campus: form.campus || undefined,
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save profile.");
    } finally {
      setBusy(false);
    }
  }

  if (signedIn === null) {
    return <PageShell><section className="section"><div className="shell"><div className="authcard wide"><div className="eyebrow">Student Profile</div><h1>Connecting your <em>student account.</em></h1><p>Checking your secure session before loading academic details.</p></div></div></section></PageShell>;
  }

  if (profileState.status === "unavailable") {
    return <PageShell><section className="section"><div className="shell"><div className="authcard" role="alert"><div className="eyebrow">Student Profile</div><h1>Profile service <em>unavailable.</em></h1><p>{profileState.message} Your account is fine; please try again in a few minutes.</p><div className="actions"><button className="btn primary" type="button" onClick={profileState.reload}>Try again</button><a className="btn" href="/dashboard">Back to dashboard</a></div></div></div></section></PageShell>;
  }

  if (signedIn === false) {
    return <PageShell><section className="section"><div className="shell"><div className="authcard"><h2>Sign in to manage your profile</h2><p>Your department, programme and semester are stored against your student account.</p><a className="btn primary" href="/sign-in?next=/profile">Sign in</a></div></div></section></PageShell>;
  }

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <div className="eyebrow"><i className="dot" /> Student profile</div>
          <h1>Your <em>academic identity.</em></h1>
          <p>
            Set this once so resources, question papers, scholarships and Study AI
            start from your course.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="shell">
          <div style={{ maxWidth: 720, margin: "0 auto 16px" }}>
            <ProfileGoal
              compact
              signedIn
              allowCelebrate={saved || Boolean(profile?.departmentId && profile?.programme && profile?.semester && profile?.scheme)}
              profile={{ fullName: form.fullName, departmentId: form.departmentId || null, programme: form.programme || null, semester: form.semester ? Number(form.semester) : null, scheme: form.scheme || null }}
            />
          </div>
          <div className="authcard wide">
            <form className="formgrid" onSubmit={submit}>
              <label>
                Full name
                <input value={form.fullName} readOnly />
              </label>
              <label>
                Student ID
                <input
                  value={form.studentId}
                  onChange={(e) => set("studentId", e.target.value)}
                  placeholder="CUSAT ID"
                />
              </label>
              <label>
                Roll number
                <input
                  value={form.rollNumber}
                  onChange={(e) => set("rollNumber", e.target.value)}
                  placeholder="Roll number"
                />
              </label>

              <AcademicSelectors
                departmentId={form.departmentId}
                programmeId={form.programmeId}
                onDepartmentChange={changeDepartment}
                onProgrammeChange={changeProgramme}
              />

              <label>
                Scheme
                <select value={form.scheme} onChange={(e) => set("scheme", e.target.value)}>
                  <option value="">Select scheme</option>
                  <option value="2019">2019</option>
                  <option value="2024">2024</option>
                  <option value="other">Other</option>
                </select>
              </label>

              <label>
                Semester
                <select value={form.semester} onChange={(e) => set("semester", e.target.value)}>
                  <option value="">Select semester</option>
                  {Array.from({ length: 10 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>{i + 1}</option>
                  ))}
                </select>
              </label>

              <label>
                Year of study
                <select value={form.year} onChange={(e) => set("year", e.target.value)}>
                  <option value="">Select year</option>
                  {Array.from({ length: 6 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>{i + 1}</option>
                  ))}
                </select>
              </label>

              <label>
                Campus
                <input
                  value={form.campus}
                  onChange={(e) => set("campus", e.target.value)}
                  placeholder="CUSAT campus"
                />
              </label>

              <div className="full">
                <button className="btn primary" disabled={busy} aria-busy={busy}>
                  {busy ? "Saving…" : "Save academic profile"}
                </button>
              </div>
            </form>

            {saved && (
              <div className="notice celebrate" role="status" style={{ marginTop: 16 }}>
                <NoticeIcon kind="success" />
                <Celebrate x="36px" y="36px" />
                <div>
                  <strong>Profile saved</strong>
                  <p>Your academic context is now available to the dashboard and future personalised modules.</p>
                </div>
              </div>
            )}
            {error && (
              <div className="notice" style={{ marginTop: 16 }}>
                <NoticeIcon kind="alert" />
                <div>
                  <strong>Could not save</strong>
                  <p>{error}</p>
                  <p>Make sure you are signed in before saving.</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </PageShell>
  );
}
