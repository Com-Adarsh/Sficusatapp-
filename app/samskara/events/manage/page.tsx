"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import PageShell from "@/app/components/PageShell";
import FeatureIcon, { NoticeIcon } from "@/app/components/FeatureIcon";
import { EmptyState, ErrorState, FormMessage, formatDate } from "@/app/components/States";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { NOT_SET_UP_MESSAGE, useAppAccess } from "@/lib/hooks/use-app-access";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, SAMSKARA_BUCKET, checkEventImage, formatBytes, signedUrls } from "@/lib/samskara-media";

type EventStatus = "draft" | "published" | "cancelled" | "completed";
type ManagedEvent = {
  id: string; title: string; description: string | null; starts_at: string; ends_at: string | null; venue: string | null;
  category: string | null; status: EventStatus; registration_url: string | null; image_path: string | null; image_alt: string | null; updated_at: string | null;
};

const COLUMNS = "id,title,description,starts_at,ends_at,venue,category,status,registration_url,image_path,image_alt,updated_at";
const CAMP = ["blood_donation", "aashraya"];
const STATUS_TEXT: Record<EventStatus, string> = { draft: "Draft · hidden", published: "Published", cancelled: "Cancelled · hidden", completed: "Completed · hidden" };

/** ISO timestamp → value for <input type="datetime-local"> in the viewer's time zone. */
const toInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export default function ManageEvents() {
  const access = useAppAccess();
  const [events, setEvents] = useState<ManagedEvent[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [editing, setEditing] = useState<ManagedEvent | "new" | null>(null);
  const [image, setImage] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [imageError, setImageError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await supabase.from("events").select(COLUMNS).order("starts_at", { ascending: false }).limit(200);
    if (error) return setState("error");
    const list = ((data ?? []) as ManagedEvent[]).filter((e) => !CAMP.includes(e.category ?? ""));
    setEvents(list);
    setUrls(await signedUrls(supabase, list.map((e) => e.image_path ?? "").filter(Boolean)));
    setState("ready");
  }, []);

  useEffect(() => { if (access.isSamskaraModerator) void load(); }, [access.isSamskaraModerator, load]);

  function open(target: ManagedEvent | "new") {
    setMessage(null); setImage(null); setImageError(""); setRemoveImage(false); setEditing(target);
    setTimeout(() => document.getElementById("event-form")?.scrollIntoView({ block: "start" }), 0);
  }

  const denied = (error: { code?: string }) => error.code === "42501" || error.code === "PGRST116";
  const deniedText = "You can't change Samskara events. Only Samskara moderators can create, edit, publish or remove them. Nothing was saved.";

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editing || !access.userId) return;
    setMessage(null);
    const f = new FormData(e.currentTarget);
    const val = (k: string) => String(f.get(k) ?? "").trim();
    const startsAt = new Date(val("starts_at"));
    const endsAt = val("ends_at") ? new Date(val("ends_at")) : null;
    if (Number.isNaN(startsAt.getTime())) return setMessage({ kind: "error", text: "Choose the date and time the event starts." });
    if (endsAt && endsAt < startsAt) return setMessage({ kind: "error", text: "The end time must be after the start time." });
    if (image) { const c = checkEventImage(image); if (!c.ok) return setImageError(c.message); }
    if (image && val("image_alt").length < 3) return setMessage({ kind: "error", text: "Describe the event image for screen reader users." });

    setBusy(true);
    const supabase = createClient();
    const previous = editing === "new" ? null : editing.image_path;
    let imagePath: string | null = removeImage ? null : previous;
    let uploaded: string | null = null;
    if (image) {
      const c = checkEventImage(image);
      const path = `events/${access.userId}/${crypto.randomUUID()}.${c.ok ? c.ext : "jpg"}`;
      const up = await supabase.storage.from(SAMSKARA_BUCKET).upload(path, image, { contentType: image.type, upsert: false });
      if (up.error) {
        setBusy(false);
        return setMessage({ kind: "error", text: /bucket/i.test(up.error.message) ? NOT_SET_UP_MESSAGE : `The image did not upload (${up.error.message}). The event was not saved.` });
      }
      imagePath = uploaded = path;
    }

    const row = {
      title: val("title"), description: val("description") || null, starts_at: startsAt.toISOString(), ends_at: endsAt ? endsAt.toISOString() : null,
      venue: val("venue") || null, registration_url: val("registration_url") || null, status: val("status") as EventStatus,
      image_path: imagePath, image_alt: imagePath ? val("image_alt") || null : null, category: editing === "new" ? "cultural" : editing.category ?? "cultural",
    };
    const res = editing === "new"
      ? await supabase.from("events").insert(row).select("id").single()
      : await supabase.from("events").update(row).eq("id", editing.id).select("id").single();
    if (res.error) {
      if (uploaded) await supabase.storage.from(SAMSKARA_BUCKET).remove([uploaded]);
      setBusy(false);
      return setMessage({ kind: "error", text: denied(res.error) ? deniedText : friendlyError(res.error, "The event could not be saved.") });
    }
    if (previous && previous !== imagePath) await supabase.storage.from(SAMSKARA_BUCKET).remove([previous]);
    setBusy(false);
    setEditing(null);
    setMessage({ kind: "success", text: row.status === "published" ? `"${row.title}" is published on the Samskara events page.` : `"${row.title}" was saved as ${STATUS_TEXT[row.status].toLowerCase()}.` });
    void load();
  }

  async function remove(ev: ManagedEvent) {
    setBusy(true); setMessage(null);
    const supabase = createClient();
    const { error } = await supabase.from("events").delete().eq("id", ev.id).select("id").single();
    setBusy(false); setConfirmDelete(null);
    if (error) return setMessage({ kind: "error", text: denied(error) ? deniedText : friendlyError(error) });
    if (ev.image_path) await supabase.storage.from(SAMSKARA_BUCKET).remove([ev.image_path]);
    setMessage({ kind: "success", text: `"${ev.title}" was removed.` });
    void load();
  }

  const current = editing && editing !== "new" ? editing : null;

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <a className="back" href="/samskara/events">← Samskara events</a>
          <div className="eyebrow" style={{ marginTop: 14 }}>Samskara · Event management</div>
          <h1>Plan and publish <em>events.</em></h1>
          <p>Drafts stay hidden. Published events appear on the Samskara events page straight away.</p>
          {access.isSamskaraModerator && <div className="actions"><button className="btn primary" type="button" onClick={() => open("new")}>New event</button><a className="btn" href="/samskara/moderate">Review media</a></div>}
        </div>
      </section>
      <section className="section">
        <div className="shell">
          {access.state === "loading" ? <p className="fine" role="status">Checking your access…</p>
            : access.state === "signed-out" ? <div className="notice"><NoticeIcon kind="info" /><div><strong>Sign in to manage events</strong><p><a className="text-link" href="/sign-in?next=/samskara/events/manage">Sign in</a> with your Samskara moderator account.</p></div></div>
            : access.state === "not-set-up" ? <div className="notice"><NoticeIcon kind="info" /><div><strong>Not switched on yet</strong><p>{NOT_SET_UP_MESSAGE}</p></div></div>
            : !access.isSamskaraModerator ? <div className="notice"><NoticeIcon kind="privacy" /><div><strong>Only Samskara moderators can manage events</strong><p>Your account can view published events but can&apos;t create or change them. A superadmin can assign you to Samskara from the moderator management page.</p></div></div>
            : (
              <>
                {message && <div style={{ marginBottom: 16 }}><FormMessage kind={message.kind}>{message.text}</FormMessage></div>}

                {editing && (
                  <form id="event-form" ref={formRef} key={current?.id ?? "new"} className="form-card" style={{ marginBottom: 28 }} onSubmit={save} aria-labelledby="event-form-heading">
                    <div className="form-card-head">
                      <FeatureIcon name="events" className="form-card-icon" />
                      <div><small>Samskara moderator</small><h2 id="event-form-heading">{current ? "Edit event" : "New event"}</h2><p>Times use your device&apos;s time zone.</p></div>
                    </div>
                    <div className="formgrid">
                      <label className="full"><span>Title *</span><input className="field" name="title" required minLength={3} maxLength={160} defaultValue={current?.title ?? ""} /></label>
                      <label className="full"><span>Description</span><textarea className="field" name="description" rows={4} maxLength={4000} defaultValue={current?.description ?? ""} /></label>
                      <label><span>Starts *</span><input className="field" name="starts_at" type="datetime-local" required defaultValue={toInput(current?.starts_at ?? null)} /></label>
                      <label><span>Ends (optional)</span><input className="field" name="ends_at" type="datetime-local" defaultValue={toInput(current?.ends_at ?? null)} /></label>
                      <label><span>Location</span><input className="field" name="venue" maxLength={200} placeholder="e.g. Seminar Complex, CUSAT" defaultValue={current?.venue ?? ""} /></label>
                      <label><span>Publish status *</span>
                        <select className="field" name="status" defaultValue={current?.status ?? "draft"}>
                          <option value="draft">Draft (hidden)</option>
                          <option value="published">Published (visible to everyone)</option>
                          <option value="cancelled">Cancelled (hidden)</option>
                          <option value="completed">Completed (hidden)</option>
                        </select>
                      </label>
                      <label className="full"><span>Registration link (optional)</span><input className="field" name="registration_url" type="url" pattern="https?://.+" placeholder="https://" defaultValue={current?.registration_url ?? ""} /></label>
                      <label className="full"><span>Event image (optional, up to {formatBytes(MAX_IMAGE_BYTES)})</span>
                        {current?.image_path && urls[current.image_path] && !removeImage && !image && <img className="event-cover" src={urls[current.image_path]} alt={current.image_alt ?? ""} style={{ maxWidth: 320 }} />}
                        <input className="field" type="file" accept={IMAGE_TYPES.join(",")} aria-invalid={!!imageError} onChange={(e) => {
                          const file = e.target.files?.[0] ?? null;
                          setImage(file); setRemoveImage(false);
                          const c = file ? checkEventImage(file) : null;
                          setImageError(c && !c.ok ? c.message : "");
                        }} />
                        {imageError && <small role="alert" style={{ color: "var(--danger)" }}>{imageError}</small>}
                      </label>
                      {current?.image_path && !image && <label className="full form-check"><input type="checkbox" checked={removeImage} onChange={(e) => setRemoveImage(e.target.checked)} /> <span>Remove the current image</span></label>}
                      <label className="full"><span>Image description {image || (current?.image_path && !removeImage) ? "*" : ""}</span><input className="field" name="image_alt" maxLength={300} placeholder="What the image shows" defaultValue={current?.image_alt ?? ""} /></label>
                    </div>
                    <div className="actions">
                      <button className="btn primary" type="submit" disabled={busy || !!imageError} aria-busy={busy}>{busy ? "Saving…" : current ? "Save changes" : "Create event"}</button>
                      <button className="btn" type="button" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
                    </div>
                  </form>
                )}

                {state === "loading" ? <p className="fine" role="status">Loading events…</p>
                  : state === "error" ? <ErrorState title="Events could not load" />
                  : events.length === 0 ? <EmptyState title="No Samskara events yet" action={<button className="btn primary" type="button" onClick={() => open("new")}>Create the first event</button>}>Events you create appear here, including drafts.</EmptyState>
                  : (
                    <div className="table-wrap">
                      <table className="table">
                        <thead><tr><th scope="col">Event</th><th scope="col">When</th><th scope="col">Location</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                        <tbody>
                          {events.map((ev) => (
                            <tr key={ev.id}>
                              <th scope="row">{ev.title}</th>
                              <td>{formatDate(ev.starts_at, true)}</td>
                              <td>{ev.venue ?? "—"}</td>
                              <td><span className={`media-status media-status-${ev.status === "published" ? "approved" : ev.status === "draft" ? "pending" : "removed"}`}>{STATUS_TEXT[ev.status] ?? ev.status}</span></td>
                              <td>
                                <div className="actions" style={{ marginTop: 0, flexWrap: "nowrap" }}>
                                  <button className="btn" type="button" onClick={() => open(ev)} aria-label={`Edit ${ev.title}`}>Edit</button>
                                  {confirmDelete === ev.id
                                    ? <><button className="btn dark" type="button" disabled={busy} onClick={() => void remove(ev)}>Confirm remove</button><button className="btn ghost" type="button" onClick={() => setConfirmDelete(null)}>Keep</button></>
                                    : <button className="btn ghost" type="button" onClick={() => setConfirmDelete(ev.id)} aria-label={`Remove ${ev.title}`}>Remove</button>}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
              </>
            )}
        </div>
      </section>
    </PageShell>
  );
}
