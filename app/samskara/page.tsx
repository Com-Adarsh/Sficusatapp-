import PageShell from "../components/PageShell";
import ModuleLogo from "../components/ModuleLogo";
import FeatureIcon, { NoticeIcon, type FeatureName } from "../components/FeatureIcon";
import { ArrowUpRight } from "lucide-react";

const items: [title: string, description: string, href: string, icon: FeatureName][] = [
  ["Cultural events", "See what is on around campus and the details you need to join in.", "/samskara/events", "events"],
  ["Competitions", "Register, follow the rounds and see results.", "/samskara/competitions", "competitions"],
  ["Magazine", "Read published issues of the Samskara magazine.", "/samskara/magazine", "magazine"],
  ["Gallery", "Browse moderated photos and videos from campus events.", "/samskara/gallery", "gallery"],
  ["Share photos & videos", "Send your event photos and videos for moderator review.", "/samskara/submit", "upload"],
  ["Volunteers", "Join a cultural team or sign up for event shifts.", "/samskara/volunteers", "team"],
];

const steps = ["Find an event or competition", "Register for it here", "Take part", "See the results here"];

export default function Samskara() {
  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <div className="module-brand-row"><ModuleLogo type="samskara" size="lg" /><div className="eyebrow"><i className="dot" /> Samskara · SFI CUSAT Cultural Wing</div></div>
          <h1>Culture, creativity and <em>community.</em></h1>
          <p>Events, competitions, the magazine, photo galleries and volunteer teams, all in one place.</p>
          <div className="actions"><a className="btn primary" href="/samskara/competitions">See competitions</a><a className="btn" href="/samskara/volunteers">Volunteer</a></div>
        </div>
      </section>
      <section className="section">
        <div className="shell grid3">
          {items.map(([t, d, h, i]) => (
            <a className="card tone-magenta" href={h} key={t}>
              <FeatureIcon name={i} />
              <h3>{t}</h3>
              <p>{d}</p>
              <span className="card-go">Explore <ArrowUpRight size={16} aria-hidden="true" /></span>
            </a>
          ))}
        </div>
      </section>
      <section className="section">
        <div className="shell grid2">
          <div className="card">
            <h2>How taking part works</h2>
            <ol className="step-list">{steps.map((s, i) => <li key={s}><span aria-hidden="true">{i + 1}</span>{s}</li>)}</ol>
          </div>
          <div className="notice"><NoticeIcon kind="info" /><div><strong>Moderated media</strong><p>Gallery uploads and magazine submissions are reviewed by Samskara moderators before they are published, with consent and takedown controls.</p><p>Samskara moderator? <a className="text-link" href="/samskara/moderate">Review submissions</a> or <a className="text-link" href="/samskara/events/manage">manage events</a>.</p></div></div>
        </div>
      </section>
    </PageShell>
  );
}
