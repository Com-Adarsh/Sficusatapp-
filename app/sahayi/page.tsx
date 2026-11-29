import PageShell from "../components/PageShell";
import FeatureIcon, { NoticeIcon, type FeatureName } from "../components/FeatureIcon";
import { ArrowUpRight } from "lucide-react";

const items: [title: string, description: string, href: string, icon: FeatureName][] = [
  ["Request a scribe", "Share your exam details and only the accessibility information needed to arrange support.", "/sahayi/request", "scribe"],
  ["Become a scribe", "Register your subjects, languages and availability for coordinator review.", "/sahayi/volunteer", "volunteer"],
  ["My assignments", "See the exams you have been matched to and accept or decline them.", "/sahayi/assignments", "track"],
];

const steps = ["You submit your exam details", "A Sahayi coordinator reviews the request", "A volunteer scribe is matched"];

export default function Sahayi() {
  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <div className="eyebrow"><i className="dot" /> Sahayi · SFI CUSAT Scribe Cell</div>
          <h1>Exam support, <em>without the runaround.</em></h1>
          <p>Request a scribe for an exam, volunteer as one, or check an assignment. Accessibility information stays private, and coordinators handle the matching.</p>
          <div className="actions"><a className="btn primary" href="/sahayi/request">Request a scribe</a><a className="btn" href="/sahayi/volunteer">Become a scribe</a></div>
        </div>
      </section>
      <section className="section">
        <div className="shell grid3">
          {items.map(([t, d, h, i]) => (
            <a className="card tone-sky" href={h} key={t}>
              <FeatureIcon name={i} />
              <h3>{t}</h3>
              <p>{d}</p>
              <span className="card-go">Open <ArrowUpRight size={16} aria-hidden="true" /></span>
            </a>
          ))}
        </div>
      </section>
      <section className="section" aria-labelledby="flow-heading">
        <div className="shell">
          <div className="card">
            <h2 id="flow-heading">How a request moves</h2>
            <ol className="step-list">{steps.map((s, i) => <li key={s}><span aria-hidden="true">{i + 1}</span>{s}</li>)}</ol>
          </div>
        </div>
      </section>
      <section className="section">
        <div className="shell">
          <div className="notice"><NoticeIcon kind="privacy" /><div><strong>Privacy first</strong><p>Accessibility information is never public. Coordinators see only what they need to arrange support, and assigned volunteers see the minimum needed.</p></div></div>
        </div>
      </section>
    </PageShell>
  );
}
