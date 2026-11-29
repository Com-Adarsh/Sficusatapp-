"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import PageShell from "@/app/components/PageShell";
import FeatureIcon, { NoticeIcon } from "@/app/components/FeatureIcon";
import { EmptyState, ErrorState, FormMessage } from "@/app/components/States";
import { createClient } from "@/lib/supabase/client";
import { friendlyError, isSchemaMissing } from "@/lib/supabase/errors";
import {
  ATTENDANCE_MINIMUM, ATTENDANCE_STATUSES, classesToSpare, courseLabel, filterByDate, formatDay, formatPercentage, summarise, todayInIndia,
  type AttendanceCourse, type AttendanceEntry, type AttendanceStatus,
} from "@/lib/attendance";

const NOT_SET_UP = "Attendance tracking is not switched on in the database yet. Run migration 0018_student_attendance_tracker.sql in Supabase to turn it on.";
const COURSE_COLUMNS = "id,code,title,term,semester,prior_attended,prior_total";
const ENTRY_COLUMNS = "id,course_id,held_on,period_label,status,note";
const EMPTY_COURSE = { code: "", title: "", term: "", semester: "", prior_attended: "0", prior_total: "0" };
const STATUS_LABEL: Record<AttendanceStatus, string> = { present: "Present", absent: "Absent", leave: "Leave" };
const STATUS_CLASS: Record<AttendanceStatus, string> = { present: "approved", absent: "rejected", leave: "pending" };

type Msg = { kind: "success" | "error"; text: string } | null;

/** Next free period label for a course and day: "", then "Class 2", "Class 3"… */
function nextPeriod(entries: AttendanceEntry[], courseId: string, day: string) {
  const used = new Set(entries.filter((e) => e.course_id === courseId && e.held_on === day).map((e) => e.period_label));
  if (!used.has("")) return "";
  for (let n = 2; ; n++) if (!used.has(`Class ${n}`)) return `Class ${n}`;
}

export default function MyAttendance() {
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [courses, setCourses] = useState<AttendanceCourse[]>([]);
  const [entries, setEntries] = useState<AttendanceEntry[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error" | "not-set-up">("loading");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [term, setTerm] = useState("");
  const [courseForm, setCourseForm] = useState<typeof EMPTY_COURSE & { id?: string } | null>(null);
  const [log, setLog] = useState({ course_id: "", held_on: todayInIndia(), period_label: "", status: "present" as AttendanceStatus, note: "" });
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [message, setMessage] = useState<Msg>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    const [c, e] = await Promise.all([
      supabase.from("student_courses").select(COURSE_COLUMNS).order("created_at"),
      supabase.from("student_attendance").select(ENTRY_COLUMNS).order("held_on", { ascending: false }).order("period_label").limit(5000),
    ]);
    const error = c.error ?? e.error;
    if (error) return setState(isSchemaMissing(error) ? "not-set-up" : "error");
    const list = (c.data ?? []) as AttendanceCourse[];
    setCourses(list);
    setEntries((e.data ?? []) as AttendanceEntry[]);
    setLog((l) => ({ ...l, course_id: list.some((x) => x.id === l.course_id) ? l.course_id : list[0]?.id ?? "" }));
    setState("ready");
  }, []);

  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => {
      setUserId(data.user?.id ?? null);
      if (data.user) void load();
    });
  }, [load]);

  const terms = useMemo(() => [...new Set(courses.map((c) => c.term).filter(Boolean) as string[])].sort(), [courses]);
  const shownCourses = useMemo(() => courses.filter((c) => !term || c.term === term), [courses, term]);
  const shownIds = useMemo(() => new Set(shownCourses.map((c) => c.id)), [shownCourses]);
  const filtered = useMemo(() => filterByDate(entries, from, to).filter((e) => shownIds.has(e.course_id)), [entries, from, to, shownIds]);
  const dated = !!(from || to);
  const summary = useMemo(() => summarise(filtered, shownCourses, { includePrior: !dated }), [filtered, shownCourses, dated]);
  const missed = filtered.filter((e) => e.status !== "present");
  const byId = useMemo(() => Object.fromEntries(courses.map((c) => [c.id, c])), [courses]);
  const low = summary.courses.filter((c) => c.percentage !== null && c.percentage < ATTENDANCE_MINIMUM);

  async function saveCourse(e: FormEvent) {
    e.preventDefault();
    if (!courseForm) return;
    const attended = Number(courseForm.prior_attended || 0), total = Number(courseForm.prior_total || 0);
    if (attended > total) return setMessage({ kind: "error", text: "Earlier classes attended can't be more than earlier classes held." });
    setBusy("course"); setMessage(null);
    const row = {
      code: courseForm.code.trim() || null, title: courseForm.title.trim(), term: courseForm.term.trim() || null,
      semester: courseForm.semester ? Number(courseForm.semester) : null, prior_attended: attended, prior_total: total,
    };
    const supabase = createClient();
    const res = courseForm.id
      ? await supabase.from("student_courses").update(row).eq("id", courseForm.id).select("id").single()
      : await supabase.from("student_courses").insert(row).select("id").single();
    setBusy(null);
    if (res.error) return setMessage({ kind: "error", text: friendlyError(res.error, "The course could not be saved.") });
    setMessage({ kind: "success", text: courseForm.id ? `Updated ${row.title}.` : `Added ${row.title}. Now log your classes for it.` });
    if (!courseForm.id) setLog((l) => ({ ...l, course_id: res.data.id }));
    setCourseForm(null);
    void load();
  }

  async function deleteCourse(c: AttendanceCourse) {
    setBusy(`dc-${c.id}`); setMessage(null);
    const { error } = await createClient().from("student_courses").delete().eq("id", c.id);
    setBusy(null); setConfirmDelete(null);
    if (error) return setMessage({ kind: "error", text: friendlyError(error) });
    setMessage({ kind: "success", text: `Removed ${courseLabel(c)} and its classes.` });
    void load();
  }

  async function addEntry(courseId: string, day: string, period: string, status: AttendanceStatus, note: string | null) {
    const { error } = await createClient().from("student_attendance").insert({ course_id: courseId, held_on: day, period_label: period, status, note });
    if (error) {
      return setMessage({ kind: "error", text: error.code === "23505"
        ? `You already logged a class for ${courseLabel(byId[courseId] ?? { code: null, title: "this course" })} on ${formatDay(day)}${period ? ` (${period})` : ""}. Change it in the list below, or give this one a different period.`
        : friendlyError(error, "The class could not be saved.") });
    }
    setMessage({ kind: "success", text: `${STATUS_LABEL[status]} logged for ${courseLabel(byId[courseId] ?? { code: null, title: "the course" })} on ${formatDay(day)}.` });
    void load();
  }

  async function submitLog(e: FormEvent) {
    e.preventDefault();
    if (!log.course_id) return;
    setBusy("log"); setMessage(null);
    await addEntry(log.course_id, log.held_on, log.period_label.trim(), log.status, log.note.trim() || null);
    setBusy(null);
    setLog((l) => ({ ...l, period_label: "", note: "" }));
  }

  async function quickLog(c: AttendanceCourse, status: AttendanceStatus) {
    const day = todayInIndia();
    setBusy(`q-${c.id}`); setMessage(null);
    await addEntry(c.id, day, nextPeriod(entries, c.id, day), status, null);
    setBusy(null);
  }

  async function changeEntry(entry: AttendanceEntry, status: AttendanceStatus) {
    setBusy(`e-${entry.id}`); setMessage(null);
    const { error } = await createClient().from("student_attendance").update({ status }).eq("id", entry.id);
    setBusy(null);
    if (error) return setMessage({ kind: "error", text: friendlyError(error) });
    void load();
  }

  async function deleteEntry(entry: AttendanceEntry) {
    setBusy(`e-${entry.id}`); setMessage(null);
    const { error } = await createClient().from("student_attendance").delete().eq("id", entry.id);
    setBusy(null);
    if (error) return setMessage({ kind: "error", text: friendlyError(error) });
    void load();
  }

  const entryRow = (e: AttendanceEntry) => {
    const c = byId[e.course_id];
    return (
      <li className="listitem" key={e.id}>
        <span><strong>{formatDay(e.held_on)}</strong>{e.period_label ? ` · ${e.period_label}` : ""}<br /><small>{c ? courseLabel(c) : "Course"}{e.note ? ` · ${e.note}` : ""}</small></span>
        <span className="attendance-entry-actions">
          <span className={`media-status media-status-${STATUS_CLASS[e.status]}`}>{STATUS_LABEL[e.status]}</span>
          <label className="sr-only" htmlFor={`st-${e.id}`}>Change status for {formatDay(e.held_on)}</label>
          <select id={`st-${e.id}`} className="field" value={e.status} disabled={busy === `e-${e.id}`} onChange={(ev) => void changeEntry(e, ev.target.value as AttendanceStatus)}>
            {ATTENDANCE_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
          <button className="btn ghost" type="button" disabled={busy === `e-${e.id}`} onClick={() => void deleteEntry(e)} aria-label={`Delete the class on ${formatDay(e.held_on)}`}>Delete</button>
        </span>
      </li>
    );
  };

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <a className="back" href="/dashboard">← Dashboard</a>
          <div className="eyebrow" style={{ marginTop: 14 }}>Academics · Attendance tracker</div>
          <h1>Track your <em>attendance.</em></h1>
          <p>Add your courses, log each class as Present, Absent or Leave, and always know your percentage. Only you can see your tracker.</p>
        </div>
      </section>

      <section className="section">
        <div className="shell">
          {message && <div style={{ marginBottom: 16 }}><FormMessage kind={message.kind}>{message.text}</FormMessage></div>}

          {userId === undefined || (userId && state === "loading") ? (
            <div className="goal-card skeleton" aria-busy="true" aria-label="Loading your attendance"><span className="skeleton-ring" /><span className="skeleton-lines"><i /><i /><i /></span></div>
          ) : userId === null ? (
            <div className="notice"><NoticeIcon kind="info" /><div><strong>Sign in to track your attendance</strong><p>Your courses and classes are saved to your account and visible only to you.</p><div className="actions"><a className="btn primary" href="/sign-in?next=/attendance">Sign in</a></div></div></div>
          ) : state === "not-set-up" ? (
            <div className="notice"><NoticeIcon kind="info" /><div><strong>Attendance tracking is not switched on yet</strong><p>{NOT_SET_UP}</p></div></div>
          ) : state === "error" ? (
            <ErrorState title="Your attendance could not load">Please refresh and try again.</ErrorState>
          ) : (
            <>
              {courses.length > 0 && (
                <>
                  <form className="card attendance-filters" onSubmit={(e) => e.preventDefault()} aria-label="Filter attendance">
                    {terms.length > 0 && (
                      <label><span>Term</span>
                        <select className="field" value={term} onChange={(e) => setTerm(e.target.value)}>
                          <option value="">All terms</option>
                          {terms.map((t) => <option key={t} value={t}>{t}</option>)}
                        </select>
                      </label>
                    )}
                    <label><span>From</span><input className="field" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label>
                    <label><span>To</span><input className="field" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>
                    {(from || to || term) && <button className="btn ghost" type="button" onClick={() => { setFrom(""); setTo(""); setTerm(""); }}>Clear filters</button>}
                  </form>
                  {dated && <p className="fine" style={{ marginTop: 8 }}>With a date range, only classes you logged in that range are counted. Earlier totals you entered for a course have no dates, so they are left out.</p>}

                  <div className="grid3 attendance-stats" style={{ marginTop: 18 }} aria-live="polite">
                    <div className="stat"><b>{formatPercentage(summary.overall)}</b><span>Overall attendance{dated || term ? " for this selection" : ""}</span></div>
                    <div className="stat"><b>{summary.attended} / {summary.total}</b><span>Classes attended</span></div>
                    <div className="stat"><b>{missed.length}</b><span>Absences and leave logged</span></div>
                  </div>
                  {low.length > 0 && (
                    <div className="notice" style={{ marginTop: 18 }}><NoticeIcon kind="alert" /><div>
                      <strong>Below {ATTENDANCE_MINIMUM}% in {low.length} course{low.length === 1 ? "" : "s"}</strong>
                      <p>{low.map((c) => courseLabel(c.course)).join(", ")}.</p>
                    </div></div>
                  )}
                </>
              )}

              <div className="sectionhead" style={{ marginTop: 32 }}>
                <div><h2>Your courses</h2><p>Percentage = classes attended ÷ classes held × 100. Leave counts as a class not attended.</p></div>
                <button className="btn primary" type="button" onClick={() => { setMessage(null); setCourseForm({ ...EMPTY_COURSE }); }}>Add course</button>
              </div>

              {courseForm && (
                <form className="form-card" style={{ marginBottom: 20 }} onSubmit={saveCourse} aria-labelledby="course-form-heading">
                  <div className="form-card-head"><FeatureIcon name="academic" className="form-card-icon" /><div><small>Your tracker</small><h2 id="course-form-heading">{courseForm.id ? "Edit course" : "Add a course"}</h2><p>Already part-way through the semester? Enter the classes held and attended so far.</p></div></div>
                  <div className="formgrid">
                    <label><span>Course title *</span><input className="field" required minLength={2} maxLength={200} value={courseForm.title} onChange={(e) => setCourseForm((f) => f && { ...f, title: e.target.value })} placeholder="e.g. Data Structures" /></label>
                    <label><span>Course code</span><input className="field" maxLength={40} value={courseForm.code} onChange={(e) => setCourseForm((f) => f && { ...f, code: e.target.value })} placeholder="e.g. CS 2301" /></label>
                    <label><span>Term</span><input className="field" maxLength={80} value={courseForm.term} onChange={(e) => setCourseForm((f) => f && { ...f, term: e.target.value })} placeholder="e.g. 2026 Odd Semester" /></label>
                    <label><span>Semester</span><input className="field" type="number" min={1} max={12} value={courseForm.semester} onChange={(e) => setCourseForm((f) => f && { ...f, semester: e.target.value })} /></label>
                    <label><span>Classes held so far (before logging here)</span><input className="field" type="number" min={0} max={2000} value={courseForm.prior_total} onChange={(e) => setCourseForm((f) => f && { ...f, prior_total: e.target.value })} /></label>
                    <label><span>Classes attended so far</span><input className="field" type="number" min={0} max={Number(courseForm.prior_total) || 0} value={courseForm.prior_attended} onChange={(e) => setCourseForm((f) => f && { ...f, prior_attended: e.target.value })} /></label>
                  </div>
                  <div className="actions">
                    <button className="btn primary" type="submit" disabled={busy === "course"} aria-busy={busy === "course"}>{busy === "course" ? "Saving…" : courseForm.id ? "Save course" : "Add course"}</button>
                    <button className="btn" type="button" onClick={() => setCourseForm(null)}>Cancel</button>
                  </div>
                </form>
              )}

              {courses.length === 0 ? (
                !courseForm && <EmptyState title="No courses yet" action={<button className="btn primary" type="button" onClick={() => setCourseForm({ ...EMPTY_COURSE })}>Add your first course</button>}>Add the courses you are taking this semester, then log each class to see your attendance percentage.</EmptyState>
              ) : (
                <ul className="attendance-courses">
                  {summary.courses.map((s) => {
                    const c = s.course;
                    const spare = classesToSpare(s.attended, s.total);
                    const isLow = s.percentage !== null && s.percentage < ATTENDANCE_MINIMUM;
                    return (
                      <li className="card attendance-course" key={c.id}>
                        <div className="attendance-course-head">
                          <div>
                            <h3>{courseLabel(c)}</h3>
                            <p className="fine">{[c.term, c.semester ? `Semester ${c.semester}` : null].filter(Boolean).join(" · ") || "No term set"}</p>
                          </div>
                          <div className="attendance-course-pct">
                            <span className={`attendance-pct${isLow ? " is-low" : ""}`}>{formatPercentage(s.percentage)}</span>
                            <small>{s.attended} of {s.total} attended</small>
                          </div>
                        </div>
                        {s.percentage !== null && <span className="attendance-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, s.percentage)}%`, background: isLow ? "var(--danger)" : undefined }} /></span>}
                        <p className="fine" style={{ marginTop: 8 }}>
                          {s.absent} absent · {s.leave} leave{!dated && c.prior_total ? ` · includes ${c.prior_attended}/${c.prior_total} from before` : ""}
                          {s.total > 0 && (spare >= 0
                            ? ` · You can miss ${spare} more class${spare === 1 ? "" : "es"} and stay at ${ATTENDANCE_MINIMUM}%.`
                            : ` · Attend the next ${-spare} class${spare === -1 ? "" : "es"} to reach ${ATTENDANCE_MINIMUM}%.`)}
                        </p>
                        <div className="actions attendance-quick" role="group" aria-label={`Log today's class for ${courseLabel(c)}`}>
                          <span className="fine">Today:</span>
                          {ATTENDANCE_STATUSES.map((st) => (
                            <button key={st.value} className={`btn${st.value === "present" ? " primary" : ""}`} type="button" disabled={busy === `q-${c.id}`} aria-busy={busy === `q-${c.id}`} onClick={() => void quickLog(c, st.value)}>{st.label}</button>
                          ))}
                          <span className="attendance-course-edit">
                            <button className="btn ghost" type="button" onClick={() => { setMessage(null); setCourseForm({ id: c.id, code: c.code ?? "", title: c.title, term: c.term ?? "", semester: c.semester ? String(c.semester) : "", prior_attended: String(c.prior_attended), prior_total: String(c.prior_total) }); }}>Edit</button>
                            {confirmDelete === c.id
                              ? <button className="btn dark" type="button" disabled={busy === `dc-${c.id}`} onClick={() => void deleteCourse(c)}>Confirm remove</button>
                              : <button className="btn ghost" type="button" onClick={() => setConfirmDelete(c.id)} aria-label={`Remove ${courseLabel(c)}`}>Remove</button>}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {courses.length > 0 && (
                <form className="form-card" style={{ marginTop: 28 }} onSubmit={submitLog} aria-labelledby="log-heading">
                  <div className="form-card-head"><FeatureIcon name="schedule" className="form-card-icon" /><div><small>Log a class</small><h2 id="log-heading">Add a class on any date</h2><p>For past classes, or when you have more than one class of a course in a day.</p></div></div>
                  <div className="formgrid">
                    <label className="full"><span>Course *</span>
                      <select className="field" required value={log.course_id} onChange={(e) => setLog((l) => ({ ...l, course_id: e.target.value }))}>
                        {courses.map((c) => <option key={c.id} value={c.id}>{courseLabel(c)}</option>)}
                      </select>
                    </label>
                    <label><span>Date *</span><input className="field" type="date" required max={todayInIndia()} value={log.held_on} onChange={(e) => setLog((l) => ({ ...l, held_on: e.target.value }))} /></label>
                    <label><span>Period or hour</span><input className="field" maxLength={40} value={log.period_label} onChange={(e) => setLog((l) => ({ ...l, period_label: e.target.value }))} placeholder="e.g. Period 2" /></label>
                    <fieldset className="full attendance-choice-field">
                      <legend>Status *</legend>
                      <span className="attendance-choice">
                        {ATTENDANCE_STATUSES.map((st) => (
                          <label key={st.value} className={log.status === st.value ? `is-${st.value}` : undefined}>
                            <input type="radio" name="status" value={st.value} checked={log.status === st.value} onChange={() => setLog((l) => ({ ...l, status: st.value }))} />
                            {st.label}
                          </label>
                        ))}
                      </span>
                    </fieldset>
                    <label className="full"><span>Note (optional)</span><input className="field" maxLength={200} value={log.note} onChange={(e) => setLog((l) => ({ ...l, note: e.target.value }))} placeholder="e.g. Medical leave" /></label>
                  </div>
                  <div className="actions"><button className="btn primary" type="submit" disabled={busy === "log"} aria-busy={busy === "log"}>{busy === "log" ? "Saving…" : "Log class"}</button></div>
                </form>
              )}

              {courses.length > 0 && (
                <>
                  <div className="sectionhead" style={{ marginTop: 32 }}><div><h2>Absences and leave</h2><p>Every class you logged as Absent or Leave{dated || term ? " in this selection" : ""}.</p></div></div>
                  {missed.length === 0 ? <EmptyState title="No absences or leave logged">Nice. Every class you logged here, you attended.</EmptyState>
                    : <ul className="list card">{missed.map(entryRow)}</ul>}

                  {filtered.length > 0 && (
                    <details className="card" style={{ marginTop: 18 }}>
                      <summary><strong>All logged classes ({filtered.length})</strong></summary>
                      <ul className="list" style={{ marginTop: 10 }}>{filtered.map(entryRow)}</ul>
                    </details>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </section>
    </PageShell>
  );
}
