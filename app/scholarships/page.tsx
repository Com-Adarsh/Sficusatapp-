import PageShell from "../components/PageShell";
import OpportunityCard from "../components/OpportunityCard";
import ScholarshipForm from "./ScholarshipForm";
import { listPublishedOpportunities } from "@/lib/opportunities-server";

export const dynamic = "force-dynamic";

export default async function Scholarships() {
  const { rows, error } = await listPublishedOpportunities({ category: "scholarship" });
  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <div className="eyebrow">Opportunities · Scholarships</div>
          <h1>Find and share <em>scholarships.</em></h1>
          <p>Students can discover scholarships, contribute verified opportunities and ask questions through a moderated scholarship discussion space.</p>
          <div className="actions"><a className="btn primary" href="#add">Add scholarship</a></div>
        </div>
      </section>

      <section className="section">
        <div className="shell">
          {error ? (
            <div className="empty"><strong>Scholarships are unavailable right now</strong><p>Please try again shortly.</p></div>
          ) : rows.length === 0 ? (
            <div className="empty"><strong>No open scholarships yet</strong><p>Verified scholarships will appear here once moderators publish them. Know of one? <a href="#add">Submit it below.</a></p></div>
          ) : (
            <div className="grid3">
              {rows.map((item) => (
                <OpportunityCard key={item.id} item={item} extra={<a className="btn" href="/scholarships/chat">Ask a doubt</a>} />
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="section" id="add">
        <div className="shell">
          <div className="authcard wide">
            <ScholarshipForm />
          </div>
        </div>
      </section>
    </PageShell>
  );
}
