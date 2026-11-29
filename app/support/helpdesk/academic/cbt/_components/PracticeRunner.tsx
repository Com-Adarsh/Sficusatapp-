"use client";

import { useMemo, useState } from "react";
import PageShell from "@/app/components/PageShell";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import {
  CBT_BASE, OPTION_KEYS, SUBJECTS, SUBJECT_LABEL, accuracy, addLocalHistory, paperLabel, shuffled,
  type CbtQuestion, type OptionKey, type PaperOverview, type Subject,
} from "@/lib/cbt";
import MathText from "./MathText";
import ReportQuestion from "./ReportQuestion";

type Reveal = { correct_option: OptionKey; solution: string | null };

export default function PracticeRunner({ paper, questions }: { paper: PaperOverview; questions: CbtQuestion[] }) {
  const subjects = useMemo(() => SUBJECTS.filter((s) => questions.some((q) => q.subject === s)), [questions]);
  const [subject, setSubject] = useState<Subject | "all">("all");
  const [order, setOrder] = useState<"paper" | "shuffle">("paper");
  const [list, setList] = useState<CbtQuestion[] | null>(null);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<Record<string, OptionKey>>({});
  const [reveals, setReveals] = useState<Record<string, Reveal>>({});
  const [showSolution, setShowSolution] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [finished, setFinished] = useState(false);
  const [saveNote, setSaveNote] = useState("");

  function start() {
    const pool = [...questions]
      .filter((q) => subject === "all" || q.subject === subject)
      .sort((a, b) => SUBJECTS.indexOf(a.subject) - SUBJECTS.indexOf(b.subject) || a.position - b.position);
    setList(order === "shuffle" ? shuffled(pool) : pool);
    setI(0); setPicked({}); setReveals({}); setShowSolution(false); setFinished(false); setError(""); setSaveNote("");
    window.scrollTo(0, 0);
  }

  async function pick(q: CbtQuestion, key: OptionKey) {
    if (picked[q.id] || loading) return;
    setPicked((p) => ({ ...p, [q.id]: key }));
    setLoading(true); setError("");
    const { data, error: rpcError } = await createClient().rpc("cbt_reveal_answer", { p_question_id: q.id });
    setLoading(false);
    const row = Array.isArray(data) ? data[0] : data;
    if (rpcError || !row) {
      setPicked(({ [q.id]: _, ...rest }) => rest);
      setError(rpcError ? friendlyError(rpcError, "Could not check this answer.") : "The answer for this question is not available yet.");
      return;
    }
    setReveals((r) => ({ ...r, [q.id]: row as Reveal }));
  }

  const tally = useMemo(() => {
    let correct = 0, wrong = 0;
    for (const [id, key] of Object.entries(picked)) {
      const r = reveals[id];
      if (r) { if (r.correct_option === key) correct++; else wrong++; }
    }
    return { correct, wrong, skipped: (list?.length ?? 0) - correct - wrong };
  }, [picked, reveals, list]);

  async function finish() {
    setFinished(true);
    window.scrollTo(0, 0);
    const supabase = createClient();
    const subjectsUsed = subject === "all" ? subjects : [subject];
    const { data: auth } = await supabase.auth.getUser();
    if (auth.user) {
      const answers = Object.fromEntries(Object.entries(picked).filter(([id]) => reveals[id]));
      const { error: rpcError } = await supabase.rpc("cbt_score_attempt", {
        p_paper_id: paper.id, p_answers: answers, p_time_taken_seconds: 0, p_mode: "practice", p_subjects: subjectsUsed,
      });
      setSaveNote(rpcError ? `Not saved to your account: ${friendlyError(rpcError)}` : "Saved to your account.");
    } else {
      addLocalHistory({
        id: crypto.randomUUID(), paperId: paper.id, slug: paper.slug, title: paper.title, mode: "practice",
        score: tally.correct * paper.marks_correct - tally.wrong * paper.marks_wrong, max_score: (list?.length ?? 0) * paper.marks_correct,
        correct: tally.correct, wrong: tally.wrong, skipped: tally.skipped, time_taken_seconds: 0, submitted_at: new Date().toISOString(),
      });
      setSaveNote("Saved on this device only. Sign in to keep practice results across devices.");
    }
  }

  const header = (
    <section className="hero compact">
      <div className="shell">
        <a className="back" href={CBT_BASE}>← All papers</a>
        <div className="eyebrow" style={{ marginTop: 14 }}>{paper.exam} · {paperLabel(paper)} · Practice mode</div>
        <h1>{paper.title}</h1>
        <p>One question at a time. Pick an answer to see straight away whether it is right, with a worked solution.</p>
      </div>
    </section>
  );

  // ---- Setup ----
  if (!list) {
    return (
      <PageShell>
        {header}
        <section className="section">
          <div className="shell cbtx-intro">
            <div className="card">
              <h2>Choose what to practise</h2>
              <fieldset className="cbtx-choice">
                <legend>Subject</legend>
                {(["all", ...subjects] as (Subject | "all")[]).map((s) => (
                  <label key={s} className={subject === s ? "on" : ""}>
                    <input type="radio" name="subject" value={s} checked={subject === s} onChange={() => setSubject(s)} />
                    {s === "all" ? "All subjects" : SUBJECT_LABEL[s]}
                    <small>{s === "all" ? questions.length : questions.filter((q) => q.subject === s).length} questions</small>
                  </label>
                ))}
              </fieldset>
              <fieldset className="cbtx-choice">
                <legend>Order</legend>
                <label className={order === "paper" ? "on" : ""}><input type="radio" name="order" checked={order === "paper"} onChange={() => setOrder("paper")} />Paper order</label>
                <label className={order === "shuffle" ? "on" : ""}><input type="radio" name="order" checked={order === "shuffle"} onChange={() => setOrder("shuffle")} />Shuffled</label>
              </fieldset>
              <div className="actions">
                <button className="btn primary" type="button" onClick={start} disabled={!questions.length}>Start practising →</button>
                <a className="btn" href={`${CBT_BASE}/exam/${paper.slug}`}>Take the timed mock exam instead</a>
              </div>
            </div>
          </div>
        </section>
      </PageShell>
    );
  }

  // ---- Summary ----
  if (finished) {
    return (
      <PageShell>
        <section className="hero compact">
          <div className="shell">
            <a className="back" href={CBT_BASE}>← All papers</a>
            <div className="eyebrow" style={{ marginTop: 14 }}>Practice summary · {subject === "all" ? "All subjects" : SUBJECT_LABEL[subject]}</div>
            <h1><em>{tally.correct}</em> of {list.length} correct</h1>
            <p>{tally.wrong} wrong, {tally.skipped} skipped · accuracy {accuracy(tally.correct, tally.wrong)}% · equivalent score {tally.correct * paper.marks_correct - tally.wrong * paper.marks_wrong} / {list.length * paper.marks_correct}</p>
            <div className="actions">
              <button className="btn primary" type="button" onClick={start}>Practise again</button>
              <button className="btn" type="button" onClick={() => setList(null)}>Change subject</button>
              <a className="btn" href={`${CBT_BASE}/history`}>My results</a>
            </div>
            {saveNote && <p className="cbtx-saved-note" role="status">{saveNote}</p>}
          </div>
        </section>
      </PageShell>
    );
  }

  // ---- Quiz ----
  const q = list[i];
  const chosen = picked[q.id];
  const reveal = reveals[q.id];
  const done = Object.keys(reveals).length;
  return (
    <PageShell>
      <section className="section">
        <div className="shell cbtx-practice">
          <div className="cbtx-progress" role="progressbar" aria-valuemin={0} aria-valuemax={list.length} aria-valuenow={done} aria-label="Questions answered">
            <span style={{ width: `${(done / list.length) * 100}%` }} />
          </div>
          <div className="cbtx-practice-head">
            <span>Question {i + 1} of {list.length}</span>
            <span>✓ {tally.correct} · ✗ {tally.wrong}</span>
          </div>
          <article className="card cbtx-question practice" aria-labelledby="cbtp-qhead">
            <div className="cbtx-qmeta">
              <span id="cbtp-qhead">Q{q.position} · {SUBJECT_LABEL[q.subject]}{q.topic ? ` · ${q.topic}` : ""}</span>
            </div>
            <MathText as="div" className="cbtx-qtext" text={q.question_text} />
            {q.image_url && <img className="cbtx-qimg" src={q.image_url} alt={`Figure for question ${q.position}`} />}
            <div className="cbtx-options" role="radiogroup" aria-labelledby="cbtp-qhead">
              {q.options.map((opt, idx) => {
                const key = OPTION_KEYS[idx];
                const isChosen = chosen === key;
                const state = !reveal ? (isChosen ? "selected" : "") : key === reveal.correct_option ? "is-correct" : isChosen ? "is-wrong" : "dim";
                return (
                  <button key={key} type="button" role="radio" aria-checked={isChosen} className={state} disabled={!!chosen} onClick={() => void pick(q, key)}>
                    <span className="cbtx-key">{key}</span>
                    <MathText text={opt} />
                    {reveal && key === reveal.correct_option && <em className="cbtx-tag">Correct answer</em>}
                    {reveal && isChosen && key !== reveal.correct_option && <em className="cbtx-tag">Your answer</em>}
                  </button>
                );
              })}
            </div>
            <div aria-live="polite">
              {loading && <p className="cbtx-muted">Checking…</p>}
              {reveal && (
                <div className={`cbtx-feedback ${chosen === reveal.correct_option ? "correct" : "wrong"}`}>
                  <strong>{chosen === reveal.correct_option ? `Correct · +${paper.marks_correct}` : `Not quite · −${paper.marks_wrong}. The answer is ${reveal.correct_option}.`}</strong>
                  {reveal.solution && (
                    <button type="button" className="cbtx-link" aria-expanded={showSolution} onClick={() => setShowSolution((v) => !v)}>
                      {showSolution ? "Hide solution" : "Show solution"}
                    </button>
                  )}
                </div>
              )}
              {reveal?.solution && showSolution && <MathText as="div" className="cbtx-solution-body" text={reveal.solution} />}
              {error && <p className="cbtx-error-text" role="alert">{error}</p>}
            </div>
            <div className="cbtx-actions">
              <button className="btn" type="button" disabled={i === 0} onClick={() => { setI(i - 1); setShowSolution(false); }}>← Previous</button>
              <span className="cbtx-spacer" />
              {i < list.length - 1
                ? <button className="btn dark" type="button" onClick={() => { setI(i + 1); setShowSolution(false); }}>{chosen ? "Next →" : "Skip →"}</button>
                : <button className="btn primary" type="button" onClick={() => void finish()}>Finish practice</button>}
            </div>
            <ReportQuestion questionId={q.id} label={`question ${q.position}`} />
          </article>
          <p className="cbtx-muted"><button type="button" className="cbtx-link" onClick={() => void finish()}>End practice now</button></p>
        </div>
      </section>
    </PageShell>
  );
}
