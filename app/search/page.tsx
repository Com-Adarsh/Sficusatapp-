import FeatureIcon, { type FeatureName } from "@/app/components/FeatureIcon";
import PageShell from "../components/PageShell";
import { ErrorState } from "../components/States";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const SECTIONS: [title: string, kind: string, href: string, icon: FeatureName][] = [
  ["Abhimanyu Learning Space", "Academic resources", "/resources", "learn"],
  ["Question papers and notes", "Academic resources", "/resources/browse", "papers"],
  ["Study AI", "Ask questions about your subjects", "/ai", "ai"],
  ["Scholarships", "Opportunities", "/scholarships", "scholarship"],
  ["Opportunities", "Internships, jobs and fellowships", "/opportunities", "opportunities"],
  ["Aashraya", "Blood donation support", "/aashraya", "blood"],
  ["Sahayi", "Scribe and accessibility support", "/sahayi", "scribe"],
  ["Samskara", "Cultural events, competitions, magazine", "/samskara", "culture"],
  ["Student Support", "Helpdesk, grievances and issues", "/support", "support"],
  ["Hostel helpdesk", "Hostels for boys and girls", "/support/helpdesk/hostels", "hostel"],
  ["Student Dashboard", "Your requests and notifications", "/dashboard", "dashboard"],
  ["Student Profile", "Academic details and preferences", "/profile", "profile"],
  ["Updates", "Announcements and organisational posts", "/updates", "updates"],
];

// Escape PostgREST pattern and filter syntax in user input.
const clean = (q: string) => q.replace(/[%_,()*\\]/g, " ").trim();

export default async function Search({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 80) : "";
  const term = clean(q);
  const sections = term ? SECTIONS.filter((s) => s.join(" ").toLowerCase().includes(term.toLowerCase())) : SECTIONS;

  let resources: { id: string; title: string; category?: string | null; resource_type?: string | null; external_url?: string | null }[] = [];
  let opportunities: { id: string; title: string; category: string; organisation: string | null }[] = [];
  let failed = false;
  if (term.length >= 2) {
    const supabase = await createClient();
    const [r, o] = await Promise.all([
      supabase.from("resources").select("*").eq("status", "published").or(`title.ilike.*${term}*,description.ilike.*${term}*`).limit(10),
      supabase.from("opportunities").select("id,title,category,organisation").eq("status", "published").or(`title.ilike.*${term}*,description.ilike.*${term}*`).limit(10),
    ]);
    failed = !!(r.error || o.error);
    resources = (r.data ?? []) as typeof resources;
    opportunities = (o.data ?? []) as typeof opportunities;
  }
  const total = sections.length + resources.length + opportunities.length;

  return <PageShell>
    <section className="hero compact"><div className="shell"><div className="eyebrow">Search</div><h1>Find it <em>faster.</em></h1><p>Search platform sections, published resources and live opportunities.</p></div></section>
    <section className="section"><div className="shell">
      <form className="searchbox" role="search" action="/search">
        <label htmlFor="q" className="sr-only">Search</label>
        <input id="q" name="q" className="field" defaultValue={q} autoFocus placeholder="Try notes, blood, hostel, scholarship…" />
        <button className="btn primary">Search</button>
      </form>
      {term && <p className="fine" role="status" style={{ marginTop: 12 }}>{total} result{total === 1 ? "" : "s"} for “{q}”</p>}
      {failed && <div style={{ marginTop: 18 }}><ErrorState title="Live results could not load">Section results are still shown below.</ErrorState></div>}
      {resources.length > 0 && <><h2 style={{ marginTop: 28 }}>Resources</h2><ul className="list card" style={{ marginTop: 12 }}>{resources.map((r) => <li className="listitem" key={r.id}><a className="text-link" href={`/resources/browse?q=${encodeURIComponent(r.title)}`}>{r.title}</a><small>{(r.resource_type ?? r.category ?? "resource").replace(/_/g, " ")}</small></li>)}</ul></>}
      {opportunities.length > 0 && <><h2 style={{ marginTop: 28 }}>Opportunities</h2><ul className="list card" style={{ marginTop: 12 }}>{opportunities.map((o) => <li className="listitem" key={o.id}><a className="text-link" href={`/opportunities/browse?q=${encodeURIComponent(o.title)}`}>{o.title}</a><small>{o.organisation ?? o.category}</small></li>)}</ul></>}
      {sections.length > 0 ? <>
        {term && <h2 style={{ marginTop: 28 }}>Sections</h2>}
        <div className="grid2" style={{ marginTop: 14 }}>{sections.map((x) => <a className="card" href={x[2]} key={x[2]}><FeatureIcon name={x[3]} /><h3>{x[0]}</h3><p>{x[1]}</p></a>)}</div>
      </> : total === 0 && <div className="empty" style={{ marginTop: 18 }} role="status"><strong>No results</strong><p>Try “blood”, “notes”, “support”, “events” or “scholarship”.</p></div>}
    </div></section>
  </PageShell>;
}
