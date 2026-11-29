"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import PageShell from "@/app/components/PageShell";
import FeatureIcon, { NoticeIcon } from "@/app/components/FeatureIcon";
import { EmptyState, ErrorState, FormMessage } from "@/app/components/States";
import { CUSAT_DEPARTMENTS, CUSAT_DEPARTMENT_BY_ID } from "@/lib/cusat-catalog";
import { createClient } from "@/lib/supabase/client";
import { friendlyError, isSchemaMissing } from "@/lib/supabase/errors";
import { NOT_SET_UP_MESSAGE, useAppAccess } from "@/lib/hooks/use-app-access";
import {
  ATTENDANCE_MINIMUM, ATTENDANCE_STATUSES, attendancePercentage, courseLabel, formatDay, formatPercentage, todayInIndia,
  type AttendanceCourse, type AttendanceStatus,
} from "@/lib/attendance";

type Enrolment = { student_id: string; student_email: string | null; student_name: string | null; roll_number: string | null };
type Session = { id: string; held_on: string; period_label: string; topic: string | null };
type Mark = { session_id: string; student_id: string; status: AttendanceStatus };
type Msg = { kind: "success" | "error"; text: string } | null;

const deniedText = "You can't manage attendance for this course. Only the department's assigned coordinators, or an admin, can. Nothing was saved.";
const explain = (error: { code?: string; message?: string }, fallback: string) =>
  error.code === "42501" || error.code === "PGRST116" ? deniedText
    : error.code === "P0002" || error.code === "22023" ? error.message ?? fallback
    : friendlyError(error, fallback);
const studentLabel = (e: Enrolment) => e.student_name || e.student_email || e.roll_number || "Student";

export default function ManageAttendance() {
  const access = useAppAccess();
  const canStaff = access.isAdmin || access.departments.length > 0;
  const [courses, setCourses] = useState<AttendanceCourse[]>([]);
  const [coursesState, setCoursesState] = useState<"loading" | "ready" | "error" | "not-set-up">("loading");
  const [courseId, setCourseId] = useState("");
  const [roster, setRoster] = useState<Enrolment[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [courseState, setCourseState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [showNewCourse, setShowNewCourse] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [sessionForm, setSessionForm] = useState({ id: "", held_on: todayInIndia(), period_label: "", topic: "" });
  const [draft, setDraft] = useState<Record<string, AttendanceStatus>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [message, setMessage] = useState<Msg>(null);

  const myDepartments = access.isAdmin ? CUSAT_DEPARTMENTS : CUSAT_DEPARTMENTS.filter((d) => access.departments.includes(d.id));

  const loadCourses = useCallback(async () => {
    const { data, error } = await createClient().from("attendance_courses").select("id,code,title,term,department_key,semester").order("title");
    if (error) return setCoursesState(isSchemaMissing(error) ? "not-set-up" : "error");
    const all = (data ?? []) as AttendanceCourse[];
    // RLS also returns courses the user is enrolled in as a student; list only ones they manage.
    const list = access.isAdmin ? all : all.filter((c) => access.departments.includes(c.department_key));
    setCourses(list);
    setCourseId((id) => (id && list.some((c) => c.id === id) ? id : list[0]?.id ?? ""));
    setCoursesState("ready");
  }, [access.isAdmin, access.departments]);

  const loadCourse = useCallback(async (id: string) => {
    if (!id) return;
    setCourseState("loading");
    const supabase = createClient();
    const [r, s, m] = await Promise.all([
      supabase.from("attendance_enrollments").select("student_id,student_email,student_name,roll_number").eq("course_id", id),
      supabase.from("attendance_sessions").select("id,held_on,period_label,topic").eq("course_id", id).order("held_on", { ascending: false }).order("period_label"),
      supabase.from("attendance_records").select("session_id,student_id,status,attendance_sessions!inner(course_id)").eq("attendance_sessions.course_id", id),
    ]);
    if (r.error || s.error || m.error) return setCourseState("error");
    const list = (r.data ?? []) as Enrolment[];
    list.sort((a, b) => (a.roll_number ?? studentLabel(a)).localeCompare(b.roll_number ?? studentLabel(b)));
    setRoster(list);
    setSessions((s.data ?? []) as Session[]);
    setMarks(((m.data ?? []) as unknown as Mark[]).map(({ session_id, student_id, status }) => ({ session_id, student_id, status })));
    setCourseState("ready");
  }, []);

  useEffect(() => { if (access.state === "ready" && canStaff) void loadCourses(); }, [access.state, canStaff, loadCourses]);
  useEffect(() => { void loadCourse(courseId); }, [courseId, loadCourse]);
  // A fresh roster defaults everyone to Present for a new class.
  useEffect(() => { if (!sessionForm.id) setDraft(Object.fromEntries(roster.map((e) => [e.student_id, "present" as AttendanceStatus]))); }, [roster, sessionForm.id]);

  const course = courses.find((c) => c.id === courseId) ?? null;

  const perStudent = useMemo(() => Object.fromEntries(roster.map((e) => {
    const mine = marks.filter((m) => m.student_id === e.student_id);
    const attended = mine.filter((m) => m.status === "present").length;
    return [e.student_id, { attended, total: mine.length, percentage: attendancePercentage(attended, mine.length) }];
  })), [roster, marks]);

  async function createCourse(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const val = (k: string) => String(f.get(k) ?? "").trim();
    setBusy("course"); setMessage(null);
    const { data, error } = await createClient().from("attendance_courses").insert({
      department_key: val("department_key"), code: val("code") || null, title: val("title"), term: val("term") || null,
      semester: val("semester") ? Number(val("semester")) : null,
    }).select("id").single();
    setBusy(null);
    if (error) return setMessage({ kind: "error", text: explain(error, "The course could not be created.") });
    setShowNewCourse(false);
    setMessage({ kind: "success", text: `Course "${val("title")}" created. Now enrol students.` });
    await loadCourses();
    setCourseId(data.id);
  }

  async function enrol(e: FormEvent) {
    e.preventDefault();
    setBusy("enrol"); setMessage(null);
    const { error } = await createClient().rpc("attendance_enroll_student", { p_course_id: courseId, p_identifier: identifier });
    setBusy(null);
    if (error) return setMessage({ kind: "error", text: explain(error, "The student could not be enrolled.") });
    setMessage({ kind: "success", text: `${identifier.trim()} is enrolled in ${course ? courseLabel(course) : "the course"}.` });
    setIdentifier("");
    void loadCourse(courseId);
  }

  async function unenrol(s: Enrolment) {
    setBusy(`u-${s.student_id}`); setMessage(null);
    const { error } = await createClient().from("attendance_enrollments").delete().eq("course_id", courseId).eq("student_id", s.student_id).select("student_id").single();
    setBusy(null);
    if (error) return setMessage({ kind: "error", text: explain(error, "The student could not be removed.") });
    setMessage({ kind: "success", text: `${studentLabel(s)} was removed from the course.` });
    void loadCourse(courseId);
  }

  function editSession(s: Session) {
    setMessage(null);
    setSessionForm({ id: s.id, held_on: s.held_on, period_label: s.period_label, topic: s.topic ?? "" });
    const existing = Object.fromEntries(marks.filter((m) => m.session_id === s.id).map((m) => [m.student_id, m.status]));
    setDraft(Object.fromEntries(roster.map((e) => [e.student_id, (existing[e.student_id] ?? "present") as AttendanceStatus])));
    setTimeout(() => document.getElementById("mark-class")?.scrollIntoView({ block: "start" }), 0);
  }

  function resetSession() {
    setSessionForm({ id: "", held_on: todayInIndia(), period_label: "", topic: "" });
    setDraft(Object.fromEntries(roster.map((e) => [e.student_id, "present" as AttendanceStatus])));
  }

  async function saveSession(e: FormEvent) {
    e.preventDefault();
    if (!roster.length) return setMessage({ kind: "error", text: "Enrol students before marking a class." });
    setBusy("session"); setMessage(null);
    const supabase = createClient();
    const fields = { course_id: courseId, held_on: sessionForm.held_on, period_label: sessionForm.period_label.trim(), topic: sessionForm.topic.trim() || null };
    const res = sessionForm.id
      ? await supabase.from("attendance_sessions").update(fields).eq("id", sessionForm.id).select("id").single()
      : await supabase.from("attendance_sessions").insert(fields).select("id").single();
    if (res.error) {
      setBusy(null);
      return setMessage({ kind: "error", text: res.error.code === "23505"
        ? "A class with that date and period already exists. Edit it from the list below, or use a different period."
        : explain(res.error, "The class could not be saved.") });
    }
    const sessionId = res.data.id as string;
    const rows = roster.map((s) => ({ session_id: sessionId, student_id: s.student_id, status: draft[s.student_id] ?? "present" }));
    const { error } = await supabase.from("attendance_records").upsert(rows, { onConflict: "session_id,student_id" });
    setBusy(null);
    if (error) return setMessage({ kind: "error", text: explain(error, "The class was saved but the marks were not. Please try saving again.") });
    const absent = rows.filter((r) => r.status !== "present").length;
    setMessage({ kind: "success", text: `Attendance saved for ${formatDay(fields.held_on)}: ${rows.length - absent} present, ${absent} absent or on leave. Students see it straight away.` });
    resetSession();
    void loadCourse(courseId);
  }

  async function deleteSession(s: Session) {
    setBusy(`d-${s.id}`); setMessage(null);
    const { error } = await createClient().from("attendance_sessions").delete().eq("id", s.id).select("id").single();
    setBusy(null); setConfirmDelete(null);
    if (error) return setMessage({ kind: "error", text: explain(error, "The class could not be deleted.") });
    setMessage({ kind: "success", text: `The class on ${formatDay(s.held_on)} and its marks were deleted.` });
    if (sessionForm.id === s.id) resetSession();
    void loadCourse(courseId);
  }

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <a className="back" href="/attendance">← My attendance</a>
          <div className="eyebrow" style={{ marginTop: 14 }}>Academics · Record attendance</div>
          <h1>Mark class <em>attendance.</em></h1>
          <p>For department coordinators and admins. Add a course, enrol students by email or roll number, then mark each class Present, Absent or Leave.</p>
        </div>
      </section>
      <section className="section">
        <div className="shell">
          {access.state === "loading" ? <p className="fine" role="status">Checking your access…</p>
            : access.state === "signed-out" ? <div className="notice"><NoticeIcon kind="info" /><div><strong>Sign in to record attendance</strong><p><a className="text-link" href="/sign-in?next=/attendance/manage">Sign in</a> with your coordinator account.</p></div></div>
            : access.state === "not-set-up" || coursesState === "not-set-up" ? <div className="notice"><NoticeIcon kind="info" /><div><strong>Attendance is not switched on yet</strong><p>{NOT_SET_UP_MESSAGE}</p></div></div>
            : !canStaff ? <div className="notice"><NoticeIcon kind="privacy" /><div><strong>Only department coordinators and admins can record attendance</strong><p>Your account isn&apos;t assigned to a department. You can still <a className="text-link" href="/attendance">see your own attendance</a>. Coordinators get access when an admin assigns them to their department.</p></div></div>
            : (
              <>
                {message && <div style={{ marginBottom: 16 }}><FormMessage kind={message.kind}>{message.text}</FormMessage></div>}

                <div className="card attendance-filters">
                  <label style={{ flex: "1 1 260px" }}><span>Course</span>
                    <select className="field" value={courseId} onChange={(e) => { setMessage(null); resetSession(); setCourseId(e.target.value); }} disabled={!courses.length}>
                      {!courses.length && <option value="">No courses yet</option>}
                      {courses.map((c) => <option key={c.id} value={c.id}>{courseLabel(c)}{c.term ? ` (${c.term})` : ""}</option>)}
                    </select>
                  </label>
                  <button className="btn" type="button" onClick={() => setShowNewCourse((v) => !v)} aria-expanded={showNewCourse}>{showNewCourse ? "Close" : "New course"}</button>
                </div>

                {showNewCourse && (
                  <form className="form-card" style={{ marginTop: 18 }} onSubmit={createCourse} aria-labelledby="new-course-heading">
                    <div className="form-card-head"><FeatureIcon name="academic" className="form-card-icon" /><div><small>New course</small><h2 id="new-course-heading">Add a course or subject</h2><p>You can add courses only for departments you coordinate.</p></div></div>
                    <div className="formgrid">
                      <label className="full"><span>Department *</span>
                        <select className="field" name="department_key" required>{myDepartments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
                      </label>
                      <label><span>Course code</span><input className="field" name="code" maxLength={40} placeholder="e.g. CS 2301" /></label>
                      <label><span>Course title *</span><input className="field" name="title" required minLength={2} maxLength={200} placeholder="e.g. Data Structures" /></label>
                      <label><span>Academic term</span><input className="field" name="term" maxLength={80} placeholder="e.g. 2026 Odd Semester" /></label>
                      <label><span>Semester</span><input className="field" name="semester" type="number" min={1} max={12} /></label>
                    </div>
                    <div className="actions"><button className="btn primary" type="submit" disabled={busy === "course"} aria-busy={busy === "course"}>{busy === "course" ? "Creating…" : "Create course"}</button></div>
                  </form>
                )}

                {coursesState === "loading" ? <p className="fine" role="status" style={{ marginTop: 18 }}>Loading courses…</p>
                  : coursesState === "error" ? <div style={{ marginTop: 18 }}><ErrorState title="Courses could not load" /></div>
                  : !course ? <div style={{ marginTop: 18 }}><EmptyState title="No courses yet" action={<button className="btn primary" type="button" onClick={() => setShowNewCourse(true)}>Add a course</button>}>Create a course for your department to start recording attendance.</EmptyState></div>
                  : courseState === "loading" || courseState === "idle" ? <p className="fine" role="status" style={{ marginTop: 18 }}>Loading {courseLabel(course)}…</p>
                  : courseState === "error" ? <div style={{ marginTop: 18 }}><ErrorState title="This course could not load" /></div>
                  : (
                    <>
                      <p className="fine" style={{ marginTop: 12 }}>{CUSAT_DEPARTMENT_BY_ID[course.department_key]?.name ?? course.department_key}{course.term ? ` · ${course.term}` : ""}{course.semester ? ` · Semester ${course.semester}` : ""}</p>

                      <form id="mark-class" className="form-card" style={{ marginTop: 18 }} onSubmit={saveSession} aria-labelledby="mark-heading">
                        <div className="form-card-head"><FeatureIcon name="track" className="form-card-icon" /><div><small>{sessionForm.id ? "Correcting a class" : "New class"}</small><h2 id="mark-heading">{sessionForm.id ? `Edit marks for ${formatDay(sessionForm.held_on)}` : "Mark a class"}</h2><p>Everyone starts as Present. Change only the students who were absent or on leave.</p></div></div>
                        <div className="formgrid">
                          <label><span>Date *</span><input className="field" type="date" required max={todayInIndia()} value={sessionForm.held_on} onChange={(e) => setSessionForm((s) => ({ ...s, held_on: e.target.value }))} /></label>
                          <label><span>Period or hour</span><input className="field" maxLength={40} placeholder="e.g. Period 2, or 10–11 am" value={sessionForm.period_label} onChange={(e) => setSessionForm((s) => ({ ...s, period_label: e.target.value }))} /></label>
                          <label className="full"><span>Topic (optional)</span><input className="field" maxLength={200} value={sessionForm.topic} onChange={(e) => setSessionForm((s) => ({ ...s, topic: e.target.value }))} /></label>
                        </div>
                        {roster.length === 0 ? <p style={{ marginTop: 14 }}>No students are enrolled yet. Enrol them below first.</p> : (
                          <fieldset className="attendance-roster">
                            <legend>Students ({roster.length})</legend>
                            <div className="actions" style={{ marginTop: 0 }}>
                              <button className="btn ghost" type="button" onClick={() => setDraft(Object.fromEntries(roster.map((s) => [s.student_id, "present" as AttendanceStatus])))}>Mark all present</button>
                            </div>
                            {roster.map((s) => (
                              <div className="attendance-roster-row" key={s.student_id} role="radiogroup" aria-label={`Attendance for ${studentLabel(s)}`}>
                                <span><strong>{studentLabel(s)}</strong>{s.roll_number && <small> · {s.roll_number}</small>}</span>
                                <span className="attendance-choice">
                                  {ATTENDANCE_STATUSES.map((st) => (
                                    <label key={st.value} className={draft[s.student_id] === st.value ? `is-${st.value}` : undefined}>
                                      <input type="radio" name={`mark-${s.student_id}`} value={st.value} checked={draft[s.student_id] === st.value} onChange={() => setDraft((d) => ({ ...d, [s.student_id]: st.value }))} />
                                      {st.label}
                                    </label>
                                  ))}
                                </span>
                              </div>
                            ))}
                          </fieldset>
                        )}
                        <div className="actions">
                          <button className="btn primary" type="submit" disabled={busy === "session" || !roster.length} aria-busy={busy === "session"}>{busy === "session" ? "Saving…" : sessionForm.id ? "Save corrections" : "Save attendance"}</button>
                          {sessionForm.id && <button className="btn" type="button" onClick={resetSession}>Cancel editing</button>}
                        </div>
                      </form>

                      <div className="grid2" style={{ marginTop: 24, alignItems: "start" }}>
                        <div className="card">
                          <h2>Students</h2>
                          <form className="cbtx-inline-form" onSubmit={enrol}>
                            <label className="sr-only" htmlFor="enrol-id">Student email or roll number</label>
                            <input id="enrol-id" className="field" required value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="Student email or roll number" />
                            <button className="btn dark" type="submit" disabled={busy === "enrol"} aria-busy={busy === "enrol"}>Enrol</button>
                          </form>
                          {roster.length === 0 ? <p className="fine">Students must have signed up on the platform before you can enrol them.</p> : (
                            <ul className="list">
                              {roster.map((s) => {
                                const p = perStudent[s.student_id];
                                return (
                                  <li className="listitem" key={s.student_id}>
                                    <span><strong>{studentLabel(s)}</strong><br /><small>{[s.roll_number, s.student_email].filter(Boolean).join(" · ")}</small></span>
                                    <span style={{ textAlign: "right" }}>
                                      <span className={`attendance-pct${p?.percentage !== null && (p?.percentage ?? 100) < ATTENDANCE_MINIMUM ? " is-low" : ""}`}>{formatPercentage(p?.percentage ?? null)}</span>
                                      <br /><small>{p?.attended ?? 0}/{p?.total ?? 0}</small>{" "}
                                      <button className="btn ghost" type="button" disabled={busy === `u-${s.student_id}`} onClick={() => void unenrol(s)} aria-label={`Remove ${studentLabel(s)} from the course`}>Remove</button>
                                    </span>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                        <div className="card">
                          <h2>Classes</h2>
                          {sessions.length === 0 ? <p>No classes marked yet.</p> : (
                            <ul className="list">
                              {sessions.map((s) => {
                                const m = marks.filter((x) => x.session_id === s.id);
                                const present = m.filter((x) => x.status === "present").length;
                                return (
                                  <li className="listitem" key={s.id}>
                                    <span><strong>{formatDay(s.held_on)}</strong>{s.period_label ? ` · ${s.period_label}` : ""}<br /><small>{present}/{m.length} present{s.topic ? ` · ${s.topic}` : ""}</small></span>
                                    <span className="actions" style={{ marginTop: 0, flexWrap: "nowrap" }}>
                                      <button className="btn" type="button" onClick={() => editSession(s)}>Edit</button>
                                      {confirmDelete === s.id
                                        ? <button className="btn dark" type="button" disabled={busy === `d-${s.id}`} onClick={() => void deleteSession(s)}>Confirm delete</button>
                                        : <button className="btn ghost" type="button" onClick={() => setConfirmDelete(s.id)} aria-label={`Delete the class on ${formatDay(s.held_on)}`}>Delete</button>}
                                    </span>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      </div>
                    </>
                  )}
              </>
            )}
        </div>
      </section>
    </PageShell>
  );
}
