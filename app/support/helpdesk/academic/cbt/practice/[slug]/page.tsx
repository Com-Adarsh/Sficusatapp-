import type { Metadata } from "next";
import PageShell from "@/app/components/PageShell";
import { CBT_BASE } from "@/lib/cbt";
import { getPaper } from "@/lib/cbt-server";
import { noIndexMetadata } from "@/lib/seo";
import PracticeRunner from "../../_components/PracticeRunner";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const data = await getPaper(slug);
  return noIndexMetadata(data ? `${data.paper.title} · Practice` : "Practice");
}

export default async function PracticePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await getPaper(slug);
  if (!data) {
    return (
      <PageShell>
        <section className="section">
          <div className="shell">
            <div className="empty" role="status">
              <strong>This paper is not available</strong>
              <p>It may have been removed, or the question bank is not set up on the server yet.</p>
              <p style={{ marginTop: 16 }}><a className="btn" href={CBT_BASE}>See all papers</a></p>
            </div>
          </div>
        </section>
      </PageShell>
    );
  }
  return <PracticeRunner paper={data.paper} questions={data.questions} />;
}
