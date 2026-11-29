import { NoticeIcon } from "@/app/components/FeatureIcon";
import PageShell from "../../components/PageShell";
import { EmptyState, ErrorState, formatDate } from "../../components/States";
import { createClient } from "@/lib/supabase/server";
import { MEDIA_COLUMNS, signedUrls, type SamskaraMediaRow } from "@/lib/samskara-media";
import { isSchemaMissing } from "@/lib/supabase/errors";

export const dynamic = "force-dynamic";

type Album = { id: string; title: string; description: string | null };
type Item = { id: string; album_id: string; media_url: string; caption: string | null };

export default async function Gallery() {
  const supabase = await createClient();
  const [albums, items, community] = await Promise.all([
    supabase.from("gallery_albums").select("id,title,description").eq("status", "published").order("created_at", { ascending: false }).limit(40),
    supabase.from("gallery_items").select("id,album_id,media_url,caption").eq("status", "approved").order("created_at", { ascending: false }).limit(400),
    supabase.from("samskara_media").select(MEDIA_COLUMNS).eq("status", "approved").order("reviewed_at", { ascending: false, nullsFirst: false }).limit(120),
  ]);
  const media = (community.data ?? []) as SamskaraMediaRow[];
  const mediaUrls = await signedUrls(supabase, media.map((m) => m.storage_path));
  const shown = media.filter((m) => mediaUrls[m.storage_path]);
  const mediaError = community.error && !isSchemaMissing(community.error);
  const error = albums.error ?? items.error;
  const albumRows = (albums.data ?? []) as Album[];
  const itemRows = (items.data ?? []) as Item[];

  return (
    <PageShell>
      <section className="hero compact"><div className="shell">
        <div className="eyebrow">Samskara · Gallery</div>
        <h1>See the <em>campus.</em></h1>
        <p>Moderated albums and student uploads. Only photos and videos with confirmed consent and moderator approval are shown.</p>
        <div className="actions"><a className="btn primary" href="/samskara/submit">Share a photo or video</a></div>
      </div></section>
      <section className="section"><div className="shell">
        <section style={{ marginBottom: 40 }} aria-labelledby="community-heading">
          <div className="sectionhead"><div><h2 id="community-heading">From students</h2><p>Approved by Samskara moderators.</p></div>{shown.length > 0 && <span className="chip">{shown.length} item{shown.length === 1 ? "" : "s"}</span>}</div>
          {mediaError ? <ErrorState title="Student uploads could not load" />
            : shown.length === 0 ? <EmptyState title="No student uploads yet" action={<a className="btn" href="/samskara/submit">Be the first to share</a>}>Approved photos and videos from campus events appear here.</EmptyState>
            : <div className="gallery-grid media-gallery">{shown.map((m) => (
                <figure key={m.id}>
                  {m.media_type === "image"
                    ? <img src={mediaUrls[m.storage_path]} alt={m.alt_text ?? m.caption} loading="lazy" />
                    : <video src={mediaUrls[m.storage_path]} controls preload="metadata" playsInline aria-label={m.caption} aria-describedby={m.description ? `desc-${m.id}` : undefined} />}
                  <figcaption>
                    <strong>{m.caption}</strong>
                    <small>{m.event_name ? `${m.event_name} · ` : ""}<time dateTime={m.created_at}>{formatDate(m.created_at)}</time></small>
                    {m.description && <span id={`desc-${m.id}`}>{m.description}</span>}
                  </figcaption>
                </figure>))}
              </div>}
        </section>
        <h2 style={{ marginBottom: 16 }}>Event albums</h2>
        {error ? <ErrorState title="The gallery could not load" />
          : albumRows.length === 0 ? <EmptyState title="No albums published yet">Event albums appear here after moderation.</EmptyState>
          : albumRows.map((album) => {
              const photos = itemRows.filter((i) => i.album_id === album.id);
              return (
                <section key={album.id} style={{ marginBottom: 32 }} aria-labelledby={`album-${album.id}`}>
                  <div className="sectionhead"><div><h2 id={`album-${album.id}`}>{album.title}</h2>{album.description && <p>{album.description}</p>}</div><span className="chip">{photos.length} photo{photos.length === 1 ? "" : "s"}</span></div>
                  {photos.length === 0 ? <p className="fine">Photos for this album are still being reviewed.</p>
                    : <div className="gallery-grid">{photos.map((p) => <figure key={p.id}><img src={p.media_url} alt={p.caption ?? `Photo from ${album.title}`} loading="lazy" />{p.caption && <figcaption>{p.caption}</figcaption>}</figure>)}</div>}
                </section>
              );
            })}
        <div className="notice"><NoticeIcon kind="takedown" /><div><strong>Takedown requests</strong><p>If a photo of you appears here and you want it removed, <a className="text-link" href="/support/helpdesk#ticket">open a helpdesk ticket</a> with the album name.</p></div></div>
      </div></section>
    </PageShell>
  );
}
