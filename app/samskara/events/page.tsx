import PageShell from "../../components/PageShell";
import ModuleLogo from "../../components/ModuleLogo";
import { EmptyState, ErrorState, formatDate } from "../../components/States";
import { listPublishedEvents } from "@/lib/content-server";

export const dynamic = "force-dynamic";

export default async function Events() {
  const { rows, error } = await listPublishedEvents("samskara");
  const now = Date.now();
  const upcoming = rows.filter((e) => new Date(e.ends_at ?? e.starts_at).getTime() >= now);
  const past = rows.filter((e) => new Date(e.ends_at ?? e.starts_at).getTime() < now).reverse();

  return (
    <PageShell>
      <section className="hero compact"><div className="shell">
        <div className="module-brand-row"><ModuleLogo type="samskara" size="md" /><div className="eyebrow">Samskara · Events</div></div>
        <h1>Cultural <em>events.</em></h1>
        <p>Programmes published by the Samskara team, with venue, timing and registration links.</p>
      </div></section>
      <section className="section"><div className="shell">
        {error ? <ErrorState title="Events could not load" />
          : upcoming.length === 0 ? <EmptyState title="No upcoming events published" action={<a className="btn" href="/samskara/volunteers">Volunteer with Samskara</a>}>New events are listed here once the cultural team publishes them.</EmptyState>
          : <div className="grid3">{upcoming.map((e) => (
              <article className="card" key={e.id}>
                {e.image_url && <img className="card-cover event-cover" src={e.image_url} alt={e.image_alt ?? ""} loading="lazy" />}
                {e.category && <span className="chip">{e.category.replace(/_/g, " ")}</span>}
                <h3 style={{ marginTop: 12 }}>{e.title}</h3>
                <p><strong><time dateTime={e.starts_at}>{formatDate(e.starts_at, true)}</time></strong>{e.venue ? ` · ${e.venue}` : ""}</p>
                {e.description && <p style={{ marginTop: 8 }}>{e.description}</p>}
                {e.registration_url && <div className="actions"><a className="btn primary" href={e.registration_url} target="_blank" rel="noopener noreferrer">Register<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span></a></div>}
              </article>))}
            </div>}
        {past.length > 0 && <>
          <h2 style={{ marginTop: 36 }}>Past events</h2>
          <ul className="list card" style={{ marginTop: 14 }}>{past.slice(0, 20).map((e) => <li className="listitem" key={e.id}><span>{e.title}</span><small>{formatDate(e.starts_at)}</small></li>)}</ul>
        </>}
      </div></section>
    </PageShell>
  );
}
