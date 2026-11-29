"use client";

import { useMemo, useState } from "react";
import {
  CBT_BASE, OPTION_KEYS, SUBJECTS, SUBJECT_LABEL, accuracy, formatDuration, paperLabel,
  type CbtQuestion, type PaperOverview, type ReviewItem, type ScoreResult,
} from "@/lib/cbt";
import MathText from "./MathText";

type Filter = "all" | "wrong" | "skipped" | "correct";

export default function Analysis({ paper, questions, result, mode = "exam" }: {
  paper: PaperOverview; questions: CbtQuestion[]; result: ScoreResult; mode?: "exam" | "practice";
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const review = useMemo(() => new Map<string, ReviewItem>(result.review.map((r) => [r.question_id, r])), [result.review]);
  const numbered = useMemo(() => questions.map((q, i) => ({ q, n: i + 1, r: review.get(q.id) })).filter((x) => x.r), [questions, review]);
  const shown = numbered.filter((x) => filter === "all" || x.r!.result === filter);

  const score = Number(result.score), max = Number(result.max_score);
  const pct = max > 0 ? Math.max(0, Math.round((score / max) * 100)) : 0;
  const answered = result.correct + result.wrong;
  const totalQ = answered + result.skipped || 1;

  return (
    <>
      <section className="hero compact">
        <div className="shell">
          <a className="back" href={CBT_BASE}>← All papers</a>
          <div className="eyebrow" style={{ marginTop: 14 }}>{paper.exam} · {paperLabel(paper)} · {mode === "exam" ? "Mock exam result" : "Practice result"}</div>
          <h1>You scored <em>{score}</em> / {max}</h1>
          <p>
            {result.correct} correct, {result.wrong} wrong, {result.skipped} not attempted · accuracy {accuracy(result.correct, result.wrong)}%
            {mode === "exam" && <> · time used {formatDuration(result.time_taken_seconds)}</>}
          </p>
          <div className="actions">
            {mode === "exam"
              ? <a className="btn primary" href={`${CBT_BASE}/exam/${paper.slug}`}>Retake mock exam</a>
              : <a className="btn primary" href={`${CBT_BASE}/practice/${paper.slug}`}>Practise again</a>}
            <a className="btn" href={`${CBT_BASE}/history`}>My results</a>
            <a className="btn" href="#review">Review answers ↓</a>
          </div>
          <p className="cbtx-saved-note" role="status">
            {result.saved ? "Saved to your account." : <>Saved on this device only. <a className="text-link" href={`/sign-in?next=${encodeURIComponent(`${CBT_BASE}/history`)}`}>Sign in</a> to keep results across devices.</>}
          </p>
        </div>
      </section>

      <section className="section">
        <div className="shell">
          <div className="cbtx-stats">
            <div className="stat"><b>{pct}%</b><span>of maximum marks</span></div>
            <div className="stat"><b>{result.correct}</b><span>correct · +{result.correct * paper.marks_correct}</span></div>
            <div className="stat"><b>{result.wrong}</b><span>wrong · −{result.wrong * paper.marks_wrong}</span></div>
            <div className="stat"><b>{result.skipped}</b><span>not attempted · 0</span></div>
          </div>

          <h2 className="cbtx-h2">Response distribution</h2>
          <div className="cbtx-dist" role="img" aria-label={`${result.correct} correct, ${result.wrong} wrong, ${result.skipped} not attempted`}>
            <span className="correct" style={{ width: `${(result.correct / totalQ) * 100}%` }} />
            <span className="wrong" style={{ width: `${(result.wrong / totalQ) * 100}%` }} />
            <span className="skipped" style={{ width: `${(result.skipped / totalQ) * 100}%` }} />
          </div>
          <div className="cbtx-dist-legend">
            <span><i className="cbtx-dot answered" aria-hidden="true" />Correct {result.correct}</span>
            <span><i className="cbtx-dot marked" aria-hidden="true" />Wrong {result.wrong}</span>
            <span><i className="cbtx-dot not-visited" aria-hidden="true" />Not attempted {result.skipped}</span>
          </div>

          <h2 className="cbtx-h2">Subject-wise</h2>
          <div className="table-wrap">
            <table className="table cbtx-table">
              <thead><tr><th scope="col">Subject</th><th scope="col">Score</th><th scope="col">Correct</th><th scope="col">Wrong</th><th scope="col">Not attempted</th><th scope="col">Accuracy</th></tr></thead>
              <tbody>
                {SUBJECTS.map((s) => {
                  const b = result.subjects[s];
                  if (!b || !b.total) return null;
                  const acc = accuracy(b.correct, b.wrong);
                  return (
                    <tr key={s}>
                      <th scope="row">{SUBJECT_LABEL[s]}</th>
                      <td><strong>{Number(b.score)}</strong> / {b.total * paper.marks_correct}</td>
                      <td>{b.correct}</td><td>{b.wrong}</td><td>{b.skipped}</td>
                      <td><span className="cbtx-bar" aria-hidden="true"><span style={{ width: `${acc}%` }} /></span> {acc}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <h2 className="cbtx-h2" id="review">Review answers</h2>
          <div className="cbtx-filter" role="group" aria-label="Filter questions">
            {(["all", "wrong", "skipped", "correct"] as Filter[]).map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} className={filter === f ? "active" : ""} onClick={() => setFilter(f)}>
                {f === "all" ? `All ${numbered.length}` : f === "wrong" ? `Wrong ${result.wrong}` : f === "skipped" ? `Not attempted ${result.skipped}` : `Correct ${result.correct}`}
              </button>
            ))}
          </div>
          <ol className="cbtx-review">
            {shown.map(({ q, n, r }) => (
              <li key={q.id} className={`card cbtx-review-item ${r!.result}`}>
                <div className="cbtx-qmeta">
                  <span>Q{n} · {SUBJECT_LABEL[q.subject]}{q.topic ? ` · ${q.topic}` : ""}</span>
                  <span className={`cbtx-verdict ${r!.result}`}>{r!.result === "correct" ? `Correct +${paper.marks_correct}` : r!.result === "wrong" ? `Wrong −${paper.marks_wrong}` : "Not attempted"}</span>
                </div>
                <MathText as="div" className="cbtx-qtext small" text={q.question_text} />
                {q.image_url && <img className="cbtx-qimg" src={q.image_url} alt={`Figure for question ${n}`} />}
                <ul className="cbtx-review-opts">
                  {q.options.map((opt, i) => {
                    const key = OPTION_KEYS[i];
                    const isCorrect = key === r!.correct_option, isChosen = key === r!.chosen;
                    return (
                      <li key={key} className={`${isCorrect ? "is-correct" : ""} ${isChosen && !isCorrect ? "is-wrong" : ""}`}>
                        <span className="cbtx-key">{key}</span><MathText text={opt} />
                        {isCorrect && <em>Correct answer</em>}
                        {isChosen && !isCorrect && <em>Your answer</em>}
                        {isChosen && isCorrect && <em className="sr-only">Your answer</em>}
                      </li>
                    );
                  })}
                </ul>
                {r!.solution && (
                  <details className="cbtx-solution">
                    <summary>Solution</summary>
                    <MathText as="div" text={r!.solution} />
                  </details>
                )}
              </li>
            ))}
          </ol>
          {!shown.length && <div className="empty"><strong>Nothing here</strong><p>No questions match this filter.</p></div>}
        </div>
      </section>
    </>
  );
}
