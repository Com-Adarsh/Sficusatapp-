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
        <a className="card" href="/admin/roles"><span className="chip">Admins only</span><h3 style={{ marginTop: 12 }}>Coordinators &amp; moderators</h3><p>Assign department coordinators and Samskara moderators.</p></a>
        <a className="card" href="/samskara/moderate"><span className="chip">Samskara moderators</span><h3 style={{ marginTop: 12 }}>Review Samskara media</h3><p>Approve or reject student photos and videos.</p></a>
        <a className="card" href="/attendance/manage"><span className="chip">Department coordinators</span><h3 style={{ marginTop: 12 }}>Record attendance</h3><p>Courses, class sessions and attendance marks.</p></a>
      </div>
      <div className="notice" style={{ marginTop: 18 }}><NoticeIcon kind="info" /><div><strong>Resource, opportunity and content moderation</strong><p>Pending resources, opportunities, events and announcements are published from the Supabase dashboard for now. The database does not yet give moderators a read policy for other people&apos;s drafts, so no counts are shown for them here.</p></div></div>
    </div></section>
  </PageShell>;
}
