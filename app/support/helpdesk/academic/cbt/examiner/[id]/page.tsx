"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import PageShell from "@/app/components/PageShell";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { CBT_BASE, OPTION_KEYS, SUBJECTS, SUBJECT_LABEL, type OptionKey, type Subject } from "@/lib/cbt";
import { IMPORT_EXAMPLE, parseQuestions, type ImportedQuestion } from "@/lib/cbt-import";
import MathText from "../../_components/MathText";
import { useExaminer } from "../../_components/useExaminer";
import ExaminerGate from "../../_components/ExaminerGate";

const PATH = `${CBT_BASE}/examiner`;

type Paper = {
  id: string; slug: string; title: string; kind: "pyq" | "model"; year: number | null; session: number | null;
  description: string | null; source_note: string | null; duration_minutes: number; marks_correct: number; marks_wrong: number;
  status: "draft" | "published" | "archived";
};
type Question = {
  id: string; subject: Subject; position: number; question_text: string; options: string[];
  image_url: string | null; topic: string | null; correct_option: OptionKey | null; solution: string | null;
};
type Report = { id: string; question_id: string; reason: string; status: "open" | "fixed" | "rejected"; created_at: string };
type Stats = { exam_attempts: number; practice_sessions: number; students: number; average_percent: number | null; best_percent: number | null };
type Tab = "questions" | "editor" | "import" | "details" | "reports";

type Draft = { id: string | null; subject: Subject; position: string; text: string; options: string[]; correct: OptionKey | ""; solution: string; topic: string; image: string };
const blankDraft = (subject: Subject = "physics"): Draft => ({ id: null, subject, position: "", text: "", options: ["", "", "", ""], correct: "", solution: "", topic: "", image: "" });

/** Postgres raises our own messages for validation; show those as they are. */
const rpcMessage = (e: { code?: string; message?: string }) => (["22023", "23514", "P0002", "42501"].includes(e.code ?? "") ? e.message ?? "" : e.code === "23505" ? "Another question already uses that number. Pick a different question number." : friendlyError(e));

export default function PaperEditor() {
  const { id } = useParams<{ id: string }>();
  const access = useExaminer();
  const [paper, setPaper] = useState<Paper | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [tab, setTab] = useState<Tab>("questions");
  const [draft, setDraft] = useState<Draft>(blankDraft());
  const [details, setDetails] = useState<Paper | null>(null);
  const [importText, setImportText] = useState("");
  const [replace, setReplace] = useState(false);
  const [filter, setFilter] = useState<Subject | "all" | "missing">("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const supabase = createClient();
    const [p, q, s] = await Promise.all([
      supabase.from("cbt_papers").select("id,slug,title,kind,year,session,description,source_note,duration_minutes,marks_correct,marks_wrong,status").eq("id", id).maybeSingle(),
      supabase.rpc("cbt_examiner_paper_questions", { p_paper_id: id }),
      supabase.rpc("cbt_examiner_paper_stats", { p_paper_id: id }),
    ]);
    if (p.error || q.error) setError(rpcMessage((p.error ?? q.error)!));
    const pp = p.data ? { ...(p.data as Paper), marks_correct: Number(p.data.marks_correct), marks_wrong: Number(p.data.marks_wrong) } : null;
    setPaper(pp); setDetails(pp);
    const qs = (q.data ?? []) as Question[];
    setQuestions(qs);
    setStats((s.data as Stats) ?? null);
    if (qs.length) {
      const r = await supabase.from("cbt_question_reports").select("id,question_id,reason,status,created_at").in("question_id", qs.map((x) => x.id)).order("created_at", { ascending: false });
      setReports((r.data ?? []) as Report[]);
    } else setReports([]);
    setLoaded(true);
  }, [id]);

  useEffect(() => { if (access.state === "ok") void load(); }, [access.state, load]);

  const missingKeys = questions.filter((q) => !q.correct_option).length;
  const openReports = reports.filter((r) => r.status === "open").length;
  const shown = questions.filter((q) => filter === "all" || (filter === "missing" ? !q.correct_option : q.subject === filter));
  const parsed = useMemo(() => (importText.trim() ? parseQuestions(importText) : null), [importText]);
  const qNumber = (qid: string) => questions.find((q) => q.id === qid)?.position;

  function flash(message: string) { setNote(message); setError(""); window.setTimeout(() => setNote(""), 4000); }

  function edit(q: Question) {
    setDraft({
      id: q.id, subject: q.subject, position: String(q.position), text: q.question_text,
      options: [...q.options], correct: q.correct_option ?? "", solution: q.solution ?? "", topic: q.topic ?? "", image: q.image_url ?? "",
    });
    setTab("editor");
    window.scrollTo(0, 0);
  }

  async function saveQuestion(e: React.FormEvent, andNext: boolean) {
    e.preventDefault();
    if (!draft.correct) { setError("Choose the correct option."); return; }
    const options = draft.options.map((o) => o.trim());
    if (options.some((o) => !o)) { setError("Fill in every option, or remove the empty ones."); return; }
    setBusy(true); setError("");
    const { error: rpcError } = await createClient().rpc("cbt_examiner_save_question", {
      p_paper_id: id, p_id: draft.id, p_subject: draft.subject, p_position: draft.position ? Number(draft.position) : null,
      p_question_text: draft.text, p_options: options, p_correct_option: draft.correct,
      p_solution: draft.solution || null, p_topic: draft.topic || null, p_image_url: draft.image || null,
    });
    setBusy(false);
    if (rpcError) { setError(rpcMessage(rpcError)); return; }
    flash(draft.id ? "Question updated." : "Question added.");
    setDraft(blankDraft(draft.subject));
    if (!andNext) setTab("questions");
    void load();
  }

  async function deleteQuestion(qid: string) {
    const { error: dErr } = await createClient().from("cbt_questions").delete().eq("id", qid);
    setConfirmDelete(null);
    if (dErr) { setError(rpcMessage(dErr)); return; }
    flash("Question deleted.");
    void load();
  }

  async function runImport() {
    if (!parsed?.questions.length) return;
    setBusy(true); setError("");
    const { data, error: rpcError } = await createClient().rpc("cbt_examiner_import_questions", { p_paper_id: id, p_questions: parsed.questions as ImportedQuestion[], p_replace: replace });
    setBusy(false);
    if (rpcError) { setError(rpcMessage(rpcError)); return; }
    flash(`Imported ${data} question${data === 1 ? "" : "s"}.`);
    setImportText(""); setReplace(false); setTab("questions");
    void load();
  }

  async function saveDetails(e: React.FormEvent) {
    e.preventDefault();
    if (!details) return;
    setBusy(true);
    const { error: uErr } = await createClient().from("cbt_papers").update({
      title: details.title.trim(), kind: details.kind, year: details.kind === "pyq" ? details.year : null, session: details.kind === "pyq" ? details.session : null,
      description: details.description?.trim() || null, source_note: details.source_note?.trim() || null,
      duration_minutes: details.duration_minutes, marks_correct: details.marks_correct, marks_wrong: details.marks_wrong,
    }).eq("id", id);
    setBusy(false);
    if (uErr) { setError(rpcMessage(uErr)); return; }
    flash("Paper details saved.");
    void load();
  }

  async function setStatus(status: Paper["status"]) {
    setBusy(true);
    const { error: uErr } = await createClient().from("cbt_papers").update({ status }).eq("id", id);
    setBusy(false);
    if (uErr) { setError(rpcMessage(uErr)); return; }
    flash(status === "published" ? "Published. Students can take this paper now." : status === "draft" ? "Moved back to draft. Students no longer see it." : "Archived.");
    void load();
  }

  async function deletePaper() {
    const { error: dErr, count } = await createClient().from("cbt_papers").delete({ count: "exact" }).eq("id", id);
    if (dErr || !count) { setError(dErr ? rpcMessage(dErr) : "Unpublish the paper before deleting it."); setConfirmDelete(null); return; }
    window.location.href = PATH;
  }

  async function setReportStatus(r: Report, status: Report["status"]) {
    const { error: uErr } = await createClient().from("cbt_question_reports").update({ status }).eq("id", r.id);
    if (uErr) { setError(rpcMessage(uErr)); return; }
    setReports((xs) => xs.map((x) => (x.id === r.id ? { ...x, status } : x)));
  }

  const setOpt = (i: number, v: string) => setDraft((d) => ({ ...d, options: d.options.map((o, j) => (j === i ? v : o)) }));
  const removeOpt = (i: number) => setDraft((d) => {
    const options = d.options.filter((_, j) => j !== i);
    const ci = d.correct ? OPTION_KEYS.indexOf(d.correct) : -1;
    const correct: OptionKey | "" = ci === i ? "" : ci > i ? OPTION_KEYS[ci - 1] : d.correct;
    return { ...d, options, correct };
  });

  const tabs: [Tab, string][] = [
    ["questions", `Questions (${questions.length})`],
    ["editor", draft.id ? "Edit question" : "Add question"],
    ["import", "Bulk import"],
    ["details", "Details & publish"],
    ["reports", `Reports${openReports ? ` (${openReports})` : ""}`],
  ];

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <a className="back" href={PATH}>← All papers</a>
          <div className="eyebrow" style={{ marginTop: 14 }}>CBT · Examiner workspace</div>
          <h1>{paper?.title ?? "Paper"}</h1>
          {paper && (
            <p>
              <span className={`cbtx-pill ${paper.status}`}>{paper.status}</span>{" "}
              {questions.length} questions · {SUBJECTS.map((s) => `${SUBJECT_LABEL[s]} ${questions.filter((q) => q.subject === s).length}`).join(" · ")}
              {missingKeys > 0 && <> · <strong className="cbtx-warn">{missingKeys} without an answer key</strong></>}
            </p>
          )}
          {paper?.status === "published" && <div className="actions"><a className="btn" href={`${CBT_BASE}/practice/${paper.slug}`}>Open as a student</a></div>}
        </div>
      </section>
      <section className="section">
        <div className="shell">
          {access.state !== "ok" ? <ExaminerGate access={access} path={`${PATH}/${id}`} /> : !loaded ? <p className="cbtx-muted" role="status">Loading paper…</p> : !paper ? (
            <div className="empty"><strong>Paper not found</strong><p><a className="text-link" href={PATH}>Back to all papers</a></p></div>
          ) : (
            <>
              <div className="cbt-tabs" role="tablist" aria-label="Paper sections">
                {tabs.map(([t, label]) => (
                  <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>{label}</button>
                ))}
              </div>
              {error && <div className="notice cbtx-error" role="alert" style={{ marginBottom: 16 }}><div><strong>Not saved</strong><p>{error}</p></div></div>}
              {note && <div className="notice" role="status" style={{ marginBottom: 16 }}><div><strong>{note}</strong></div></div>}

              {tab === "questions" && (
                <>
                  <div className="cbtx-filter" role="group" aria-label="Show">
                    {(["all", ...SUBJECTS, "missing"] as const).map((f) => (
                      <button key={f} type="button" aria-pressed={filter === f} className={filter === f ? "active" : ""} onClick={() => setFilter(f)}>
                        {f === "all" ? "All" : f === "missing" ? `No answer key (${missingKeys})` : SUBJECT_LABEL[f]}
                      </button>
                    ))}
                    <button type="button" className="btn primary cbtx-filter-add" onClick={() => { setDraft(blankDraft(filter !== "all" && filter !== "missing" ? filter : "physics")); setTab("editor"); }}>Add question</button>
                  </div>
                  {shown.length ? (
                    <ol className="cbtx-review">
                      {shown.map((q) => (
                        <li key={q.id} className="card cbtx-review-item">
                          <div className="cbtx-qmeta">
                            <span>Q{q.position} · {SUBJECT_LABEL[q.subject]}{q.topic ? ` · ${q.topic}` : ""}</span>
                            <span>{q.correct_option ? <span className="cbtx-verdict correct">Answer {q.correct_option}</span> : <span className="cbtx-verdict wrong">No answer key</span>}</span>
                          </div>
                          <MathText as="div" className="cbtx-qtext small" text={q.question_text} />
                          {q.image_url && <img className="cbtx-qimg" src={q.image_url} alt={`Figure for question ${q.position}`} />}
                          <ul className="cbtx-review-opts">
                            {q.options.map((o, i) => (
                              <li key={i} className={OPTION_KEYS[i] === q.correct_option ? "is-correct" : ""}>
                                <span className="cbtx-key">{OPTION_KEYS[i]}</span><MathText text={o} />
                                {OPTION_KEYS[i] === q.correct_option && <em>Correct</em>}
                              </li>
                            ))}
                          </ul>
                          {q.solution && <details className="cbtx-solution"><summary>Solution</summary><MathText as="div" text={q.solution} /></details>}
                          <div className="cbtx-report-actions" style={{ marginTop: 12 }}>
                            <button className="btn" type="button" onClick={() => edit(q)}>Edit</button>
                            {confirmDelete === q.id ? (
                              <>
                                <button className="btn primary" type="button" onClick={() => void deleteQuestion(q.id)}>Yes, delete Q{q.position}</button>
                                <button className="cbtx-link" type="button" onClick={() => setConfirmDelete(null)}>Cancel</button>
                              </>
                            ) : <button className="cbtx-link" type="button" onClick={() => setConfirmDelete(q.id)}>Delete</button>}
                          </div>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <div className="empty"><strong>{questions.length ? "No questions match" : "No questions yet"}</strong><p>Add questions one at a time, or paste a whole paper in Bulk import.</p></div>
                  )}
                </>
              )}

              {tab === "editor" && (
                <form className="card cbtx-form" onSubmit={(e) => void saveQuestion(e, false)}>
                  <h2>{draft.id ? `Edit question ${draft.position}` : "Add a question"}</h2>
                  <div className="cbtx-form-grid">
                    <label><span>Subject</span>
                      <select className="field" value={draft.subject} onChange={(e) => setDraft((d) => ({ ...d, subject: e.target.value as Subject }))}>
                        {SUBJECTS.map((s) => <option key={s} value={s}>{SUBJECT_LABEL[s]}</option>)}
                      </select>
                    </label>
                    <label><span>Question number</span><input className="field" type="number" min={1} value={draft.position} onChange={(e) => setDraft((d) => ({ ...d, position: e.target.value }))} placeholder={`Next: ${questions.reduce((m, q) => Math.max(m, q.position), 0) + 1}`} /></label>
                    <label><span>Topic (optional)</span><input className="field" value={draft.topic} onChange={(e) => setDraft((d) => ({ ...d, topic: e.target.value }))} placeholder="e.g. Thermodynamics" /></label>
                    <label className="full"><span>Question</span>
                      <textarea className="field" rows={4} required value={draft.text} onChange={(e) => setDraft((d) => ({ ...d, text: e.target.value }))} placeholder="Write maths between dollar signs, e.g. $\frac{1}{2}mv^2$" />
                    </label>
                    {draft.text.includes("$") && <div className="full cbtx-preview"><small>Preview</small><MathText as="div" text={draft.text} /></div>}
                    <label className="full"><span>Image link (optional, https)</span><input className="field" type="url" value={draft.image} onChange={(e) => setDraft((d) => ({ ...d, image: e.target.value }))} placeholder="https://…" /></label>
                  </div>
                  <fieldset className="cbtx-opt-edit">
                    <legend>Options. Select the correct one.</legend>
                    {draft.options.map((o, i) => (
                      <div key={i} className={`cbtx-opt-row${draft.correct === OPTION_KEYS[i] ? " on" : ""}`}>
                        <label className="cbtx-opt-correct">
                          <input type="radio" name="correct" checked={draft.correct === OPTION_KEYS[i]} onChange={() => setDraft((d) => ({ ...d, correct: OPTION_KEYS[i] }))} />
                          <span className="cbtx-key">{OPTION_KEYS[i]}</span>
                          <span className="sr-only">Correct answer is {OPTION_KEYS[i]}</span>
                        </label>
                        <div className="cbtx-opt-input">
                          <input className="field" required value={o} onChange={(e) => setOpt(i, e.target.value)} aria-label={`Option ${OPTION_KEYS[i]}`} />
                          {o.includes("$") && <MathText as="div" className="cbtx-opt-preview" text={o} />}
                        </div>
                        {draft.options.length > 2 && <button type="button" className="cbtx-link" onClick={() => removeOpt(i)} aria-label={`Remove option ${OPTION_KEYS[i]}`}>Remove</button>}
                      </div>
                    ))}
                    {draft.options.length < 5 && <button type="button" className="cbtx-link" onClick={() => setDraft((d) => ({ ...d, options: [...d.options, ""] }))}>Add option {OPTION_KEYS[draft.options.length]}</button>}
                  </fieldset>
                  <label className="cbtx-stack"><span>Solution (shown after the student answers)</span>
                    <textarea className="field" rows={3} value={draft.solution} onChange={(e) => setDraft((d) => ({ ...d, solution: e.target.value }))} />
                  </label>
                  {draft.solution.includes("$") && <div className="cbtx-preview"><small>Preview</small><MathText as="div" text={draft.solution} /></div>}
                  <div className="actions">
                    <button className="btn primary" type="submit" disabled={busy}>{busy ? "Saving…" : draft.id ? "Save changes" : "Save question"}</button>
                    {!draft.id && <button className="btn dark" type="button" disabled={busy} onClick={(e) => void saveQuestion(e as unknown as React.FormEvent, true)}>Save and add another</button>}
                    <button className="btn" type="button" onClick={() => { setDraft(blankDraft(draft.subject)); setTab("questions"); }}>Cancel</button>
                  </div>
                </form>
              )}

              {tab === "import" && (
                <div className="card cbtx-form">
                  <h2>Paste a whole paper</h2>
                  <p className="cbtx-muted">One block per question: the question, options <code>A)</code> to <code>D)</code>, then <code>Answer: X</code>. Optional lines: <code>Solution:</code>, <code>Topic:</code>, <code>Image: https://…</code>. Put <code># Physics</code>, <code># Chemistry</code> or <code># Mathematics</code> above each section. Maths goes between <code>$…$</code>.</p>
                  <label className="cbtx-stack"><span>Questions</span>
                    <textarea className="field cbtx-mono" rows={14} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={IMPORT_EXAMPLE} />
                  </label>
                  <p><button type="button" className="cbtx-link" onClick={() => setImportText(IMPORT_EXAMPLE)}>Insert the example</button></p>
                  {parsed && (
                    <div className="cbtx-import-summary" role="status">
                      <strong>{parsed.questions.length} question{parsed.questions.length === 1 ? "" : "s"} ready</strong>
                      {parsed.questions.length > 0 && <span> · {SUBJECTS.map((s) => `${SUBJECT_LABEL[s]} ${parsed.questions.filter((q) => q.subject === s).length}`).join(" · ")}</span>}
                      {parsed.problems.length > 0 && (
                        <ul className="cbtx-problems">{parsed.problems.map((p, i) => <li key={i}>Line {p.line}: {p.message}</li>)}</ul>
                      )}
                    </div>
                  )}
                  {parsed && parsed.questions.length > 0 && (
                    <details className="cbtx-solution"><summary>Preview first question</summary>
                      <div>
                        <MathText as="div" text={parsed.questions[0].question_text} />
                        <ul className="cbtx-review-opts" style={{ marginTop: 8 }}>{parsed.questions[0].options.map((o, i) => <li key={i} className={OPTION_KEYS[i] === parsed.questions[0].correct_option ? "is-correct" : ""}><span className="cbtx-key">{OPTION_KEYS[i]}</span><MathText text={o} /></li>)}</ul>
                      </div>
                    </details>
                  )}
                  <label className="cbtx-check"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} disabled={paper.status === "published"} /> Replace all {questions.length} existing questions{paper.status === "published" ? " (unpublish first)" : ""}</label>
                  <div className="actions">
                    <button className="btn primary" type="button" disabled={busy || !parsed?.questions.length || parsed.problems.length > 0} onClick={() => void runImport()}>
                      {busy ? "Importing…" : parsed?.problems.length ? "Fix the problems above to import" : `Import ${parsed?.questions.length ?? 0} question${parsed?.questions.length === 1 ? "" : "s"}`}
                    </button>
                  </div>
                </div>
              )}

              {tab === "details" && details && (
                <>
                  <div className="card cbtx-form">
                    <h2>Publishing</h2>
                    <p className="cbtx-muted">
                      {paper.status === "published" ? "Students can see and take this paper." : paper.status === "archived" ? "Archived papers are hidden from students." : "Drafts are hidden from students."}
                      {" "}A paper can only be published when every question has an answer key.
                    </p>
                    {stats && (stats.exam_attempts > 0 || stats.practice_sessions > 0) && (
                      <p className="cbtx-muted">{stats.exam_attempts} mock exam attempts and {stats.practice_sessions} practice sessions by {stats.students} signed-in students{stats.average_percent != null ? ` · average ${stats.average_percent}%, best ${stats.best_percent}%` : ""}.</p>
                    )}
                    <div className="actions">
                      {paper.status !== "published" && <button className="btn primary" type="button" disabled={busy || missingKeys > 0 || !questions.length} onClick={() => void setStatus("published")}>Publish</button>}
                      {paper.status === "published" && <button className="btn" type="button" disabled={busy} onClick={() => void setStatus("draft")}>Unpublish (back to draft)</button>}
                      {paper.status !== "archived" && <button className="btn" type="button" disabled={busy} onClick={() => void setStatus("archived")}>Archive</button>}
                      {paper.status === "archived" && <button className="btn" type="button" disabled={busy} onClick={() => void setStatus("draft")}>Restore to draft</button>}
                    </div>
                    {missingKeys > 0 && <p className="cbtx-error-text">{missingKeys} question{missingKeys === 1 ? " has" : "s have"} no answer key yet.</p>}
                  </div>
                  <form className="card cbtx-form" onSubmit={saveDetails}>
                    <h2>Paper details</h2>
                    <div className="cbtx-form-grid">
                      <label className="full"><span>Title</span><input className="field" required minLength={3} value={details.title} onChange={(e) => setDetails({ ...details, title: e.target.value })} /></label>
                      <label><span>Type</span>
                        <select className="field" value={details.kind} onChange={(e) => setDetails({ ...details, kind: e.target.value as Paper["kind"] })}>
                          <option value="pyq">Previous year paper (PYQ)</option><option value="model">Model / practice paper</option>
                        </select>
                      </label>
                      {details.kind === "pyq" && <>
                        <label><span>Year</span><input className="field" type="number" min={2000} max={2100} value={details.year ?? ""} onChange={(e) => setDetails({ ...details, year: e.target.value ? Number(e.target.value) : null })} /></label>
                        <label><span>Session</span><input className="field" type="number" min={1} max={12} value={details.session ?? ""} onChange={(e) => setDetails({ ...details, session: e.target.value ? Number(e.target.value) : null })} /></label>
                      </>}
                      <label><span>Duration (minutes)</span><input className="field" type="number" min={5} max={600} required value={details.duration_minutes} onChange={(e) => setDetails({ ...details, duration_minutes: Number(e.target.value) })} /></label>
                      <label><span>Marks for correct</span><input className="field" type="number" min={0.25} step={0.25} required value={details.marks_correct} onChange={(e) => setDetails({ ...details, marks_correct: Number(e.target.value) })} /></label>
                      <label><span>Marks deducted for wrong</span><input className="field" type="number" min={0} step={0.25} required value={details.marks_wrong} onChange={(e) => setDetails({ ...details, marks_wrong: Number(e.target.value) })} /></label>
                      <label className="full"><span>Description</span><textarea className="field" rows={2} value={details.description ?? ""} onChange={(e) => setDetails({ ...details, description: e.target.value })} /></label>
                      <label className="full"><span>Source</span><input className="field" value={details.source_note ?? ""} onChange={(e) => setDetails({ ...details, source_note: e.target.value })} /></label>
                    </div>
                    <div className="actions"><button className="btn primary" type="submit" disabled={busy}>Save details</button></div>
                  </form>
                  {paper.status !== "published" && (
                    <div className="card cbtx-form">
                      <h2>Delete paper</h2>
                      <p className="cbtx-muted">Deletes the paper, its questions, answer keys and every student attempt on it. This cannot be undone.</p>
                      {confirmDelete === "paper" ? (
                        <div className="actions"><button className="btn primary" type="button" onClick={() => void deletePaper()}>Yes, delete “{paper.title}”</button><button className="btn" type="button" onClick={() => setConfirmDelete(null)}>Cancel</button></div>
                      ) : <div className="actions"><button className="btn" type="button" onClick={() => setConfirmDelete("paper")}>Delete paper…</button></div>}
                    </div>
                  )}
                </>
              )}

              {tab === "reports" && (
                reports.length ? (
                  <div className="table-wrap">
                    <table className="table">
                      <thead><tr><th scope="col">Question</th><th scope="col">Report</th><th scope="col">Date</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                      <tbody>
                        {reports.map((r) => (
                          <tr key={r.id}>
                            <th scope="row"><button type="button" className="cbtx-link" onClick={() => { const q = questions.find((x) => x.id === r.question_id); if (q) edit(q); }}>Q{qNumber(r.question_id)}</button></th>
                            <td>{r.reason}</td>
                            <td>{new Date(r.created_at).toLocaleDateString()}</td>
                            <td><span className={`cbtx-pill ${r.status}`}>{r.status}</span></td>
                            <td>{r.status === "open"
                              ? <><button className="cbtx-link" type="button" onClick={() => void setReportStatus(r, "fixed")}>Mark fixed</button> · <button className="cbtx-link" type="button" onClick={() => void setReportStatus(r, "rejected")}>Reject</button></>
                              : <button className="cbtx-link" type="button" onClick={() => void setReportStatus(r, "open")}>Reopen</button>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <div className="empty"><strong>No reports</strong><p>When a student reports a problem with a question in this paper, it shows up here.</p></div>
              )}
            </>
          )}
        </div>
      </section>
    </PageShell>
  );
}
