"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import PageShell from "@/app/components/PageShell";
import FeatureIcon, { NoticeIcon } from "@/app/components/FeatureIcon";
import { EmptyState, ErrorState, FormMessage, formatDate } from "@/app/components/States";
import { createClient } from "@/lib/supabase/client";
import { friendlyError, isSchemaMissing } from "@/lib/supabase/errors";
import { NOT_SET_UP_MESSAGE } from "@/lib/hooks/use-app-access";
import {
  IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES, MEDIA_COLUMNS, SAMSKARA_BUCKET, STATUS_LABEL, VIDEO_TYPES,
  checkMediaFile, formatBytes, signedUrls, type SamskaraMediaRow,
} from "@/lib/samskara-media";

const PATH = "/samskara/submit";

export default function SubmitMedia() {
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [rows, setRows] = useState<SamskaraMediaRow[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [listState, setListState] = useState<"loading" | "ready" | "error" | "not-set-up">("loading");
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const check = file ? checkMediaFile(file) : null;

  const load = useCallback(async (uid: string) => {
    const supabase = createClient();
    const { data, error } = await supabase.from("samskara_media").select(MEDIA_COLUMNS).eq("submitted_by", uid).order("created_at", { ascending: false });
    if (error) return setListState(isSchemaMissing(error) ? "not-set-up" : "error");
    const list = (data ?? []) as SamskaraMediaRow[];
    setRows(list);
    setListState("ready");
    setUrls(await signedUrls(supabase, list.filter((r) => r.status !== "removed").map((r) => r.storage_path)));
  }, []);

  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => {
      setUserId(data.user?.id ?? null);
      if (data.user) void load(data.user.id);
    });
  }, [load]);

  function choose(f: File | null) {
    setMessage(null);
    setFile(f);
    const r = f ? checkMediaFile(f) : null;
    setFileError(r && !r.ok ? r.message : "");
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage(null);
    if (!userId) return;
    if (!file || !check) return setFileError("Choose a photo or video to upload.");
    if (!check.ok) return setFileError(check.message);
    const f = new FormData(e.currentTarget);
    const val = (k: string) => String(f.get(k) ?? "").trim();
    if (check.mediaType === "image" && val("alt_text").length < 3) return setMessage({ kind: "error", text: "Describe the image for people who use screen readers (at least a few words)." });

    setBusy(true);
    const supabase = createClient();
    const path = `${userId}/${crypto.randomUUID()}.${check.ext}`;
    const up = await supabase.storage.from(SAMSKARA_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
    if (up.error) {
      setBusy(false);
      const tooBig = /size|exceed|413/i.test(up.error.message);
      return setMessage({ kind: "error", text: tooBig
        ? "The server refused the file because it is too large. Please upload a smaller file."
        : /bucket/i.test(up.error.message) ? NOT_SET_UP_MESSAGE
        : `The upload did not finish (${up.error.message}). Check your connection and try again. Nothing was submitted.` });
    }
    const { error } = await supabase.from("samskara_media").insert({
      media_type: check.mediaType, storage_path: path, mime_type: file.type, size_bytes: file.size,
      caption: val("caption"), alt_text: val("alt_text") || null, description: val("description") || null,
      event_name: val("event_name") || null, consent_confirmed: f.get("consent") === "on",
    });
    if (error) {
      await supabase.storage.from(SAMSKARA_BUCKET).remove([path]);
      setBusy(false);
      return setMessage({ kind: "error", text: friendlyError(error, "Your submission could not be saved. The uploaded file was removed; please try again.") });
    }
    setBusy(false);
    formRef.current?.reset();
    setFile(null);
    setMessage({ kind: "success", text: "Submitted. A Samskara moderator will review it, and you'll see the result below." });
    void load(userId);
  }

  async function withdraw(row: SamskaraMediaRow) {
    const supabase = createClient();
    const { error } = await supabase.from("samskara_media").delete().eq("id", row.id);
    if (error) return setMessage({ kind: "error", text: friendlyError(error) });
    await supabase.storage.from(SAMSKARA_BUCKET).remove([row.storage_path]);
    if (userId) void load(userId);
  }

  return (
    <PageShell>
      <section className="hero compact form-hero">
        <div className="shell">
          <a className="back" href="/samskara/gallery">← Gallery</a>
          <div className="eyebrow" style={{ marginTop: 14 }}>Samskara · Share media</div>
          <h1>Share your <em>moments.</em></h1>
          <p>Send photos and videos from cultural events. A Samskara moderator reviews each one before it appears in the gallery.</p>
        </div>
      </section>

      <section className="section">
        <div className="shell">
          {userId === undefined ? <p className="fine" role="status">Checking your sign-in…</p>
            : userId === null ? (
              <div className="notice"><NoticeIcon kind="info" /><div><strong>Sign in to share photos and videos</strong><p>Submissions are linked to your account so you can follow their review.</p><div className="actions"><a className="btn primary" href={`/sign-in?next=${PATH}`}>Sign in</a></div></div></div>
            ) : listState === "not-set-up" ? (
              <div className="notice"><NoticeIcon kind="info" /><div><strong>Media submissions are not switched on yet</strong><p>{NOT_SET_UP_MESSAGE}</p></div></div>
            ) : (
              <>
                <form ref={formRef} className="form-card" onSubmit={submit} aria-labelledby="submit-heading">
                  <div className="form-card-head">
                    <FeatureIcon name="gallery" className="form-card-icon" />
                    <div><small>Pending until approved</small><h2 id="submit-heading">Submit a photo or video</h2><p>Images up to {formatBytes(MAX_IMAGE_BYTES)} (JPG, PNG, WebP, GIF). Videos up to {formatBytes(MAX_VIDEO_BYTES)} (MP4, WebM, MOV).</p></div>
                  </div>
                  <div className="formgrid">
                    <label className="full"><span>Photo or video *</span>
                      <input className="field" type="file" name="file" required accept={[...IMAGE_TYPES, ...VIDEO_TYPES].join(",")} aria-invalid={!!fileError} aria-describedby={fileError ? "file-error" : undefined} onChange={(e) => choose(e.target.files?.[0] ?? null)} />
                      {file && check?.ok && <small>{check.mediaType === "image" ? "Image" : "Video"} · {formatBytes(file.size)}</small>}
                      {fileError && <small id="file-error" role="alert" style={{ color: "var(--danger)" }}>{fileError}</small>}
                    </label>
                    <label className="full"><span>Caption *</span><input className="field" name="caption" required minLength={3} maxLength={200} placeholder="e.g. Thiruvathira at Onam celebrations 2026" /></label>
                    <label className="full"><span>Image description for screen readers {check?.ok && check.mediaType === "image" ? "*" : "(images)"}</span>
                      <input className="field" name="alt_text" maxLength={300} required={check?.ok === true && check.mediaType === "image"} placeholder="What the photo shows, e.g. Eight students in kasavu sarees dancing in a circle on stage" />
                    </label>
                    <label><span>Event (optional)</span><input className="field" name="event_name" maxLength={160} placeholder="e.g. Onam 2026" /></label>
                    <label><span>More details (optional)</span><input className="field" name="description" maxLength={1000} placeholder="Who, where, credits" /></label>
                    <label className="full form-check"><input type="checkbox" name="consent" required /> <span>I took or have the right to share this, and the people clearly shown agreed to it being published.</span></label>
                  </div>
                  {message && <div style={{ marginTop: 14 }}><FormMessage kind={message.kind}>{message.text}</FormMessage></div>}
                  <div className="actions">
                    <button className="btn primary" type="submit" disabled={busy || !!fileError} aria-busy={busy}>{busy ? "Uploading…" : "Submit for review"}</button>
                  </div>
                </form>

                <div className="sectionhead" style={{ marginTop: 36 }}><div><h2>Your submissions</h2><p>Status updates as soon as a moderator reviews them.</p></div></div>
                {listState === "loading" ? <p className="fine" role="status">Loading your submissions…</p>
                  : listState === "error" ? <ErrorState title="Your submissions could not load" />
                  : rows.length === 0 ? <EmptyState title="Nothing submitted yet">Your photos and videos appear here with their review status.</EmptyState>
                  : (
                    <ul className="media-list">
                      {rows.map((r) => (
                        <li className="card media-row" key={r.id}>
                          <div className="media-thumb">
                            {urls[r.storage_path] ? (r.media_type === "image"
                              ? <img src={urls[r.storage_path]} alt={r.alt_text ?? r.caption} loading="lazy" />
                              : <video src={urls[r.storage_path]} preload="metadata" muted aria-label={r.caption} />)
                              : <FeatureIcon name="gallery" />}
                          </div>
                          <div>
                            <span className={`media-status media-status-${r.status}`}>{STATUS_LABEL[r.status]}</span>
                            <h3>{r.caption}</h3>
                            <p className="fine">{r.media_type === "image" ? "Photo" : "Video"} · submitted {formatDate(r.created_at, true)}{r.reviewed_at ? ` · reviewed ${formatDate(r.reviewed_at, true)}` : ""}</p>
                            {r.status === "rejected" && <p><strong>Reason:</strong> {r.rejection_reason || "No reason was given. You can submit a different photo or video."}</p>}
                            {r.status === "pending" && <button className="btn ghost" type="button" onClick={() => void withdraw(r)}>Withdraw</button>}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
              </>
            )}
        </div>
      </section>
    </PageShell>
  );
}
