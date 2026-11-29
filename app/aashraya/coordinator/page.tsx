import PageShell from "../../components/PageShell";
import { requireCoordinator } from "@/lib/auth/viewer";

export const dynamic = "force-dynamic";

export default async function AashrayaCoordinator() {
  await requireCoordinator("/aashraya/coordinator", "aashraya");
  return <PageShell>
    <section className="hero compact"><div className="shell"><div className="eyebrow">Aashraya · Coordinator workspace</div><h1>Blood request <em>coordination.</em></h1><p>Review requests, check donor availability and move matches through a coordinator-led workflow.</p></div></section>
    <section className="section"><div className="shell">
      <div className="empty" role="status">
        <strong>The coordinator queue is not enabled yet</strong>
        <p>The database currently lets each requester and donor see only their own records. Coordinators need a dedicated access policy before requests and donors can be listed here. Until then, use the Supabase dashboard for coordination.</p>
      </div>
    </div></section>
  </PageShell>;
}
