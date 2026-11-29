import FeatureIcon, { NoticeIcon } from "@/app/components/FeatureIcon";
import PageShell from "../components/PageShell";
import { listPublishedResources } from "@/lib/resources-server";
import { RESOURCE_TYPE_LABELS } from "@/lib/resources";

export const dynamic = "force-dynamic";

const types = [
  ["Notes", "Course notes and study material", "notes", "notes"],
  ["Question Papers", "Previous examination papers", "papers", "question-papers"],
  ["Syllabus", "Programme and course syllabi", "syllabus", "syllabus"],
  ["Academic Updates", "Verified academic announcements", "updates", "academic-updates"],
] as const;

export default async function Resources() {
  const { rows, error } = await listPublishedResources({ limit: 5 });
  return <PageShell>
    <section className="hero compact"><div className="shell">
      <div className="module-brand-row">
        <img className="module-logo-img" src="/logos/abhimanyu-learning-space.png" alt="Abhimanyu Learning Space logo" />
        <div className="eyebrow"><i className="dot" /> Abhimanyu Learning Space</div>
      </div>
      <h1>Your academic <em>home.</em></h1>
      <p>Find notes, question papers, syllabi and verified academic updates by programme, semester and course.</p>
      <div className="actions"><a className="btn primary" href="/resources/browse">Browse resources</a><a className="btn" href="/resources/upload">Upload resource</a></div>
    </div></section>

    <section className="section"><div className="shell">
      <form className="searchbox" action="/resources/browse" method="get" role="search">
        <input className="field" name="q" placeholder="Search notes, courses, question papers…" aria-label="Search resources" />
        <button className="btn primary" type="submit">Search</button>
      </form>
      <div className="grid4" style={{ marginTop: 16 }}>
        {types.map(([t, d, i, slug]) => <a className="card tone-indigo" href={"/resources/browse?type=" + slug} key={t}><FeatureIcon name={i} /><h3>{t}</h3><p>{d}</p></a>)}
      </div>
    </div></section>

    <section className="section"><div className="shell">
      <div className="sectionhead"><div><h2>Recently added</h2><p>Only published resources from the live moderated catalogue appear here.</p></div><a className="btn" href="/resources/browse">View all</a></div>
      <div className="card"><div className="list">
        {error
          ? <div className="listitem"><div><strong>Resources are unavailable right now</strong><small>Please try again shortly.</small></div></div>
          : rows.length === 0
            ? <div className="listitem"><div><strong>No published resources yet</strong><small>Approved uploads will appear here automatically.</small></div></div>
            : rows.map((r) => <a className="listitem" href={"/resources/browse?q=" + encodeURIComponent(r.title)} key={r.id}>
              <div><strong>{r.title}</strong><br /><small>{r.programme ?? "CUSAT"} · {r.semester ? "Semester " + r.semester + " · " : ""}{RESOURCE_TYPE_LABELS[r.resourceType] ?? r.resourceType}</small></div><span aria-hidden="true">→</span>
            </a>)}
      </div></div>
    </div></section>

    <section className="section"><div className="shell"><div className="notice"><NoticeIcon kind="copyright" /><div><strong>Responsible sharing</strong><p>Upload only material you have the right to share. The platform should not host copyrighted textbooks or unauthorised scans.</p></div></div></div></section>
  </PageShell>;
}
