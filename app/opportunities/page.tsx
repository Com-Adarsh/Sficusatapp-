import FeatureIcon, { NoticeIcon } from "@/app/components/FeatureIcon";
import { ArrowUpRight } from "lucide-react";
import PageShell from "../components/PageShell";
import ModuleLogo from "../components/ModuleLogo";
import OpportunityCard from "../components/OpportunityCard";
import { listPublishedOpportunities } from "@/lib/opportunities-server";

export const dynamic = "force-dynamic";

const cats = [
  ["Scholarships", "Financial support", "scholarship", "/scholarships"],
  ["Internships", "Research & industry", "internship", "/opportunities/browse?category=internship"],
  ["Jobs", "Early career roles", "job", "/opportunities/browse?category=job"],
  ["Fellowships", "Academic & leadership", "fellowship", "/opportunities/browse?category=fellowship"],
] as const;

export default async function Opportunities() {
  const { rows, error } = await listPublishedOpportunities({ limit: 4 });
  return <PageShell>
    <section className="hero compact">
      <div className="shell">
        <div className="module-brand-row">
          <ModuleLogo type="scholarx" size="lg" />
          <div className="eyebrow"><i className="dot" /> ScholarX opportunities</div>
        </div>
        <h1>Find your next <em>opportunity.</em></h1>
        <p>Curated scholarships, internships, jobs and fellowships with clear eligibility, deadlines and verified application links.</p>
      </div>
    </section>
    <section className="section"><div className="shell"><div className="grid4">{cats.map(([t, d, i, href]) => <a className="card tone-amber" href={href} key={t}><FeatureIcon name={i} /><h3>{t}</h3><p>{d}</p><span className="card-go">Browse <ArrowUpRight size={16} aria-hidden="true" /></span></a>)}</div></div></section>
    <section className="section"><div className="shell">
      <div className="sectionhead"><div><h2>Closing next</h2><p>Published opportunities ordered by deadline. Always confirm details on the official page.</p></div><div className="actions"><a className="btn" href="/opportunities/browse">Browse all</a><a className="btn primary" href="/opportunities/submit">Add job / internship</a></div></div>
      {error ? <div className="empty"><strong>Opportunities are unavailable right now</strong><p>Please try again shortly.</p></div>
        : rows.length === 0 ? <div className="empty"><strong>No open opportunities yet</strong><p>Verified listings will appear here once moderators publish them. Know of one? <a href="/opportunities/submit">Submit it for review.</a></p></div>
        : <div className="grid2">{rows.map((item) => <OpportunityCard key={item.id} item={item} />)}</div>}
      <div className="notice" style={{ marginTop: 18 }}><NoticeIcon kind="alert" /><div><strong>Anti-scam notice</strong><p>Never pay unknown intermediaries for an application. Verify the original organisation and application page before sharing documents or money.</p></div></div>
    </div></section>
  </PageShell>;
}
