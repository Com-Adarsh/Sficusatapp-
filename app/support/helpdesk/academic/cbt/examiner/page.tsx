"use client";

import { useCallback, useEffect, useState } from "react";
import PageShell from "@/app/components/PageShell";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { CBT_BASE } from "@/lib/cbt";
import { useExaminer } from "../_components/useExaminer";
import ExaminerGate from "../_components/ExaminerGate";

const PATH = `${CBT_BASE}/examiner`;

type PaperRow = {
  id: string; slug: string; title: string; kind: "pyq" | "model"; year: number | null; session: number | null;
  status: "draft" | "published" | "archived"; duration_minutes: number; updated_at: string; cbt_questions: { count: number }[];
};
type Examiner = { user_id: string; email: string | null; created_at: string };

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "paper";

const EMPTY = { title: "", kind: "pyq" as "pyq" | "model", year: String(new Date().getFullYear()), session: "1", duration: "180", correct: "4", wrong: "1", description: "", source: "" };

export default function ExaminerHome() {
  const access = useExaminer();
  const [papers, setPapers] = useState<PaperRow[]>([]);
  const [openReports, setOpenReports] = useState<number | null>(null);
  const [examiners, setExaminers] = useState<Examiner[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    const supabase = createClient();
    const [p, r] = await Promise.all([
      supabase.from("cbt_papers").select("id,slug,title,kind,year,session,status,duration_minutes,updated_at,cbt_questions(count)").order("updated_at", { ascending: false }),
      supabase.from("cbt_question_reports").select("id", { count: "exact", head: true }).eq("status", "open"),
    ]);
    if (p.error) setError(friendlyError(p.error));
    setPapers((p.data ?? []) as unknown as PaperRow[]);
    setOpenReports(r.error ? null : r.count ?? 0);
  }, []);

  const loadExaminers = useCallback(async () => {
    const { data } = await createClient().from("cbt_examiners").select("user_id,email,created_at").order("created_at");
    setExaminers((data ?? []) as Examiner[]);
  }, []);

  useEffect(() => { if (access.state === "ok") void load(); }, [access.state, load]);
  useEffect(() => { if (access.isStaff) void loadExaminers(); }, [access.isStaff, loadExaminers]);

  const set = (k: keyof typeof EMPTY, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(""); setNote("");
    const supabase = createClient();
    const base = slugify(form.kind === "pyq" && form.year ? `${form.title}` : form.title);
    const row = {
      title: form.title.trim(), kind: form.kind,
      year: form.kind === "pyq" && form.year ? Number(form.year) : null,
      session: form.kind === "pyq" && form.session ? Number(form.session) : null,
      duration_minutes: Number(form.duration), marks_correct: Number(form.correct), marks_wrong: Number(form.wrong),
      description: form.description.trim() || null, source_note: form.source.trim() || null, status: "draft",
    };
    let res = await supabase.from("cbt_papers").insert({ ...row, slug: base }).select("id").single();
    if (res.error?.code === "23505") res = await supabase.from("cbt_papers").insert({ ...row, slug: `${base}-${Date.now().toString(36).slice(-4)}` }).select("id").single();
    setBusy(false);
    if (res.error) { setError(friendlyError(res.error, "Could not create the paper.")); return; }
    window.location.href = `${PATH}/${res.data.id}`;
  }

  async function addExaminer(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setNote("");
    const { error: rpcError } = await createClient().rpc("cbt_add_examiner", { p_email: email });
    if (rpcError) { setError(rpcError.message); return; }
    setNote(`${email.trim()} can now use the examiner workspace.`);
    setEmail("");
    void loadExaminers();
  }

  async function removeExaminer(x: Examiner) {
    const { error: rpcError } = await createClient().rpc("cbt_remove_examiner", { p_user_id: x.user_id });
    if (rpcError) { setError(rpcError.message); return; }
    void loadExaminers();
  }

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <a className="back" href={CBT_BASE}>← CBT mock tests</a>
          <div className="eyebrow" style={{ marginTop: 14 }}>CBT · Examiner workspace</div>
          <h1>Add papers and <em>answer keys.</em></h1>
          <p>Create a paper, add its questions with the correct option and solution for each, then publish it. Students never see the answer key before they submit.</p>
        </div>
      </section>
      <section className="section">
        <div className="shell">
          {access.state !== "ok" ? <ExaminerGate access={access} path={PATH} /> : (
            <>
              {error && <div className="notice cbtx-error" role="alert"><div><strong>Something went wrong</strong><p>{error}</p></div></div>}
              {note && <div className="notice" role="status" style={{ marginBottom: 16 }}><div><strong>{note}</strong></div></div>}

              <div className="sectionhead">
                <div><h2>Papers</h2><p>{papers.length} paper{papers.length === 1 ? "" : "s"}{openReports ? ` · ${openReports} open question report${openReports === 1 ? "" : "s"}` : ""}</p></div>
                <a className="btn primary" href="#new-paper">New paper</a>
              </div>
              {papers.length ? (
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th scope="col">Paper</th><th scope="col">Type</th><th scope="col">Questions</th><th scope="col">Status</th><th scope="col">Updated</th></tr></thead>
                    <tbody>
                      {papers.map((p) => (
                        <tr key={p.id}>
                          <th scope="row"><a className="text-link" href={`${PATH}/${p.id}`}>{p.title}</a></th>
                          <td>{p.kind === "pyq" ? `PYQ ${p.year ?? ""}${p.session ? ` · S${p.session}` : ""}` : "Model"}</td>
                          <td>{p.cbt_questions?.[0]?.count ?? 0}</td>
                          <td><span className={`cbtx-pill ${p.status}`}>{p.status}</span></td>
                          <td>{new Date(p.updated_at).toLocaleDateString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <div className="empty"><strong>No papers yet</strong><p>Create the first one below.</p></div>}

              <form id="new-paper" className="card cbtx-form" onSubmit={create}>
                <h2>New paper</h2>
                <p className="cbtx-muted">It starts as a draft. Nothing is visible to students until you publish it.</p>
                <div className="cbtx-form-grid">
                  <label className="full"><span>Title</span><input className="field" required minLength={3} maxLength={160} value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="CUSAT CAT 2025 Session 1" /></label>
                  <label><span>Type</span>
                    <select className="field" value={form.kind} onChange={(e) => set("kind", e.target.value)}>
                      <option value="pyq">Previous year paper (PYQ)</option>
                      <option value="model">Model / practice paper</option>
                    </select>
                  </label>
                  {form.kind === "pyq" && <>
                    <label><span>Year</span><input className="field" type="number" min={2000} max={2100} required value={form.year} onChange={(e) => set("year", e.target.value)} /></label>
                    <label><span>Session</span><input className="field" type="number" min={1} max={12} value={form.session} onChange={(e) => set("session", e.target.value)} /></label>
                  </>}
                  <label><span>Duration (minutes)</span><input className="field" type="number" min={5} max={600} required value={form.duration} onChange={(e) => set("duration", e.target.value)} /></label>
                  <label><span>Marks for correct</span><input className="field" type="number" min={0.25} step={0.25} required value={form.correct} onChange={(e) => set("correct", e.target.value)} /></label>
                  <label><span>Marks deducted for wrong</span><input className="field" type="number" min={0} step={0.25} required value={form.wrong} onChange={(e) => set("wrong", e.target.value)} /></label>
                  <label className="full"><span>Description (optional)</span><textarea className="field" rows={2} value={form.description} onChange={(e) => set("description", e.target.value)} /></label>
                  <label className="full"><span>Source (optional)</span><input className="field" value={form.source} onChange={(e) => set("source", e.target.value)} placeholder="e.g. CUSAT CAT 2025 Session 1 question paper released by CUSAT" /></label>
                </div>
                <div className="actions"><button className="btn primary" type="submit" disabled={busy}>{busy ? "Creating…" : "Create draft and add questions →"}</button></div>
              </form>

              {access.isStaff && (
                <div className="card cbtx-form">
                  <h2>Examiners</h2>
                  <p className="cbtx-muted">Support staff can always use this workspace. Add other people by the email they signed in with.</p>
                  <form className="cbtx-inline-form" onSubmit={addExaminer}>
                    <label className="sr-only" htmlFor="examiner-email">Examiner email</label>
                    <input id="examiner-email" className="field" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="examiner@cusat.ac.in" />
                    <button className="btn dark" type="submit">Add examiner</button>
                  </form>
                  {examiners.length ? (
                    <ul className="cbtx-people">
                      {examiners.map((x) => (
                        <li key={x.user_id}><span>{x.email ?? x.user_id}</span><small>added {new Date(x.created_at).toLocaleDateString()}</small>
                          <button className="cbtx-link" type="button" onClick={() => void removeExaminer(x)}>Remove</button></li>
                      ))}
                    </ul>
                  ) : <p className="cbtx-muted">No examiners added yet.</p>}
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </PageShell>
  );
}
