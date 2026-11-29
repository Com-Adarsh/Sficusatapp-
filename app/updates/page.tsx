import PageShell from "../components/PageShell";
import { EmptyState, ErrorState, formatDate } from "../components/States";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Announcement = { id: string; title: string; body: string; category: string; source_url: string | null; pinned: boolean; published_at: string | null; created_at: string };

const label = (c: string) => c.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());

export default async function Updates({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const active = typeof params.category === "string" ? params.category : "all";
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("announcements")
    .select("id,title,body,category,source_url,pinned,published_at,created_at")
    .eq("status", "published")
    .order("pinned", { ascending: false })
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(100);
  const all = (data ?? []) as Announcement[];
  const categories = Array.from(new Set(all.map((a) => a.category))).sort();
  const rows = active === "all" ? all : all.filter((a) => a.category === active);

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <div className="eyebrow">Updates</div>
          <h1>What&apos;s happening <em>now.</em></h1>
          <p>Announcements, academic notices, opportunities and initiative updates. Organisational posts are labelled SFI CUSAT, and academic notices link to the official source.</p>
        </div>
      </section>
      <section className="section">
        <div className="shell">
          {categories.length > 1 && (
            <nav className="chips" aria-label="Filter updates by category" style={{ marginTop: 0, marginBottom: 20 }}>
              {["all", ...categories].map((c) => (
                <a key={c} href={c === "all" ? "/updates" : `/updates?category=${encodeURIComponent(c)}`} className={`chip${active === c ? " chip-active" : ""}`} aria-current={active === c ? "page" : undefined}>{c === "all" ? "All" : label(c)}</a>
              ))}
            </nav>
          )}
          {error ? <ErrorState title="Updates could not load" />
            : rows.length === 0 ? <EmptyState title="No published updates yet" action={<a className="btn" href="/notifications">Your notifications</a>}>Verified announcements appear here as soon as they are published.</EmptyState>
            : <div className="list card">
                {rows.map((a) => (
                  <article className="update-item" key={a.id}>
                    <div className="chips" style={{ marginTop: 0 }}>
                      {a.pinned && <span className="chip chip-active">Pinned</span>}
                      <span className="chip">{label(a.category)}</span>
                      <span className="fine">{formatDate(a.published_at ?? a.created_at)}</span>
                    </div>
                    <h3>{a.title}</h3>
                    <p>{a.body}</p>
                    {a.source_url && <a className="text-link" href={a.source_url} target="_blank" rel="noopener noreferrer">Official source<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span></a>}
                  </article>
                ))}
              </div>}
        </div>
      </section>
    </PageShell>
  );
}
