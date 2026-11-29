"use client";

import { useEffect, useMemo, useState } from "react";
import PageShell from "@/app/components/PageShell";
import { createClient } from "@/lib/supabase/client";
import { friendlyError, isSchemaMissing } from "@/lib/supabase/errors";
import {
  CBT_BASE, SUBJECTS, SUBJECT_LABEL, accuracy, clearLocalHistory, formatDuration, loadLocalHistory,
  type LocalHistoryEntry, type SubjectScore, type Subject,
} from "@/lib/cbt";

type Row = {
  id: string; slug: string; title: string; mode: "exam" | "practice"; score: number; max_score: number;
  correct: number; wrong: number; skipped: number; time_taken_seconds: number; submitted_at: string;
  subjects?: Partial<Record<Subject, SubjectScore>>;
};

type DbRow = {
  id: string; mode: "exam" | "practice"; score: number; max_score: number; correct_count: number; wrong_count: number;
  skipped_count: number; time_taken_seconds: number; submitted_at: string; subject_breakdown: Partial<Record<Subject, SubjectScore>>;
  cbt_papers: { slug: string; title: string } | { slug: string; title: string }[] | null;
};

const fromLocal = (e: LocalHistoryEntry): Row => ({ ...e });

export default function History() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [local, setLocal] = useState<Row[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLocal(loadLocalHistory().map(fromLocal));
    (async () => {
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getUser();
      setSignedIn(!!auth.user);
      if (auth.user) {
        const { data, error: qErr } = await supabase
          .from("cbt_attempts")
          .select("id,mode,score,max_score,correct_count,wrong_count,skipped_count,time_taken_seconds,submitted_at,subject_breakdown,cbt_papers(slug,title)")
          .order("submitted_at", { ascending: false })
          .limit(100);
        if (qErr) setError(isSchemaMissing(qErr) ? "Result tracking is not set up on the server yet." : friendlyError(qErr));
        setRows(((data ?? []) as unknown as DbRow[]).map((r) => {
          const p = Array.isArray(r.cbt_papers) ? r.cbt_papers[0] : r.cbt_papers;
          return {
            id: r.id, slug: p?.slug ?? "", title: p?.title ?? "Removed paper", mode: r.mode, score: Number(r.score), max_score: Number(r.max_score),
            correct: r.correct_count, wrong: r.wrong_count, skipped: r.skipped_count, time_taken_seconds: r.time_taken_seconds,
            submitted_at: r.submitted_at, subjects: r.subject_breakdown,
          };
        }));
      }
      setLoading(false);
    })();
  }, []);

  const exams = rows.filter((r) => r.mode === "exam");
  const stats = useMemo(() => {
    if (!exams.length) return null;
    const pct = exams.map((r) => (r.max_score ? (r.score / r.max_score) * 100 : 0));
    const subj: Partial<Record<Subject, { correct: number; wrong: number }>> = {};
    for (const r of exams) for (const s of SUBJECTS) {
      const b = r.subjects?.[s];
      if (b) subj[s] = { correct: (subj[s]?.correct ?? 0) + b.correct, wrong: (subj[s]?.wrong ?? 0) + b.wrong };
    }
    return {
      attempts: exams.length,
      best: Math.round(Math.max(...pct)),
      average: Math.round(pct.reduce((a, b) => a + b, 0) / pct.length),
      subj,
    };
  }, [exams]);

  async function remove(id: string) {
    const { error: dErr } = await createClient().from("cbt_attempts").delete().eq("id", id);
    if (dErr) { setError(friendlyError(dErr)); return; }
    setRows((xs) => xs.filter((x) => x.id !== id));
  }

  const table = (list: Row[], canDelete: boolean) => (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th scope="col">Paper</th><th scope="col">Mode</th><th scope="col">Score</th><th scope="col">Correct / wrong / skipped</th><th scope="col">Accuracy</th><th scope="col">Time</th><th scope="col">Date</th>{canDelete && <th scope="col"><span className="sr-only">Actions</span></th>}</tr></thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.id}>
              <th scope="row">{r.slug ? <a className="text-link" href={`${CBT_BASE}/${r.mode === "exam" ? "exam" : "practice"}/${r.slug}`}>{r.title}</a> : r.title}</th>
              <td>{r.mode === "exam" ? "Mock exam" : "Practice"}</td>
              <td><strong>{r.score}</strong> / {r.max_score}</td>
              <td>{r.correct} / {r.wrong} / {r.skipped}</td>
              <td>{accuracy(r.correct, r.wrong)}%</td>
              <td>{r.mode === "exam" ? formatDuration(r.time_taken_seconds) : "—"}</td>
              <td>{new Date(r.submitted_at).toLocaleDateString()}</td>
              {canDelete && <td><button className="cbtx-link" type="button" onClick={() => void remove(r.id)} aria-label={`Delete attempt on ${r.title}`}>Delete</button></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <a className="back" href={CBT_BASE}>← All papers</a>
          <div className="eyebrow" style={{ marginTop: 14 }}>CBT · My results</div>
          <h1>Track your <em>progress.</em></h1>
          <p>Every mock exam and practice session you finish, with subject-wise accuracy.</p>
        </div>
      </section>
      <section className="section">
        <div className="shell">
          {loading && <p className="cbtx-muted" role="status">Loading your results…</p>}
          {error && <div className="notice" role="alert"><div><strong>Could not load results</strong><p>{error}</p></div></div>}

          {signedIn && stats && (
            <>
              <div className="cbtx-stats">
                <div className="stat"><b>{stats.attempts}</b><span>mock exams taken</span></div>
                <div className="stat"><b>{stats.best}%</b><span>best score</span></div>
                <div className="stat"><b>{stats.average}%</b><span>average score</span></div>
                <div className="stat"><b>{exams[0] ? `${exams[0].score}` : "—"}</b><span>latest score</span></div>
              </div>
              <h2 className="cbtx-h2">Accuracy by subject</h2>
              <div className="grid3">
                {SUBJECTS.map((s) => {
                  const b = stats.subj[s];
                  if (!b) return null;
                  const acc = accuracy(b.correct, b.wrong);
                  return (
                    <div key={s} className="card">
                      <h3>{SUBJECT_LABEL[s]}</h3>
                      <p><strong>{acc}%</strong> accuracy · {b.correct} correct, {b.wrong} wrong</p>
                      <span className="cbtx-bar wide" aria-hidden="true"><span style={{ width: `${acc}%` }} /></span>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {signedIn && !loading && (
            <>
              <h2 className="cbtx-h2">All attempts</h2>
              {rows.length ? table(rows, true) : <div className="empty"><strong>No attempts yet</strong><p>Finish a mock exam or practice session and it will show up here.</p><p style={{ marginTop: 16 }}><a className="btn primary" href={CBT_BASE}>Choose a paper</a></p></div>}
            </>
          )}

          {signedIn === false && (
            <div className="notice">
              <div>
                <strong>Sign in to keep your results</strong>
                <p>Results from signed-in attempts are saved to your account and available on any device.</p>
                <p style={{ marginTop: 12 }}><a className="btn primary" href={`/sign-in?next=${encodeURIComponent(`${CBT_BASE}/history`)}`}>Sign in</a></p>
              </div>
            </div>
          )}

          {local.length > 0 && (
            <>
              <h2 className="cbtx-h2">On this device</h2>
              <p className="cbtx-muted">Attempts taken while signed out. They are stored only in this browser.</p>
              {table(local, false)}
              <p style={{ marginTop: 12 }}><button className="cbtx-link" type="button" onClick={() => { clearLocalHistory(); setLocal([]); }}>Clear device history</button></p>
            </>
          )}
          {signedIn === false && !local.length && <div className="empty" style={{ marginTop: 20 }}><strong>No attempts on this device</strong><p>Take a mock exam to see your score here.</p></div>}
        </div>
      </section>
    </PageShell>
  );
}
