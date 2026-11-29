import PageShell from "../../components/PageShell";
import { EmptyState, ErrorState, StatusChip, formatDate } from "../../components/States";
import { ProposeMatch, VolunteerReview } from "../SahayiActions";
import { requireCoordinator } from "@/lib/auth/viewer";

export const dynamic = "force-dynamic";

type Req = { id: string; course_or_programme: string; paper_or_subject: string; exam_date: string; exam_time: string; language: string | null; status: string };
type Vol = { id: string; department_programme: string | null; semester: number | null; subjects: string | null; languages: string | null; availability: string | null; status: string };

export default async function SahayiCoordinator() {
  const { supabase } = await requireCoordinator("/sahayi/coordinator", "sahayi");
  const [reqs, vols] = await Promise.all([
    supabase.from("scribe_requests").select("id,course_or_programme,paper_or_subject,exam_date,exam_time,language,status").in("status", ["open", "matching"]).order("exam_date"),
    supabase.from("scribe_volunteers").select("id,department_programme,semester,subjects,languages,availability,status").in("status", ["pending", "approved"]).order("created_at"),
  ]);
  const requests = (reqs.data ?? []) as Req[];
  const volunteers = (vols.data ?? []) as Vol[];
  const approved = volunteers.filter((v) => v.status === "approved").map((v) => ({ id: v.id, label: `${v.department_programme ?? "Volunteer"}${v.semester ? ` · Sem ${v.semester}` : ""}${v.languages ? ` · ${v.languages}` : ""}` }));
  const pending = volunteers.filter((v) => v.status === "pending");

  return <PageShell>
    <section className="hero compact"><div className="shell"><div className="eyebrow">Sahayi · Coordinator workspace</div><h1>Accessibility support, <em>organised.</em></h1><p>Review open requests, vet volunteers and propose matches. Share only the minimum information each party needs.</p><div className="actions"><a className="btn" href="/sahayi/coordinator/assignments">Confirmed assignments</a></div></div></section>
    <section className="section"><div className="shell">
      <div className="grid3">
        <div className="stat"><b>{requests.length}</b><span>Open requests</span></div>
        <div className="stat"><b>{approved.length}</b><span>Approved volunteers</span></div>
        <div className="stat"><b>{pending.length}</b><span>Volunteers awaiting review</span></div>
      </div>
      <h2 style={{ marginTop: 34 }}>Open requests</h2>
      {reqs.error ? <ErrorState title="Requests could not load" /> : requests.length === 0 ? <EmptyState title="No open requests" />
        : requests.map((r) => <article className="card" style={{ marginTop: 12 }} key={r.id}>
            <div className="chips" style={{ marginTop: 0 }}><span className="chip">{formatDate(r.exam_date)} · {r.exam_time.slice(0, 5)}</span><StatusChip status={r.status} />{r.language && <span className="chip">{r.language}</span>}</div>
            <h3 style={{ marginTop: 12 }}>{r.paper_or_subject}</h3><p>{r.course_or_programme}</p>
            <ProposeMatch requestId={r.id} volunteers={approved} />
          </article>)}
      <h2 style={{ marginTop: 34 }}>Volunteer applications</h2>
      {vols.error ? <ErrorState title="Volunteers could not load" /> : pending.length === 0 ? <EmptyState title="No applications waiting for review" />
        : <div className="grid2">{pending.map((v) => <article className="card" key={v.id}>
            <h3>{v.department_programme ?? "Programme not given"}{v.semester ? ` · Sem ${v.semester}` : ""}</h3>
            <p>Subjects: {v.subjects ?? "—"}<br />Languages: {v.languages ?? "—"}<br />Availability: {v.availability ?? "—"}</p>
            <VolunteerReview volunteerId={v.id} />
          </article>)}</div>}
    </div></section>
  </PageShell>;
}
