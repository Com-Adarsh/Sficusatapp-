import { NoticeIcon } from "@/app/components/FeatureIcon";
import PageShell from "../../components/PageShell";
import { EmptyState, ErrorState, formatDate } from "../../components/States";
import { listPublishedEvents } from "@/lib/content-server";

export const dynamic = "force-dynamic";

export default async function Camps() {
  const { rows, error } = await listPublishedEvents("camps");
  const upcoming = rows.filter((e) => new Date(e.ends_at ?? e.starts_at).getTime() >= Date.now());
  return <PageShell>
    <section className="hero compact"><div className="shell"><div className="eyebrow">Aashraya</div><h1>Donation <em>camps.</em></h1><p>Verified campus drives and partner blood-bank camps, published by Aashraya coordinators.</p></div></section>
    <section className="section"><div className="shell">
      {error ? <ErrorState title="Camps could not load" />
        : upcoming.length === 0 ? <EmptyState title="No upcoming camps published" action={<a className="btn primary" href="/aashraya/donor">Register as a donor</a>}>Registered donors are the first to hear when a camp is announced.</EmptyState>
        : <div className="grid2">{upcoming.map((c) => (
            <article className="card" key={c.id}>
              <h3>{c.title}</h3>
              <p><strong><time dateTime={c.starts_at}>{formatDate(c.starts_at, true)}</time></strong>{c.venue ? ` · ${c.venue}` : ""}</p>
              {c.description && <p style={{ marginTop: 8 }}>{c.description}</p>}
              {c.registration_url && <div className="actions"><a className="btn primary" href={c.registration_url} target="_blank" rel="noopener noreferrer">Register for a slot<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span></a></div>}
            </article>))}
          </div>}
      <div className="notice" style={{ marginTop: 18 }}><NoticeIcon kind="alert" /><div><strong>Before donating</strong><p>Follow the eligibility guidance of the participating blood bank or hospital. Aashraya does not make medical eligibility decisions.</p></div></div>
    </div></section>
  </PageShell>;
}
