import { NoticeIcon } from "@/app/components/FeatureIcon";
import PageShell from "../../components/PageShell";
import { EmptyState, ErrorState, StatusChip, formatDate } from "../../components/States";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Issue = { id: string; title: string; description: string; category: string; status: string; created_at: string };

export default async function Issues() {
  const supabase = await createClient();
  // RLS only exposes moderated issues (acknowledged, in progress, resolved, closed).
  const { data, error } = await supabase
    .from("issues")
    .select("id,title,description,category,status,created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  const issues = (data ?? []) as Issue[];

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <div className="eyebrow"><i className="dot" /> Student Issues</div>
          <h1>Issues students are <em>raising.</em></h1>
          <p>Moderated, anonymised issues raised by CUSAT students. New issues appear here once a moderator has reviewed them.</p>
          <div className="actions"><a className="btn primary" href="/support/issues/new">Raise an issue</a><a className="btn" href="/support/interventions">See outcomes</a></div>
        </div>
      </section>
      <section className="section">
        <div className="shell">
          {error ? <ErrorState title="Issues could not load" />
            : issues.length === 0 ? <EmptyState title="No published issues yet" action={<a className="btn primary" href="/support/issues/new">Raise the first issue</a>}>When a moderator acknowledges a submitted issue, it is listed here without the author&apos;s identity.</EmptyState>
            : <div className="grid2">
                {issues.map((issue) => (
                  <article className="card" key={issue.id}>
                    <div className="chips" style={{ marginTop: 0 }}><span className="chip">{issue.category}</span><StatusChip status={issue.status} /></div>
                    <h3 style={{ marginTop: 12 }}>{issue.title}</h3>
                    <p>{issue.description}</p>
                    <p className="fine" style={{ marginTop: 10 }}>Raised {formatDate(issue.created_at)}</p>
                  </article>
                ))}
              </div>}
          <div className="notice" style={{ marginTop: 18 }}>
            <NoticeIcon kind="info" />
            <div><strong>Privacy first</strong><p>Public issue listings are moderated and anonymised. Serious matters should also be reported through the relevant official university or statutory channel.</p></div>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
