import FeatureIcon from "@/app/components/FeatureIcon";
import PageShell from "../../components/PageShell";
import { EmptyState, ErrorState, formatDate } from "../../components/States";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Issue = { id: string; title: string; issue_label: string | null; pdf_url: string | null; cover_url: string | null; published_at: string | null };

export default async function Magazine() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("magazine_issues")
    .select("id,title,issue_label,pdf_url,cover_url,published_at")
    .eq("status", "published")
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(60);
  const issues = (data ?? []) as Issue[];
  return (
    <PageShell>
      <section className="hero compact"><div className="shell">
        <div className="eyebrow">Samskara · Magazine</div>
        <h1>Stories worth <em>reading.</em></h1>
        <p>Published issues of the Samskara digital magazine.</p>
      </div></section>
      <section className="section"><div className="shell">
        {error ? <ErrorState title="Magazine issues could not load" />
          : issues.length === 0 ? <EmptyState title="No magazine issues published yet">Issues appear here as soon as the editorial team publishes them.</EmptyState>
          : <div className="grid3">{issues.map((i) => (
              <article className="card" key={i.id}>
                {i.cover_url ? <img className="card-cover" src={i.cover_url} alt={`Cover of ${i.title}`} loading="lazy" /> : <FeatureIcon name="magazine" />}
                {i.issue_label && <span className="chip">{i.issue_label}</span>}
                <h3 style={{ marginTop: 12 }}>{i.title}</h3>
                <p>{i.published_at ? `Published ${formatDate(i.published_at)}` : ""}</p>
                {i.pdf_url && <div className="actions"><a className="btn primary" href={i.pdf_url} target="_blank" rel="noopener noreferrer">Read issue<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span></a></div>}
              </article>))}
            </div>}
      </div></section>
    </PageShell>
  );
}
