import PageShell from "../components/PageShell";
import { EmptyState, ErrorState, formatDate } from "../components/States";
import { createServerClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

type Notification = { id: string; title: string; body: string | null; read_at: string | null; created_at: string };

export default async function Notifications() {
  const s = await createServerClient();
  const { data: auth } = await s.auth.getClaims();
  if (!auth?.claims) redirect("/sign-in?next=/notifications");
  // The production table has no "type" column, so it is not selected.
  const { data, error } = await s.from("notifications").select("id,title,body,read_at,created_at").order("created_at", { ascending: false }).limit(50);
  const rows = (data ?? []) as Notification[];
  return <PageShell><section className="section"><div className="shell">
    <div className="eyebrow"><i className="dot" /> Notifications</div>
    <h1>Your updates, <em>in one place.</em></h1>
    <div style={{ marginTop: 24 }}>
      {error ? <ErrorState title="Notifications could not load" />
        : rows.length === 0 ? <EmptyState title="No notifications yet">Updates on your requests, tickets and registrations will appear here.</EmptyState>
        : <div className="grid2">{rows.map((n) => <article className="card" key={n.id}>
            <div className="chips" style={{ marginTop: 0 }}><span className={`chip${n.read_at ? "" : " chip-active"}`}>{n.read_at ? "Read" : "New"}</span><span className="fine">{formatDate(n.created_at, true)}</span></div>
            <h3 style={{ marginTop: 10 }}>{n.title}</h3><p>{n.body || "No additional details."}</p>
          </article>)}</div>}
    </div>
  </div></section></PageShell>;
}
