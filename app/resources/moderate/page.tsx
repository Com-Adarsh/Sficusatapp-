"use client";

import { useCallback, useEffect, useState } from "react";
import PageShell from "@/app/components/PageShell";
import ModerationGate from "@/app/components/ModerationGate";
import { EmptyState, ErrorState, FormMessage, formatDate } from "@/app/components/States";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { useAppAccess } from "@/lib/hooks/use-app-access";
import { isDenied } from "@/lib/moderation";

type Status = "pending" | "published" | "rejected";
type Row = Record<string, unknown> & { id: string; title: string; status: string; created_at: string };

const TABS: { key: Status; label: string }[] = [
  { key: "pending", label: "Waiting for review" },
  { key: "published", label: "Published" },
  { key: "rejected", label: "Rejected" },
];
const PATH = "/resources/moderate";
const text = (r: Row, ...keys: string[]) => { for (const k of keys) { const v = r[k]; if (typeof v === "string" && v.trim()) return v; } return null; };

export default function ModerateResources() {
  const access = useAppAccess();
  const allowed = access.canModerate("resources");
  const [tab, setTab] = useState<Status>("pending");
  const [rows, setRows] = useState<Row[]>([]);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const load = useCallback(async (status: Status) => {
    setState("loading");
    const supabase = createClient();
    const { data, error } = await supabase.from("resources").select("*").eq("status", status).order("created_at", { ascending: status === "pending" }).limit(100);
    if (error) { setState("error"); return; }
    const list = (data ?? []) as Row[];
    setRows(list);
    const paths = list.map((r) => text(r, "file_path")).filter((p): p is string => !!p);
    if (paths.length) {
      const { data: signed } = await supabase.storage.from("resources").createSignedUrls(paths, 60 * 10);
      setLinks(Object.fromEntries((signed ?? []).flatMap((s) => (s.signedUrl && s.path ? [[s.path, s.signedUrl] as const] : []))));
    } else setLinks({});
    setState("ready");
  }, []);

  useEffect(() => { if (access.state === "ready" && allowed) void load(tab); }, [access.state, allowed, tab, load]);

  async function setStatus(r: Row, status: Status) {
    setBusy(r.id); setMessage(null);
    const { error } = await createClient().from("resources").update({ status }).eq("id", r.id).select("id").single();
    setBusy(null);
    if (error) {
      return setMessage({ kind: "error", text: isDenied(error)
        ? "You can't review this resource. Only study resource moderators can publish or reject uploads. Nothing was changed."
        : friendlyError(error) });
    }
    setMessage({ kind: "success", text: status === "published" ? `"${r.title}" is now in the resource library.` : status === "rejected" ? `"${r.title}" was rejected and stays hidden from students.` : `"${r.title}" is back in the review queue.` });
    void load(tab);
  }

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <a className="back" href="/resources">← Resources</a>
          <div className="eyebrow" style={{ marginTop: 14 }}>Resources · Moderation</div>
          <h1>Review uploaded <em>resources.</em></h1>
          <p>Uploads stay hidden until a moderator publishes them. Check the file is readable, correctly labelled and shareable.</p>
        </div>
      </section>
      <section className="section">
        <div className="shell">
          {access.state !== "ready" || !allowed ? (
            <ModerationGate state={access.state} allowed={allowed} areaLabel="study resources" path={PATH} fallback={{ href: "/resources/browse", label: "Browse resources" }} />
          ) : (
            <>
              <div className="tabs-list" role="tablist" aria-label="Resource status">
                {TABS.map((t) => <button key={t.key} role="tab" type="button" aria-selected={tab === t.key} onClick={() => { setMessage(null); setTab(t.key); }}>{t.label}</button>)}
              </div>
              <div aria-live="polite">{message && <div style={{ margin: "16px 0" }}><FormMessage kind={message.kind}>{message.text}</FormMessage></div>}</div>
              <div role="tabpanel" style={{ marginTop: 18 }}>
                {state === "loading" ? <p className="fine" role="status">Loading resources…</p>
                  : state === "error" ? <ErrorState title="Resources could not load" />
                  : rows.length === 0 ? <EmptyState title={tab === "pending" ? "Nothing waiting for review" : `No ${tab} resources`}>{tab === "pending" ? "New uploads appear here." : null}</EmptyState>
                  : (
                    <ul className="list">
                      {rows.map((r) => {
                        const file = text(r, "file_path");
                        const href = (file && links[file]) || text(r, "external_url", "file_url", "url");
                        const meta = [text(r, "resource_type", "category"), text(r, "department_name", "department"), text(r, "course_code"), text(r, "subject"), r.semester ? `Sem ${r.semester}` : null].filter(Boolean).join(" · ");
                        return (
                          <li className="card" key={r.id} style={{ marginTop: 12 }}>
                            <h3>{r.title}</h3>
                            <p className="fine">{meta || "No details given"} · uploaded {formatDate(r.created_at, true)}</p>
                            {text(r, "description") && <p>{text(r, "description")}</p>}
                            {href ? <p><a className="text-link" href={href} target="_blank" rel="noopener noreferrer">Open the file<span className="sr-only"> for {r.title} (opens in a new tab)</span></a></p> : <p className="fine">No file or link attached.</p>}
                            <div className="actions">
                              {r.status !== "published" && <button className="btn primary" type="button" disabled={busy === r.id} aria-busy={busy === r.id} onClick={() => void setStatus(r, "published")}>Publish</button>}
                              {r.status === "pending" && <button className="btn" type="button" disabled={busy === r.id} onClick={() => void setStatus(r, "rejected")}>Reject</button>}
                              {r.status === "published" && <button className="btn" type="button" disabled={busy === r.id} onClick={() => void setStatus(r, "rejected")}>Unpublish</button>}
                              {r.status === "rejected" && <button className="btn ghost" type="button" disabled={busy === r.id} onClick={() => void setStatus(r, "pending")}>Move back to review</button>}
                            </div>
                          </li>
                        );
                      })}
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
