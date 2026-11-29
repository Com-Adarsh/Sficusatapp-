import PageShell from "../../components/PageShell";
import { EmptyState, ErrorState, StatusChip, formatDate } from "../../components/States";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Row = Record<string, unknown> & { id: string; status: string; created_at: string };
const text = (row: Row, ...keys: string[]) => keys.map((k) => row[k]).find((v): v is string => typeof v === "string" && v.trim() !== "") ?? null;

export default async function Interventions() {
  const supabase = await createClient();
  // RLS only exposes completed interventions. The production table has drifted from
  // migration 0005, so read every column and render whichever descriptive fields exist.
  const { data, error } = await supabase.from("interventions").select("*").order("created_at", { ascending: false }).limit(100);
  const rows = (data ?? []) as Row[];

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <div className="eyebrow"><i className="dot" /> Interventions</div>
          <h1>From issue to <em>outcome.</em></h1>
          <p>Documented actions taken on student issues, published once they are complete.</p>
          <div className="actions"><a className="btn" href="/support/issues">Browse student issues</a></div>
        </div>
      </section>
      <section className="section">
        <div className="shell">
          {error ? <ErrorState title="Interventions could not load" />
            : rows.length === 0 ? <EmptyState title="No completed interventions published yet">Completed actions on student issues will be recorded here.</EmptyState>
            : <div className="grid2">
                {rows.map((row) => (
                  <article className="card" key={row.id}>
                    <StatusChip status={row.status} />
                    <h3 style={{ marginTop: 12 }}>{text(row, "action", "title", "summary") ?? "Intervention"}</h3>
                    {text(row, "outcome", "description", "result") && <p>{text(row, "outcome", "description", "result")}</p>}
                    <p className="fine" style={{ marginTop: 10 }}>Recorded {formatDate(row.created_at)}</p>
                  </article>
                ))}
              </div>}
        </div>
      </section>
    </PageShell>
  );
}
