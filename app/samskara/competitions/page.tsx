import { NoticeIcon } from "@/app/components/FeatureIcon";
import PageShell from "../../components/PageShell";
import ModuleLogo from "../../components/ModuleLogo";
import { EmptyState, ErrorState, formatDate } from "../../components/States";
import { isOpen, listPublishedCompetitions } from "@/lib/content-server";

export const dynamic = "force-dynamic";

export default async function Competitions() {
  const { rows, error } = await listPublishedCompetitions();
  return (
    <PageShell>
      <section className="hero compact"><div className="shell">
        <div className="module-brand-row"><ModuleLogo type="samskara" size="md" /><div className="eyebrow">Samskara · Competitions</div></div>
        <h1>Compete. Create. <em>Celebrate.</em></h1>
        <p>Published competitions with their rules and registration deadlines. Registration needs a signed-in student account.</p>
      </div></section>
      <section className="section"><div className="shell">
        {error ? <ErrorState title="Competitions could not load" />
          : rows.length === 0 ? <EmptyState title="No competitions open right now">Competitions appear here when the Samskara team publishes them.</EmptyState>
          : <div className="grid2">{rows.map((c) => {
              const open = isOpen(c);
              return (
                <article className="card" key={c.id}>
                  <div className="chips" style={{ marginTop: 0 }}>
                    {c.mode && <span className="chip">{c.mode === "both" ? "Individual or team" : c.mode}</span>}
                    <span className="status">{open ? "Registration open" : "Registration closed"}</span>
                  </div>
                  <h3 style={{ marginTop: 12 }}>{c.title}</h3>
                  {c.rules && <p style={{ whiteSpace: "pre-line" }}>{c.rules}</p>}
                  <p className="fine" style={{ marginTop: 10 }}>{c.registration_deadline ? `Deadline ${formatDate(c.registration_deadline, true)}` : "No deadline published"}</p>
                  {open && <div className="actions"><a className="btn primary" href={`/samskara/competitions/register?competition=${c.id}`}>Register</a></div>}
                </article>
              );
            })}</div>}
        <div className="notice" style={{ marginTop: 18 }}><NoticeIcon kind="results" /><div><strong>Results</strong><p>Results are published only after coordinator verification.</p></div></div>
      </div></section>
    </PageShell>
  );
}
