import { redirect } from "next/navigation";
import PageShell from "../../../components/PageShell";
import { EmptyState, ErrorState, StatusChip, formatDate } from "../../../components/States";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type BloodRequest = { id: string; blood_group: string; units: number; hospital: string; district: string; urgency: string; needed_by: string; status: string; created_at: string };

const STAGES = ["open", "matched", "fulfilled"];

export default async function Status() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/sign-in?next=/aashraya/request/status");
  // RLS returns only the signed-in requester's own requests.
  const { data, error } = await supabase
    .from("blood_requests")
    .select("id,blood_group,units,hospital,district,urgency,needed_by,status,created_at")
    .order("created_at", { ascending: false })
    .limit(50);
  const rows = (data ?? []) as BloodRequest[];

  return <PageShell>
    <section className="hero compact"><div className="shell"><div className="eyebrow">Aashraya</div><h1>Your blood <em>requests.</em></h1><p>Every request you have submitted, with its current coordination stage.</p><div className="actions"><a className="btn primary" href="/aashraya/request">New request</a></div></div></section>
    <section className="section"><div className="shell">
      {error ? <ErrorState title="Your requests could not load" />
        : rows.length === 0 ? <EmptyState title="You have not submitted any blood requests" action={<a className="btn primary" href="/aashraya/request">Request blood</a>} />
        : <div className="grid2">{rows.map((r) => (
            <article className="card" key={r.id}>
              <div className="chips" style={{ marginTop: 0 }}><span className="chip">{r.blood_group} · {r.units} unit{r.units === 1 ? "" : "s"}</span><span className="chip">{r.urgency}</span><StatusChip status={r.status} /></div>
              <h3 style={{ marginTop: 12 }}>{r.hospital}, {r.district}</h3>
              <p>Needed by {formatDate(r.needed_by, true)} · Reference {r.id.slice(0, 8).toUpperCase()}</p>
              <ol className="stage-track" aria-label="Request progress">
                {STAGES.map((stage) => {
                  const reached = r.status === "expired" ? false : STAGES.indexOf(r.status) >= STAGES.indexOf(stage);
                  return <li key={stage} className={reached ? "reached" : ""}><span aria-hidden="true">{reached ? "✓" : "○"}</span> {stage}{reached ? "" : " (pending)"}</li>;
                })}
              </ol>
              {r.status === "expired" && <p className="fine">This request expired. Submit a new one if blood is still needed.</p>}
            </article>))}
          </div>}
    </div></section>
  </PageShell>;
}
