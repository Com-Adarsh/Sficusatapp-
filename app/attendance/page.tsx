"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import PageShell from "@/app/components/PageShell";
import { NoticeIcon } from "@/app/components/FeatureIcon";
import { EmptyState, ErrorState } from "@/app/components/States";
import { createClient } from "@/lib/supabase/client";
import { isSchemaMissing } from "@/lib/supabase/errors";
import { NOT_SET_UP_MESSAGE, useAppAccess } from "@/lib/hooks/use-app-access";
import {
  ATTENDANCE_MINIMUM, courseLabel, filterEntries, formatDay, formatPercentage, summarise,
  type AttendanceCourse, type AttendanceEntry, type AttendanceStatus,
} from "@/lib/attendance";

type RecordRow = {
  status: AttendanceStatus; note: string | null;
  attendance_sessions: { held_on: string; period_label: string; topic: string | null; attendance_courses: AttendanceCourse };
};

export default function MyAttendance() {
  const access = useAppAccess();
  const [entries, setEntries] = useState<AttendanceEntry[]>([]);
  const [courses, setCourses] = useState<AttendanceCourse[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error" | "not-set-up">("loading");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [term, setTerm] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const load = useCallback(async (uid: string) => {
    const supabase = createClient();
    const [records, enrolments] = await Promise.all([
      supabase.from("attendance_records")
        .select("status,note,attendance_sessions!inner(held_on,period_label,topic,attendance_courses!inner(id,code,title,term,department_key,semester))")
        .eq("student_id", uid),
      supabase.from("attendance_enrollments").select("attendance_courses!inner(id,code,title,term,department_key,semester)").eq("student_id", uid),
    ]);
    const error = records.error ?? enrolments.error;
    if (error) return setState(isSchemaMissing(error) ? "not-set-up" : "error");
    setEntries(((records.data ?? []) as unknown as RecordRow[]).map((r) => ({
      status: r.status, note: r.note, heldOn: r.attendance_sessions.held_on, period: r.attendance_sessions.period_label,
      topic: r.attendance_sessions.topic, course: r.attendance_sessions.attendance_courses,
    })));
    setCourses(((enrolments.data ?? []) as unknown as { attendance_courses: AttendanceCourse }[]).map((e) => e.attendance_courses));
    setUpdatedAt(new Date());
    setState("ready");
  }, []);

  // Load, then keep the numbers current: live updates when staff change a
  // mark (Supabase Realtime, filtered by RLS) and a refresh on tab focus.
  useEffect(() => {
    if (access.state !== "ready" || !access.userId) {
      if (access.state === "not-set-up") setState("not-set-up");
      return;
    }
    const uid = access.userId;
    void load(uid);
    const supabase = createClient();
    const channel = supabase
      .channel(`attendance-${uid}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "attendance_records", filter: `student_id=eq.${uid}` }, () => void load(uid))
      .subscribe();
    const onFocus = () => { if (document.visibilityState === "visible") void load(uid); };
    document.addEventListener("visibilitychange", onFocus);
    return () => { void supabase.removeChannel(channel); document.removeEventListener("visibilitychange", onFocus); };
  }, [access.state, access.userId, load]);

  const terms = useMemo(() => [...new Set(courses.map((c) => c.term).filter(Boolean) as string[])].sort(), [courses]);
  const filtered = useMemo(() => filterEntries(entries, { from, to, term }), [entries, from, to, term]);
  const visibleCourses = useMemo(() => courses.filter((c) => !term || (c.term ?? "") === term), [courses, term]);
  const summary = useMemo(() => summarise(filtered, visibleCourses), [filtered, visibleCourses]);
  const missed = useMemo(() => filtered.filter((e) => e.status !== "present").sort((a, b) => b.heldOn.localeCompare(a.heldOn)), [filtered]);
  const rangeInvalid = !!from && !!to && from > to;
  const low = summary.courses.filter((c) => c.percentage !== null && c.percentage < ATTENDANCE_MINIMUM);

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <a className="back" href="/dashboard">← Dashboard</a>
          <div className="eyebrow" style={{ marginTop: 14 }}>Academics · Attendance</div>
          <h1>Your class <em>attendance.</em></h1>
          <p>Classes attended, absences and leave for each course, from the marks your department records. Only you and your department&apos;s staff can see these.</p>
        </div>
      </section>

      <section className="section">
        <div className="shell">
          {access.state === "loading" || (access.state === "ready" && state === "loading") ? (
            <div className="goal-card skeleton" aria-busy="true" aria-label="Loading your attendance"><span className="skeleton-ring" /><span className="skeleton-lines"><i /><i /><i /></span></div>
          ) : access.state === "signed-out" ? (
            <div className="notice"><NoticeIcon kind="info" /><div><strong>Sign in to see your attendance</strong><p>Your attendance is private to your account.</p><div className="actions"><a className="btn primary" href="/sign-in?next=/attendance">Sign in</a></div></div></div>
          ) : state === "not-set-up" ? (
            <div className="notice"><NoticeIcon kind="info" /><div><strong>Attendance is not switched on yet</strong><p>{NOT_SET_UP_MESSAGE}</p></div></div>
          ) : state === "error" ? (
            <ErrorState title="Your attendance could not load">Please refresh. If it keeps failing, contact your department office.</ErrorState>
          ) : courses.length === 0 && entries.length === 0 ? (
            <EmptyState title="No courses yet">Your attendance appears here once your department coordinator adds you to a course. Ask them to enrol the email you signed in with.</EmptyState>
          ) : (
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
              {rangeInvalid && <p role="alert" className="fine" style={{ color: "var(--danger)", marginTop: 8 }}>The start date is after the end date, so no classes match.</p>}

              <div className="grid3 attendance-stats" style={{ marginTop: 18 }} aria-live="polite">
                <div className="stat"><b>{formatPercentage(summary.overall)}</b><span>Overall attendance{from || to || term ? " for this selection" : ""}</span></div>
                <div className="stat"><b>{summary.attended} / {summary.total}</b><span>Classes attended</span></div>
                <div className="stat"><b>{missed.length}</b><span>Absences and leave</span></div>
              </div>
              {low.length > 0 && (
                <div className="notice" style={{ marginTop: 18 }}><NoticeIcon kind="alert" /><div>
                  <strong>Below {ATTENDANCE_MINIMUM}% in {low.length} course{low.length === 1 ? "" : "s"}</strong>
                  <p>{low.map((c) => courseLabel(c.course)).join(", ")}. Talk to your department if you think a mark is wrong.</p>
                </div></div>
              )}

              <div className="sectionhead" style={{ marginTop: 32 }}><div><h2>By course</h2><p>Percentage = classes attended ÷ classes held × 100. Leave counts as a class not attended.{updatedAt ? ` Updated ${updatedAt.toLocaleTimeString("en-IN", { timeStyle: "short" })}.` : ""}</p></div></div>
              {summary.courses.length === 0 ? <EmptyState title="No classes in this selection">Try a wider date range or another term.</EmptyState> : (
                <div className="table-wrap">
                  <table className="table">
                    <caption className="sr-only">Attendance by course</caption>
                    <thead><tr><th scope="col">Course</th><th scope="col">Attended</th><th scope="col">Total</th><th scope="col">Absent</th><th scope="col">Leave</th><th scope="col">Attendance</th></tr></thead>
                    <tbody>
                      {summary.courses.map((c) => (
                        <tr key={c.course.id}>
                          <th scope="row">{courseLabel(c.course)}{c.course.term && <><br /><small>{c.course.term}</small></>}</th>
                          <td>{c.attended}</td>
                          <td>{c.total}</td>
                          <td>{c.absent}</td>
                          <td>{c.leave}</td>
                          <td>
                            <span className={`attendance-pct${c.percentage !== null && c.percentage < ATTENDANCE_MINIMUM ? " is-low" : ""}`}>{formatPercentage(c.percentage)}</span>
                            {c.percentage !== null && <span className="attendance-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, c.percentage)}%` }} /></span>}
                            {c.percentage !== null && c.percentage < ATTENDANCE_MINIMUM && <small> Below {ATTENDANCE_MINIMUM}%</small>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="sectionhead" style={{ marginTop: 32 }}><div><h2>Absences and leave</h2><p>Every class marked Absent or Leave in this selection.</p></div></div>
              {missed.length === 0 ? <EmptyState title="No absences or leave">You attended every marked class in this selection.</EmptyState> : (
                <ul className="list card">
                  {missed.map((e, i) => (
                    <li className="listitem" key={`${e.course.id}-${e.heldOn}-${e.period}-${i}`}>
                      <span><strong>{formatDay(e.heldOn)}</strong>{e.period ? ` · ${e.period}` : ""}<br /><small>{courseLabel(e.course)}{e.topic ? ` · ${e.topic}` : ""}{e.note ? ` · ${e.note}` : ""}</small></span>
                      <span className={`media-status media-status-${e.status === "absent" ? "rejected" : "pending"}`}>{e.status === "absent" ? "Absent" : "Leave"}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {access.state === "ready" && (access.isAdmin || access.departments.length > 0) && (
            <div className="notice" style={{ marginTop: 24 }}><NoticeIcon kind="info" /><div><strong>You record attendance for your department</strong><p><a className="text-link" href="/attendance/manage">Open attendance recording</a> to add courses, enrol students and mark classes.</p></div></div>
          )}
        </div>
      </section>
    </PageShell>
  );
}
