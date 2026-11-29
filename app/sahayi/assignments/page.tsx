import { redirect } from "next/navigation";
import PageShell from "../../components/PageShell";
import { EmptyState, ErrorState, StatusChip, formatDate } from "../../components/States";
import { VolunteerResponse } from "../SahayiActions";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Assignment = { id: string; status: string; requester_confirmed_at: string | null; volunteer_confirmed_at: string | null; created_at: string };

export default async function Assignments() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/sign-in?next=/sahayi/assignments");
  const { data: volunteer, error: vError } = await supabase.from("scribe_volunteers").select("id,status").eq("user_id", auth.claims.sub).maybeSingle();
  const { data, error } = volunteer
    ? await supabase.from("scribe_assignments").select("id,status,requester_confirmed_at,volunteer_confirmed_at,created_at").eq("volunteer_id", volunteer.id).order("created_at", { ascending: false })
    : { data: [], error: null };
  const rows = (data ?? []) as Assignment[];

  return <PageShell>
    <section className="hero compact"><div className="shell"><div className="eyebrow">Sahayi · Volunteer</div><h1>My <em>assignments.</em></h1><p>Review proposed matches and respond before an assignment is confirmed. Exam details are shared on a minimum-necessary basis by the coordinator.</p></div></section>
    <section className="section"><div className="shell">
      {vError || error ? <ErrorState title="Assignments could not load" />
        : !volunteer ? <EmptyState title="You are not registered as a Sahayi volunteer" action={<a className="btn primary" href="/sahayi/volunteer">Become a scribe</a>} />
        : <>
            <p className="fine" style={{ marginBottom: 14 }}>Volunteer application status: <StatusChip status={volunteer.status} /></p>
            {rows.length === 0 ? <EmptyState title="No assignments yet">When a coordinator proposes a match for you, it appears here.</EmptyState>
              : <div className="grid2">{rows.map((a) => (
                  <article className="card" key={a.id}>
                    <div className="chips" style={{ marginTop: 0 }}><StatusChip status={a.status} />{a.requester_confirmed_at && <span className="chip">Requester confirmed</span>}</div>
                    <h3 style={{ marginTop: 12 }}>Assignment {a.id.slice(0, 8).toUpperCase()}</h3>
                    <p>Proposed {formatDate(a.created_at)}</p>
                    {(a.status === "proposed" || a.status === "requester_confirmed") && !a.volunteer_confirmed_at && <VolunteerResponse assignmentId={a.id} requesterConfirmed={!!a.requester_confirmed_at} />}
                  </article>))}
                </div>}
          </>}
    </div></section>
  </PageShell>;
}
