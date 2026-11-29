"use client";

import { useCallback, useEffect, useState } from "react";
import PageShell from "@/app/components/PageShell";
import ModerationGate from "@/app/components/ModerationGate";
import { EmptyState, ErrorState, FormMessage, formatDate } from "@/app/components/States";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { useAppAccess } from "@/lib/hooks/use-app-access";
import { isDenied } from "@/lib/moderation";

type Status = "draft" | "published";
type Row = {
  id: string; title: string; category: string; organisation: string; description: string | null; eligibility: string | null;
  deadline: string | null; apply_url: string | null; status: string; verified: boolean; created_at: string;
};
const COLUMNS = "id,title,category,organisation,description,eligibility,deadline,apply_url,status,verified,created_at";
const TABS: { key: Status; label: string }[] = [
  { key: "draft", label: "Waiting for review" },
  { key: "published", label: "Published" },
];
const PATH = "/opportunities/moderate";

export default function ModerateOpportunities() {
  const access = useAppAccess();
  const allowed = access.canModerate("opportunities");
  const [tab, setTab] = useState<Status>("draft");
  const [rows, setRows] = useState<Row[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const load = useCallback(async (status: Status) => {
    setState("loading");
    const { data, error } = await createClient().from("opportunities").select(COLUMNS).eq("status", status).order("created_at", { ascending: status === "draft" }).limit(100);
    if (error) { setState("error"); return; }
    setRows((data ?? []) as Row[]);
    setState("ready");
  }, []);

  useEffect(() => { if (access.state === "ready" && allowed) void load(tab); }, [access.state, allowed, tab, load]);

  const denied = "You can't review this opportunity. Only opportunity moderators can publish or remove submissions. Nothing was changed.";

  async function setStatus(r: Row, status: Status) {
    setBusy(r.id); setMessage(null);
    const { error } = await createClient().from("opportunities").update({ status, verified: status === "published" }).eq("id", r.id).select("id").single();
    setBusy(null);
    if (error) return setMessage({ kind: "error", text: isDenied(error) ? denied : friendlyError(error) });
    setMessage({ kind: "success", text: status === "published" ? `"${r.title}" is now listed for students.` : `"${r.title}" was unpublished and is back in the review queue.` });
    void load(tab);
  }

  async function remove(r: Row) {
    setBusy(r.id); setMessage(null);
    const { error } = await createClient().from("opportunities").delete().eq("id", r.id).select("id").single();
    setBusy(null); setConfirm(null);
    if (error) return setMessage({ kind: "error", text: isDenied(error) ? denied : friendlyError(error) });
    setMessage({ kind: "success", text: `"${r.title}" was removed.` });
    void load(tab);
  }

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <a className="back" href="/opportunities">← Opportunities</a>
          <div className="eyebrow" style={{ marginTop: 14 }}>Opportunities · Moderation</div>
          <h1>Review submitted <em>opportunities.</em></h1>
          <p>Student submissions stay as drafts until a moderator checks the source and publishes them.</p>
        </div>
      </section>
      <section className="section">
        <div className="shell">
          {access.state !== "ready" || !allowed ? (
            <ModerationGate state={access.state} allowed={allowed} areaLabel="opportunities" path={PATH} fallback={{ href: "/opportunities/browse", label: "Browse opportunities" }} />
          ) : (
            <>
              <div className="tabs-list" role="tablist" aria-label="Opportunity status">
                {TABS.map((t) => <button key={t.key} role="tab" type="button" aria-selected={tab === t.key} onClick={() => { setMessage(null); setTab(t.key); }}>{t.label}</button>)}
              </div>
              <div aria-live="polite">{message && <div style={{ margin: "16px 0" }}><FormMessage kind={message.kind}>{message.text}</FormMessage></div>}</div>
              <div role="tabpanel" style={{ marginTop: 18 }}>
                {state === "loading" ? <p className="fine" role="status">Loading opportunities…</p>
                  : state === "error" ? <ErrorState title="Opportunities could not load" />
                  : rows.length === 0 ? <EmptyState title={tab === "draft" ? "Nothing waiting for review" : "No published opportunities"}>{tab === "draft" ? "New student submissions appear here." : null}</EmptyState>
                  : (
                    <ul className="list">
                      {rows.map((r) => (
                        <li className="card" key={r.id} style={{ marginTop: 12 }}>
                          <div className="chips" style={{ marginTop: 0 }}><span className="chip">{r.category}</span>{r.deadline && <span className="chip">Deadline {formatDate(r.deadline)}</span>}</div>
                          <h3 style={{ marginTop: 10 }}>{r.title}</h3>
                          <p className="fine">{r.organisation} · submitted {formatDate(r.created_at, true)}</p>
                          {r.description && <p>{r.description}</p>}
                          {r.eligibility && <p><strong>Eligibility:</strong> {r.eligibility}</p>}
                          {r.apply_url && <p><a className="text-link" href={r.apply_url} target="_blank" rel="noopener noreferrer">Check the source<span className="sr-only"> for {r.title} (opens in a new tab)</span></a></p>}
                          <div className="actions">
                            {r.status !== "published"
                              ? <button className="btn primary" type="button" disabled={busy === r.id} aria-busy={busy === r.id} onClick={() => void setStatus(r, "published")}>Publish</button>
                              : <button className="btn" type="button" disabled={busy === r.id} onClick={() => void setStatus(r, "draft")}>Unpublish</button>}
                            {confirm === r.id
                              ? <><button className="btn dark" type="button" disabled={busy === r.id} onClick={() => void remove(r)}>Confirm removal</button><button className="btn ghost" type="button" onClick={() => setConfirm(null)}>Keep</button></>
                              : <button className="btn ghost" type="button" onClick={() => setConfirm(r.id)}>Remove…</button>}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
              </div>
            </>
          )}
        </div>
      </section>
    </PageShell>
  );
}
