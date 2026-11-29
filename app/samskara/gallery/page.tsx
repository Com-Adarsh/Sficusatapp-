import { NoticeIcon } from "@/app/components/FeatureIcon";
import PageShell from "../../components/PageShell";
import { EmptyState, ErrorState } from "../../components/States";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Album = { id: string; title: string; description: string | null };
type Item = { id: string; album_id: string; media_url: string; caption: string | null };

export default async function Gallery() {
  const supabase = await createClient();
  const [albums, items] = await Promise.all([
    supabase.from("gallery_albums").select("id,title,description").eq("status", "published").order("created_at", { ascending: false }).limit(40),
    supabase.from("gallery_items").select("id,album_id,media_url,caption").eq("status", "approved").order("created_at", { ascending: false }).limit(400),
  ]);
  const error = albums.error ?? items.error;
  const albumRows = (albums.data ?? []) as Album[];
  const itemRows = (items.data ?? []) as Item[];

  return (
    <PageShell>
      <section className="hero compact"><div className="shell">
        <div className="eyebrow">Samskara · Gallery</div>
        <h1>See the <em>campus.</em></h1>
        <p>Moderated albums. Only photos with confirmed consent and moderator approval are shown.</p>
      </div></section>
      <section className="section"><div className="shell">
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
