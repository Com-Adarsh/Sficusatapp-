import type { Metadata } from "next";
import { noIndexMetadata } from "@/lib/seo";
import PageShell from "./components/PageShell";

export const metadata: Metadata = noIndexMetadata("Page Not Found");

export default function NotFound() {
  return (
    <PageShell>
      <section className="section">
        <div className="shell">
          <div className="eyebrow"><i className="dot" /> 404</div>
          <h1>Page <em>not found.</em></h1>
          <p>The page you were looking for does not exist or has moved.</p>
          <div className="actions">
            <a className="btn primary" href="/">Go to home</a>
            <a className="btn" href="/support">Get support</a>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
