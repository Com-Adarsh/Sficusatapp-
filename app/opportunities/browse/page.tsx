import PageShell from "../../components/PageShell";
import ModuleLogo from "../../components/ModuleLogo";
import BrowseList from "./BrowseList";
import { parseCategory } from "@/lib/opportunities";
import { listPublishedOpportunities } from "@/lib/opportunities-server";

export const dynamic = "force-dynamic";

export default async function Browse({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const { rows, error } = await listPublishedOpportunities();
  return <PageShell>
    <section className="hero compact"><div className="shell">
      <div className="module-brand-row"><ModuleLogo type="scholarx" size="md" /><div className="eyebrow">SCHOLARX · Opportunities</div></div>
      <h1>Browse <em>opportunities.</em></h1>
      <p>Every listing is reviewed by moderators. Confirm eligibility and deadlines on the official page before applying.</p>
    </div></section>
    <section className="section"><div className="shell">
      {error ? <div className="empty"><strong>Opportunities are unavailable right now</strong><p>Please try again shortly.</p></div>
        : <BrowseList rows={rows} initialCategory={parseCategory(params.category) ?? "all"} initialQuery={typeof params.q === "string" ? params.q : ""} />}
    </div></section>
  </PageShell>;
}
