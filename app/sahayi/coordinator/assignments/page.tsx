import PageShell from "../../../components/PageShell";
import { EmptyState, ErrorState, StatusChip, formatDate } from "../../../components/States";
import { CompleteAssignment } from "../../SahayiActions";
import { requireCoordinator } from "@/lib/auth/viewer";

export const dynamic = "force-dynamic";

type Row = { id: string; request_id: string; status: string; created_at: string; scribe_volunteers: { user_id: string } | { user_id: string }[] | null };

export default async function CoordinatorAssignments() {
  const { supabase } = await requireCoordinator("/sahayi/coordinator/assignments", "sahayi");
  const { data, error } = await supabase.from("scribe_assignments").select("id,request_id,status,created_at,scribe_volunteers(user_id)").in("status", ["proposed", "volunteer_confirmed", "requester_confirmed", "confirmed"]).order("created_at", { ascending: false });
  const rows = (data ?? []) as Row[];
  return <PageShell>
    <section className="hero compact"><div className="shell"><div className="eyebrow">Sahayi Coordinator</div><h1>Assignments &amp; <em>completion.</em></h1><p>Track confirmations and complete assignments. Completing one issues the volunteer a verifiable certificate.</p><div className="actions"><a className="btn" href="/sahayi/coordinator">Back to requests</a></div></div></section>
    <section className="section"><div className="shell">
      {error ? <ErrorState title="Assignments could not load" /> : rows.length === 0 ? <EmptyState title="No active assignments" />
        : <div className="grid2">{rows.map((a) => {
            const v = Array.isArray(a.scribe_volunteers) ? a.scribe_volunteers[0] : a.scribe_volunteers;
            return <article className="card" key={a.id}>
              <StatusChip status={a.status} />
              <h3 style={{ marginTop: 12 }}>Assignment {a.id.slice(0, 8).toUpperCase()}</h3>
              <p>Proposed {formatDate(a.created_at)}</p>
              {a.status === "confirmed" && v ? <CompleteAssignment assignmentId={a.id} requestId={a.request_id} recipientId={v.user_id} /> : <p className="fine">Waiting for both parties to confirm.</p>}
            </article>;
          })}</div>}
    </div></section>
  </PageShell>;
}
