import PageShell from "../../components/PageShell";
import BrowseList from "./BrowseList";
import { listPublishedResources } from "@/lib/resources-server";
import { parseResourceType } from "@/lib/resources";

export const dynamic = "force-dynamic";

export default async function Browse({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const { rows, error } = await listPublishedResources();
  return <PageShell>
    <section className="hero compact"><div className="shell">
      <div className="eyebrow">Abhimanyu Learning Space</div>
      <h1>Browse <em>course resources.</em></h1>
      <p>Organised department → programme → year → semester → course, so students can find the right material quickly.</p>
      <div className="actions"><a className="btn primary" href="/resources/upload">Upload a resource</a></div>
    </div></section>

    <section className="section"><div className="shell">
      {error
        ? <div className="empty"><strong>Resources are unavailable right now</strong><p>Please try again shortly.</p></div>
        : <BrowseList rows={rows} initialType={parseResourceType(params.type) ?? "all"} initialQuery={typeof params.q === "string" ? params.q : ""} />}

      <div className="notice" style={{ marginTop: 18 }}>
        <div className="icon" style={{ margin: 0 }}>i</div>
        <div>
          <strong>Programme catalogue synced for CAT 2026</strong>
          <p>The filters use the official CUSAT 2026 department and programme catalogue. Resource records themselves remain subject to moderation.</p>
        </div>
      </div>
    </div></section>
  </PageShell>;
}
