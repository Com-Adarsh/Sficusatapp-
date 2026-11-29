"use client";

import { useCallback, useEffect, useState } from "react";
import PageShell from "@/app/components/PageShell";
import FeatureIcon, { NoticeIcon } from "@/app/components/FeatureIcon";
import { EmptyState, ErrorState, FormMessage, formatDate } from "@/app/components/States";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { NOT_SET_UP_MESSAGE, useAppAccess } from "@/lib/hooks/use-app-access";
import { MEDIA_COLUMNS, STATUS_LABEL, formatBytes, signedUrls, type SamskaraMediaRow } from "@/lib/samskara-media";

const TABS: { key: SamskaraMediaRow["status"]; label: string }[] = [
  { key: "pending", label: "Waiting for review" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
  { key: "removed", label: "Removed" },
];

export default function ModerateMedia() {
  const access = useAppAccess();
  const [tab, setTab] = useState<SamskaraMediaRow["status"]>("pending");
  const [rows, setRows] = useState<SamskaraMediaRow[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const load = useCallback(async (status: SamskaraMediaRow["status"]) => {
    setState("loading");
    const supabase = createClient();
    const { data, error } = await supabase.from("samskara_media").select(MEDIA_COLUMNS).eq("status", status).order("created_at", { ascending: status === "pending" }).limit(100);
    if (error) { setState("error"); return; }
    const list = (data ?? []) as SamskaraMediaRow[];
    setRows(list);
    setUrls(await signedUrls(supabase, list.map((r) => r.storage_path)));
    setState("ready");
  }, []);

  useEffect(() => { if (access.isSamskaraModerator) void load(tab); }, [access.isSamskaraModerator, tab, load]);

  async function setStatus(row: SamskaraMediaRow, status: SamskaraMediaRow["status"]) {
    setBusy(row.id); setMessage(null);
    const reason = status === "rejected" ? (reasons[row.id] ?? "").trim() || null : null;
    const { error } = await createClient().from("samskara_media").update({ status, rejection_reason: reason }).eq("id", row.id).select("id").single();
    setBusy(null);
    if (error) {
      return setMessage({ kind: "error", text: error.code === "PGRST116" || error.code === "42501"
        ? "You can't review this submission. Only Samskara moderators can approve or reject media."
        : friendlyError(error) });
    }
    setRejecting(null);
    setMessage({ kind: "success", text: status === "approved" ? `"${row.caption}" is now in the gallery.` : status === "rejected" ? `"${row.caption}" was rejected. The submitter can see ${reason ? "your reason" : "that it was not approved"}.` : status === "removed" ? `"${row.caption}" was removed from the gallery.` : `"${row.caption}" is back in the review queue.` });
    void load(tab);
  }

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <a className="back" href="/samskara">← Samskara</a>
          <div className="eyebrow" style={{ marginTop: 14 }}>Samskara · Moderation</div>
          <h1>Review student <em>media.</em></h1>
          <p>Nothing appears in the gallery until a moderator approves it. Rejections can include a reason the submitter will see.</p>
          {access.isSamskaraModerator && <div className="actions"><a className="btn" href="/samskara/events/manage">Manage Samskara events</a></div>}
        </div>
      </section>
      <section className="section">
        <div className="shell">
          {access.state === "loading" ? <p className="fine" role="status">Checking your access…</p>
            : access.state === "signed-out" ? <div className="notice"><NoticeIcon kind="info" /><div><strong>Sign in to moderate</strong><p><a className="text-link" href="/sign-in?next=/samskara/moderate">Sign in</a> with your Samskara moderator account.</p></div></div>
            : access.state === "not-set-up" ? <div className="notice"><NoticeIcon kind="info" /><div><strong>Not switched on yet</strong><p>{NOT_SET_UP_MESSAGE}</p></div></div>
            : !access.isSamskaraModerator ? <div className="notice"><NoticeIcon kind="privacy" /><div><strong>Only Samskara moderators can review media</strong><p>Your account is not a Samskara moderator. A superadmin can assign you to Samskara. Moderating another area does not include this one. You can still <a className="text-link" href="/samskara/submit">share your own photos and videos</a>.</p></div></div>
            : (
              <>
                <div className="tabs-list" role="tablist" aria-label="Submission status">
                  {TABS.map((t) => <button key={t.key} role="tab" type="button" aria-selected={tab === t.key} onClick={() => { setMessage(null); setTab(t.key); }}>{t.label}</button>)}
                </div>
                {message && <div style={{ margin: "16px 0" }}><FormMessage kind={message.kind}>{message.text}</FormMessage></div>}
                <div role="tabpanel" style={{ marginTop: 18 }}>
                  {state === "loading" ? <p className="fine" role="status">Loading submissions…</p>
                    : state === "error" ? <ErrorState title="Submissions could not load" />
                    : rows.length === 0 ? <EmptyState title={tab === "pending" ? "Nothing waiting for review" : `No ${TABS.find((t) => t.key === tab)?.label.toLowerCase()} submissions`}>{tab === "pending" ? "New student submissions appear here." : null}</EmptyState>
                    : (
                      <ul className="media-list">
                        {rows.map((r) => (
                          <li className="card media-row media-row-large" key={r.id}>
                            <div className="media-thumb">
                              {urls[r.storage_path] ? (r.media_type === "image"
                                ? <img src={urls[r.storage_path]} alt={r.alt_text ?? r.caption} />
                                : <video src={urls[r.storage_path]} controls preload="metadata" aria-label={r.caption} />)
                                : <FeatureIcon name="gallery" />}
                            </div>
                            <div>
                              <span className={`media-status media-status-${r.status}`}>{STATUS_LABEL[r.status]}</span>
                              <h3>{r.caption}</h3>
                              <p className="fine">{r.media_type === "image" ? "Photo" : "Video"} · {formatBytes(r.size_bytes)} · submitted {formatDate(r.created_at, true)}{r.event_name ? ` · ${r.event_name}` : ""}</p>
                              {r.alt_text && <p><strong>Description:</strong> {r.alt_text}</p>}
                              {r.description && <p>{r.description}</p>}
                              {r.status === "rejected" && r.rejection_reason && <p><strong>Reason given:</strong> {r.rejection_reason}</p>}
                              {rejecting === r.id && (
                                <label className="stack-form" style={{ marginTop: 10 }}>
                                  <span>Reason for the submitter (optional)</span>
                                  <textarea className="field" rows={2} maxLength={500} value={reasons[r.id] ?? ""} onChange={(e) => setReasons((x) => ({ ...x, [r.id]: e.target.value }))} placeholder="e.g. The photo is blurry, or people in it have not agreed to publication" />
                                </label>
                              )}
                              <div className="actions">
                                {r.status !== "approved" && <button className="btn primary" type="button" disabled={busy === r.id} aria-busy={busy === r.id} onClick={() => void setStatus(r, "approved")}>Approve</button>}
                                {r.status === "pending" && (rejecting === r.id
                                  ? <><button className="btn dark" type="button" disabled={busy === r.id} onClick={() => void setStatus(r, "rejected")}>Confirm rejection</button><button className="btn ghost" type="button" onClick={() => setRejecting(null)}>Cancel</button></>
                                  : <button className="btn" type="button" onClick={() => setRejecting(r.id)}>Reject…</button>)}
                                {r.status === "approved" && <button className="btn" type="button" disabled={busy === r.id} onClick={() => void setStatus(r, "removed")}>Remove from gallery</button>}
                                {(r.status === "rejected" || r.status === "removed") && <button className="btn ghost" type="button" disabled={busy === r.id} onClick={() => void setStatus(r, "pending")}>Move back to review</button>}
                              </div>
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
