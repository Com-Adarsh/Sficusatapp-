"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PageShell from "@/app/components/PageShell";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import {
  CBT_BASE, OPTION_KEYS, SUBJECTS, SUBJECT_LABEL, addLocalHistory, clearSavedExam, formatClock, formatDuration,
  loadSavedExam, paperLabel, saveExam,
  type CbtQuestion, type OptionKey, type PaperOverview, type SavedExam, type ScoreResult, type Subject,
} from "@/lib/cbt";
import MathText from "./MathText";
import Analysis from "./Analysis";
import ReportQuestion from "./ReportQuestion";

type Phase = "intro" | "running" | "submitting" | "done";
type Status = "not-visited" | "not-answered" | "answered" | "marked" | "answered-marked";

const STATUS_LABEL: Record<Status, string> = {
  "not-visited": "Not visited",
  "not-answered": "Not answered",
  answered: "Answered",
  marked: "Marked for review",
  "answered-marked": "Answered & marked (will be evaluated)",
};

export default function ExamRunner({ paper, questions: raw }: { paper: PaperOverview; questions: CbtQuestion[] }) {
  const questions = useMemo(
    () => [...raw].sort((a, b) => SUBJECTS.indexOf(a.subject) - SUBJECTS.indexOf(b.subject) || a.position - b.position),
    [raw],
  );
  const subjects = useMemo(() => SUBJECTS.filter((s) => questions.some((q) => q.subject === s)), [questions]);
  const total = paper.duration_minutes * 60;

  const [phase, setPhase] = useState<Phase>("intro");
  const [saved, setSaved] = useState<SavedExam | null>(null);
  const [answers, setAnswers] = useState<Record<string, OptionKey>>({});
  const [marked, setMarked] = useState<Record<string, true>>({});
  const [visited, setVisited] = useState<Record<string, true>>({});
  const [current, setCurrent] = useState(0);
  const [remaining, setRemaining] = useState(total);
  const [paused, setPaused] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [result, setResult] = useState<ScoreResult | null>(null);
  const [error, setError] = useState("");
  const submittingRef = useRef(false);

  useEffect(() => { setSaved(loadSavedExam(paper.id)); }, [paper.id]);

  const q = questions[current];
  const statusOf = useCallback((id: string): Status => {
    const a = !!answers[id], m = !!marked[id];
    if (a && m) return "answered-marked";
    if (m) return "marked";
    if (a) return "answered";
    return visited[id] ? "not-answered" : "not-visited";
  }, [answers, marked, visited]);

  const counts = useMemo(() => {
    const c: Record<Status, number> = { "not-visited": 0, "not-answered": 0, answered: 0, marked: 0, "answered-marked": 0 };
    questions.forEach((x) => c[statusOf(x.id)]++);
    return c;
  }, [questions, statusOf]);

  function begin(resume: SavedExam | null) {
    if (resume) {
      setAnswers(resume.answers);
      setMarked(Object.fromEntries(resume.marked.map((id) => [id, true as const])));
      setVisited(Object.fromEntries(resume.visited.map((id) => [id, true as const])));
      setCurrent(Math.min(resume.current, questions.length - 1));
      setRemaining(Math.max(1, Math.min(total, resume.remaining)));
    } else {
      clearSavedExam(paper.id);
      setAnswers({}); setMarked({}); setVisited({}); setCurrent(0); setRemaining(total);
    }
    setPaused(false);
    setPhase("running");
    window.scrollTo(0, 0);
  }

  // Mark the question on screen as visited.
  useEffect(() => {
    if (phase === "running" && q && !visited[q.id]) setVisited((v) => ({ ...v, [q.id]: true }));
  }, [phase, q, visited]);

  // Countdown. Pausing stops the clock (this is practice, not a proctored exam).
  useEffect(() => {
    if (phase !== "running" || paused) return;
    const t = window.setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000);
    return () => window.clearInterval(t);
  }, [phase, paused]);

  // Autosave progress so a closed tab can resume.
  useEffect(() => {
    if (phase !== "running") return;
    saveExam({ paperId: paper.id, answers, marked: Object.keys(marked), visited: Object.keys(visited), current, remaining, savedAt: Date.now() });
  }, [phase, paper.id, answers, marked, visited, current, remaining]);

  const submit = useCallback(async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setConfirming(false);
    setPhase("submitting");
    setError("");
    try {
      const supabase = createClient();
      const { data, error: rpcError } = await supabase.rpc("cbt_score_attempt", {
        p_paper_id: paper.id, p_answers: answers, p_time_taken_seconds: total - remaining, p_mode: "exam",
      });
      if (rpcError) throw new Error(friendlyError(rpcError, "Could not score your attempt."));
      const r = data as ScoreResult;
      clearSavedExam(paper.id);
      if (!r.saved) {
        addLocalHistory({
          id: crypto.randomUUID(), paperId: paper.id, slug: paper.slug, title: paper.title, mode: "exam",
          score: Number(r.score), max_score: Number(r.max_score), correct: r.correct, wrong: r.wrong, skipped: r.skipped,
          time_taken_seconds: r.time_taken_seconds, submitted_at: new Date().toISOString(),
        });
      }
      setResult(r);
      setPhase("done");
      window.scrollTo(0, 0);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not submit. Your answers are still saved on this device.");
      setPhase("running");
      setPaused(true);
    } finally {
      submittingRef.current = false;
    }
  }, [answers, paper, remaining, total]);

  // Time up: submit automatically.
  useEffect(() => { if (phase === "running" && remaining === 0) void submit(); }, [phase, remaining, submit]);

  const go = useCallback((i: number) => { setCurrent(Math.max(0, Math.min(questions.length - 1, i))); setPaletteOpen(false); }, [questions.length]);
  const choose = useCallback((key: OptionKey) => { if (q) setAnswers((a) => ({ ...a, [q.id]: key })); }, [q]);
  const clear = () => { if (q) setAnswers(({ [q.id]: _, ...rest }) => rest); };
  const toggleMark = () => { if (q) setMarked(({ [q.id]: had, ...rest }) => (had ? rest : { ...rest, [q.id]: true })); };

  // Keyboard: A–E or 1–5 choose, ←/→ move.
  useEffect(() => {
    if (phase !== "running" || paused || confirming) return;
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!q) return;
      const k = e.key.toUpperCase();
      const idx = /^[1-5]$/.test(k) ? Number(k) - 1 : OPTION_KEYS.indexOf(k as OptionKey);
      if (idx >= 0 && idx < q.options.length) { e.preventDefault(); choose(OPTION_KEYS[idx]); }
      else if (e.key === "ArrowRight") go(current + 1);
      else if (e.key === "ArrowLeft") go(current - 1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, paused, confirming, q, current, choose, go]);

  // ---- Intro ----------------------------------------------------------------
  if (phase === "intro") {
    return (
      <PageShell>
        <section className="hero compact">
          <div className="shell">
            <a className="back" href={CBT_BASE}>← All papers</a>
            <div className="eyebrow" style={{ marginTop: 14 }}>{paper.exam} · {paperLabel(paper)} · Mock exam</div>
            <h1>{paper.title}</h1>
            {paper.description && <p>{paper.description}</p>}
          </div>
        </section>
        <section className="section">
          <div className="shell cbtx-intro">
            <div className="card">
              <h2>Before you start</h2>
              <ul className="cbtx-rules">
                <li><strong>{formatDuration(total)}</strong> on the clock. The test submits itself when time runs out.</li>
                <li><strong>+{paper.marks_correct}</strong> for a correct answer, <strong>−{paper.marks_wrong}</strong> for a wrong one, <strong>0</strong> if you leave it.</li>
                <li>{questions.length} single-correct questions: {subjects.map((s) => `${SUBJECT_LABEL[s]} ${questions.filter((x) => x.subject === s).length}`).join(", ")}.</li>
                <li>Answers save on this device as you go. You can pause, close the tab and resume later.</li>
                <li>Questions marked for review that have an answer are still evaluated.</li>
                <li>Keyboard: <kbd>A</kbd>–<kbd>D</kbd> or <kbd>1</kbd>–<kbd>4</kbd> to choose, <kbd>←</kbd> <kbd>→</kbd> to move.</li>
              </ul>
              {saved ? (
                <div className="notice cbtx-resume" role="status">
                  <div>
                    <strong>You have an unfinished attempt</strong>
                    <p>{Object.keys(saved.answers).length} answered · {formatClock(saved.remaining)} left · saved {new Date(saved.savedAt).toLocaleString()}</p>
                  </div>
                  <div className="actions" style={{ marginTop: 0 }}>
                    <button className="btn primary" type="button" onClick={() => begin(saved)}>Resume attempt →</button>
                    <button className="btn" type="button" onClick={() => begin(null)}>Start over</button>
                  </div>
                </div>
              ) : (
                <div className="actions">
                  <button className="btn primary" type="button" onClick={() => begin(null)} disabled={!questions.length}>Start exam →</button>
                  <a className="btn" href={`${CBT_BASE}/practice/${paper.slug}`}>Practise with instant feedback instead</a>
                </div>
              )}
            </div>
            {paper.source_note && <p className="cbtx-source">{paper.source_note}</p>}
          </div>
        </section>
      </PageShell>
    );
  }

  // ---- Result -----------------------------------------------------------------
  if (phase === "done" && result) {
    return (
      <PageShell>
        <Analysis paper={paper} questions={questions} result={result} />
      </PageShell>
    );
  }

  // ---- Running ------------------------------------------------------------------
  const low = remaining <= 300;
  const subjectOf = q?.subject as Subject;
  const answeredIn = (s: Subject) => questions.filter((x) => x.subject === s && answers[x.id]).length;
  const totalIn = (s: Subject) => questions.filter((x) => x.subject === s).length;

  const palette = (
    <div className="cbtx-palette-inner">
      <div className="cbtx-legend">
        {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
          <span key={s}><i className={`cbtx-dot ${s}`} aria-hidden="true" />{counts[s]} {STATUS_LABEL[s]}</span>
        ))}
      </div>
      {subjects.map((s) => (
        <div key={s} className="cbtx-palette-group">
          <h3>{SUBJECT_LABEL[s]} <small>{answeredIn(s)}/{totalIn(s)}</small></h3>
          <div className="cbtx-grid">
            {questions.map((x, i) => x.subject !== s ? null : (
              <button
                key={x.id} type="button" className={`cbtx-cell ${statusOf(x.id)}${i === current ? " current" : ""}`}
                aria-label={`Question ${i + 1}, ${STATUS_LABEL[statusOf(x.id)]}`} aria-current={i === current ? "true" : undefined}
                onClick={() => go(i)}
              >{i + 1}</button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="cbtx">
      <header className="cbtx-top">
        <div className="cbtx-title">
          <strong>{paper.title}</strong>
          <span>{paper.exam} · {paperLabel(paper)}</span>
        </div>
        <div className={`cbtx-timer${low ? " low" : ""}`} role="timer" aria-live={low ? "polite" : "off"} aria-label={`Time left ${formatClock(remaining)}`}>
          {formatClock(remaining)}
        </div>
        <div className="cbtx-top-actions">
          <button className="btn" type="button" onClick={() => setPaused(true)} aria-label="Pause exam">Pause</button>
          <button className="btn primary" type="button" onClick={() => setConfirming(true)} disabled={phase === "submitting"}>
            {phase === "submitting" ? "Submitting…" : "Submit"}
          </button>
        </div>
      </header>

      <nav className="cbtx-subjects" aria-label="Sections">
        {subjects.map((s) => (
          <button
            key={s} type="button" className={s === subjectOf ? "active" : ""} aria-current={s === subjectOf ? "true" : undefined}
            onClick={() => go(questions.findIndex((x) => x.subject === s))}
          >
            {SUBJECT_LABEL[s]} <small>{answeredIn(s)}/{totalIn(s)}</small>
          </button>
        ))}
        <button type="button" className="cbtx-palette-toggle" onClick={() => setPaletteOpen(true)}>Palette</button>
      </nav>

      <main id="main" className="cbtx-body" tabIndex={-1}>
        {q && (
          <section className="cbtx-question" aria-labelledby="cbtx-qhead">
            <div className="cbtx-qmeta">
              <span id="cbtx-qhead">Question {current + 1} of {questions.length}</span>
              <span>{SUBJECT_LABEL[q.subject]}{q.topic ? ` · ${q.topic}` : ""}</span>
            </div>
            <MathText as="div" className="cbtx-qtext" text={q.question_text} />
            {q.image_url && <img className="cbtx-qimg" src={q.image_url} alt={`Figure for question ${current + 1}`} />}
            <div className="cbtx-options" role="radiogroup" aria-labelledby="cbtx-qhead">
              {q.options.map((opt, i) => {
                const key = OPTION_KEYS[i];
                const on = answers[q.id] === key;
                return (
                  <button key={key} type="button" role="radio" aria-checked={on} className={on ? "selected" : ""} onClick={() => choose(key)}>
                    <span className="cbtx-key">{key}</span>
                    <MathText text={opt} />
                  </button>
                );
              })}
            </div>
            <div className="cbtx-actions">
              <button className="btn" type="button" onClick={clear} disabled={!answers[q.id]}>Clear response</button>
              <button className="btn" type="button" onClick={() => { toggleMark(); if (!marked[q.id]) go(current + 1); }}>
                {marked[q.id] ? "Unmark review" : "Mark for review & next"}
              </button>
              <span className="cbtx-spacer" />
              <button className="btn" type="button" onClick={() => go(current - 1)} disabled={current === 0}>← Previous</button>
              {current < questions.length - 1
                ? <button className="btn dark" type="button" onClick={() => go(current + 1)}>Save & next →</button>
                : <button className="btn primary" type="button" onClick={() => setConfirming(true)}>Finish & submit</button>}
            </div>
            {error && <div className="notice cbtx-error" role="alert"><div><strong>Submission failed</strong><p>{error}</p></div></div>}
            <ReportQuestion questionId={q.id} label={`question ${current + 1}`} />
          </section>
        )}
        <aside className="cbtx-palette" aria-label="Question palette">
          <h2 className="sr-only">Question palette</h2>
          {palette}
        </aside>
      </main>

      {paletteOpen && (
        <div className="cbtx-sheet" role="dialog" aria-modal="true" aria-label="Question palette">
          <div className="cbtx-sheet-panel">
            <div className="cbtx-sheet-head"><strong>Question palette</strong><button className="btn" type="button" onClick={() => setPaletteOpen(false)}>Close</button></div>
            {palette}
          </div>
        </div>
      )}

      {paused && (
        <div className="cbtx-overlay" role="dialog" aria-modal="true" aria-labelledby="cbtx-paused">
          <div className="cbtx-modal">
            <span className="cbt-kicker">PAUSED</span>
            <h2 id="cbtx-paused">Exam paused</h2>
            <p>The clock is stopped at <strong>{formatClock(remaining)}</strong>. Your answers are saved on this device, so you can also close this tab and resume later.</p>
            {error && <p className="cbtx-error-text">{error}</p>}
            <div className="actions">
              <button className="btn primary" type="button" autoFocus onClick={() => setPaused(false)}>Resume →</button>
              <a className="btn" href={CBT_BASE}>Leave for now</a>
            </div>
          </div>
        </div>
      )}

      {confirming && (
        <div className="cbtx-overlay" role="dialog" aria-modal="true" aria-labelledby="cbtx-confirm">
          <div className="cbtx-modal">
            <span className="cbt-kicker">SUBMIT</span>
            <h2 id="cbtx-confirm">Submit your exam?</h2>
            <dl className="cbtx-confirm-stats">
              <div><dt>Answered</dt><dd>{counts.answered + counts["answered-marked"]}</dd></div>
              <div><dt>Not answered</dt><dd>{counts["not-answered"] + counts["not-visited"] + counts.marked}</dd></div>
              <div><dt>Marked</dt><dd>{counts.marked + counts["answered-marked"]}</dd></div>
              <div><dt>Time left</dt><dd>{formatClock(remaining)}</dd></div>
            </dl>
            <p>You cannot change answers after submitting.</p>
            <div className="actions">
              <button className="btn primary" type="button" onClick={() => void submit()}>Yes, submit</button>
              <button className="btn" type="button" autoFocus onClick={() => setConfirming(false)}>Keep answering</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
