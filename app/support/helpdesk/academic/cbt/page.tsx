import type { Metadata } from "next";
import PageShell from "../../../../components/PageShell";
import { listPapers } from "@/lib/cbt-server";
import { CBT_BASE, SUBJECT_LABEL, formatDuration, paperLabel, type PaperOverview } from "@/lib/cbt";
import { pageMetadata } from "@/lib/seo";
import ResumeBanner from "./_components/ResumeBanner";
import FeatureIcon from "@/app/components/FeatureIcon";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata(
  "CUSAT CAT mock tests",
  "Free CUSAT CAT computer-based mock tests from SFI CUSAT: timed full papers in Physics, Chemistry and Mathematics with +4/−1 marking, practice mode with solutions, and score tracking.",
  CBT_BASE,
);

function PaperCard({ p }: { p: PaperOverview }) {
  const counts = [
    ["physics", p.physics_count], ["chemistry", p.chemistry_count], ["maths", p.maths_count],
  ].filter(([, n]) => Number(n) > 0) as [keyof typeof SUBJECT_LABEL, number][];
  return (
    <article className="card cbtx-paper">
      <div className="chips" style={{ marginTop: 0 }}>
        <span className="status">{p.kind === "pyq" ? "Previous year paper" : "Model paper"}</span>
        {p.kind === "pyq" && <span className="chip">{paperLabel(p)}</span>}
      </div>
      <h3>{p.title}</h3>
      <div className="cbt-exam-meta">
        <span>{p.question_count} questions</span>
        <span>{formatDuration(p.duration_minutes * 60)}</span>
        <span>+{p.marks_correct} / −{p.marks_wrong}</span>
      </div>
      <p>{counts.map(([s, n]) => `${SUBJECT_LABEL[s]} ${n}`).join(" · ")}</p>
      <div className="actions" style={{ marginTop: 18 }}>
        <a className="btn primary" href={`${CBT_BASE}/exam/${p.slug}`}>Start mock exam →</a>
        <a className="btn" href={`${CBT_BASE}/practice/${p.slug}`}>Practice mode</a>
      </div>
    </article>
  );
}

export default async function CBT() {
  const { papers, error, notSetUp } = await listPapers();
  const pyq = papers.filter((p) => p.kind === "pyq");
  const model = papers.filter((p) => p.kind === "model");
  const years = [...new Set(pyq.map((p) => p.year ?? 0))];

  return (
    <PageShell>
      <section className="hero compact cbt-hero">
        <div className="shell">
          <div className="eyebrow">Academic Helpdesk · CBT</div>
          <h1>CUSAT CAT mock tests that feel like <em>the real exam.</em></h1>
          <p>Timed computer-based tests in the CUSAT CAT pattern: Physics, Chemistry and Mathematics, +4 for a correct answer and −1 for a wrong one. Free for every student.</p>
          <div className="actions">
            <a className="btn primary" href="#papers">Choose a paper →</a>
            <a className="btn" href={`${CBT_BASE}/history`}>My results</a>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="shell">
          <ResumeBanner papers={papers} />
          <div className="grid3 cbtx-features">
            <article className="card"><FeatureIcon name="schedule" /><h3>Mock exam</h3><p>The full paper against the clock, with section tabs, a question palette, mark-for-review, pause and resume. It submits itself when time is up.</p></article>
            <article className="card"><FeatureIcon name="notes" /><h3>Practice mode</h3><p>One question at a time, by subject, in paper order or shuffled. You see straight away whether you are right, with a worked solution.</p></article>
            <article className="card"><FeatureIcon name="results" /><h3>Score analysis</h3><p>Total and subject-wise scores, accuracy, time used and a full answer review. Signed-in students keep every attempt in My results.</p></article>
          </div>
        </div>
      </section>

      <section className="section" id="papers" style={{ paddingTop: 0 }}>
        <div className="shell">
          {error ? (
            <div className="empty" role="status">
              <strong>{notSetUp ? "The question bank is not set up yet" : "Could not load papers"}</strong>
              <p>{notSetUp ? "Mock tests will appear here once the SFI CUSAT team publishes the first paper." : "Please refresh the page in a moment."}</p>
            </div>
          ) : !papers.length ? (
            <div className="empty" role="status"><strong>No papers published yet</strong><p>Check back soon. The academic team is adding CUSAT CAT papers.</p></div>
          ) : (
            <>
              {years.map((y) => (
                <div key={y} className="cbtx-year">
                  <div className="sectionhead"><div><h2>CUSAT CAT {y || ""} previous year papers</h2><p>Real CUSAT CAT question papers, by session.</p></div></div>
                  <div className="grid2">{pyq.filter((p) => (p.year ?? 0) === y).map((p) => <PaperCard key={p.id} p={p} />)}</div>
                </div>
              ))}
              {model.length > 0 && (
                <div className="cbtx-year">
                  <div className="sectionhead"><div><h2>Model papers</h2><p>Practice papers written by the SFI CUSAT academic team in the CUSAT CAT format.</p></div></div>
                  <div className="grid2">{model.map((p) => <PaperCard key={p.id} p={p} />)}</div>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="shell">
          <div className="notice">
            <div>
              <strong>About the CUSAT CAT pattern</strong>
              <p>The full CUSAT CAT is a 3-hour paper of 225 single-correct questions: Physics 75, Chemistry 60 and Mathematics 90. Each correct answer earns 4 marks, each wrong answer loses 1, and unattempted questions score 0. Model papers here are shorter so you can practise in one sitting.</p>
              <p>Examiners and faculty: add papers and answer keys in the <a className="text-link" href={`${CBT_BASE}/examiner`}>examiner workspace</a>.</p>
              <p>This is an SFI CUSAT student service and is not affiliated with CUSAT's admissions office. Spotted a mistake in a question? Use “Report a problem” under it.</p>
            </div>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
