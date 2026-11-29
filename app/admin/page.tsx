import { NoticeIcon } from "@/app/components/FeatureIcon";
import PageShell from "../components/PageShell";
import { requireCoordinator } from "@/lib/auth/viewer";

export const dynamic = "force-dynamic";

/** Queues where row level security lets moderators read every row, so the count is real. */
const QUEUES = [
  { label: "Open helpdesk tickets", table: "helpdesk_tickets", column: "status", values: ["open", "in_progress"], note: "Includes listing suggestions" },
  { label: "Grievances awaiting action", table: "grievances", column: "status", values: ["submitted", "under_review"], note: "Restricted to support staff" },
  { label: "Open Sahayi requests", table: "scribe_requests", column: "status", values: ["open", "matching"], note: "Handled by Sahayi coordinators", href: "/sahayi/coordinator" },
];

export default async function Admin() {
  const { supabase } = await requireCoordinator("/admin");
  const counts = await Promise.all(QUEUES.map(async (q) => {
    const { count, error } = await supabase.from(q.table).select("*", { count: "exact", head: true }).in(q.column, q.values);
    return error ? null : count ?? 0;
  }));

  return <PageShell>
    <section className="hero compact"><div className="shell"><div className="eyebrow">Operations workspace</div><h1>Moderation &amp; <em>operations.</em></h1><p>Live queue sizes for the areas your role can see. Counts come straight from the database.</p></div></section>
    <section className="section"><div className="shell">
      <div className="grid3">{QUEUES.map((q, i) => {
        const body = <><span className="chip">{q.note}</span><div className="stat" style={{ marginTop: 12, boxShadow: "none", padding: 0, border: 0 }}><b>{counts[i] ?? "—"}</b><span>{counts[i] === null ? "Not available in this database yet" : q.label}</span></div></>;
        return q.href ? <a className="card" href={q.href} key={q.table}>{body}</a> : <div className="card" key={q.table}>{body}</div>;
      })}</div>
      <div className="grid3" style={{ marginTop: 18 }}>
        <a className="card" href="/admin/moderators"><span className="chip">Superadmins only</span><h3 style={{ marginTop: 12 }}>Moderators by area</h3><p>Assign, change or remove moderators and department coordinators, and read the audit log.</p></a>
        <a className="card" href="/samskara/moderate"><span className="chip">Samskara moderators</span><h3 style={{ marginTop: 12 }}>Review Samskara media</h3><p>Approve or reject student photos and videos.</p></a>
        <a className="card" href="/samskara/events/manage"><span className="chip">Samskara moderators</span><h3 style={{ marginTop: 12 }}>Manage Samskara events</h3><p>Create, publish and remove events.</p></a>
        <a className="card" href="/resources/moderate"><span className="chip">Resource moderators</span><h3 style={{ marginTop: 12 }}>Review uploaded resources</h3><p>Publish or reject notes, question papers and syllabi.</p></a>
        <a className="card" href="/opportunities/moderate"><span className="chip">Opportunity moderators</span><h3 style={{ marginTop: 12 }}>Review opportunities</h3><p>Publish or remove student-submitted listings.</p></a>
      </div>
      <div className="notice" style={{ marginTop: 18 }}><NoticeIcon kind="info" /><div><strong>Each queue needs its own assignment</strong><p>Resource, opportunity, Samskara and CBT moderators are assigned per area by a superadmin. A queue only opens for the people assigned to it (and superadmins); the database refuses everyone else, even direct requests.</p></div></div>
    </div></section>
  </PageShell>;
}
