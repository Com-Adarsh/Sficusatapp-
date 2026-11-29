import PageShell from "../components/PageShell";

export default function Forbidden() {
  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <div className="eyebrow">Error 403</div>
          <h1>You don&apos;t have <em>access here.</em></h1>
          <p>This area is limited to authorised coordinators and staff. If you think you should have access, contact your initiative coordinator or the SFI CUSAT unit to have the right role added to your account.</p>
          <div className="actions">
            <a className="btn primary" href="/dashboard">Go to your dashboard</a>
            <a className="btn" href="/">Back to home</a>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
