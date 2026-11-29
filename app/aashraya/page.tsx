import PageShell from "../components/PageShell";
import FeatureIcon, { type FeatureName } from "../components/FeatureIcon";
import { ArrowUpRight, Phone } from "lucide-react";

const actions: [title: string, description: string, href: string, icon: FeatureName][] = [
  ["Request blood", "Share blood group, units, hospital, district, urgency and when it is needed. Kept private.", "/aashraya/request", "blood"],
  ["Track my requests", "See which coordination stage each of your requests has reached.", "/aashraya/request/status", "track"],
  ["Become a donor", "Register your availability and how you prefer to be contacted. Your details stay private.", "/aashraya/donor", "donor"],
  ["Donation camps", "Find upcoming campus blood donation drives and how to register.", "/aashraya/camps", "camp"],
];

export default function Aashraya() {
  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <div className="module-brand-row">
            <img className="module-logo-img" src="/logos/aashraya.jpg" alt="Aashraya Blood Donation Cell logo" />
            <div className="eyebrow"><i className="dot" /> Aashraya · SFI CUSAT Blood Donation Cell</div>
          </div>
          <h1>Blood support, <em>when students need it.</em></h1>
          <p>A student volunteer network that connects eligible donors with students who need blood. Coordinators handle every match, and contact details stay private.</p>
          <div className="actions"><a className="btn primary" href="/aashraya/request">Request blood</a><a className="btn" href="/aashraya/donor">Become a donor</a></div>
        </div>
      </section>
      <section className="section">
        <div className="shell">
          <div className="notice">
            <span className="icon tone-red" aria-hidden="true"><Phone size={20} /></span>
            <div><strong>In an emergency, call 112 first</strong><p>Aashraya is a volunteer network, not a medical service or blood bank. Contact 112 or the hospital blood bank directly. Medical eligibility and transfusion decisions stay with qualified professionals.</p></div>
          </div>
        </div>
      </section>
      <section className="section">
        <div className="shell grid4">
          {actions.map(([t, d, h, i]) => (
            <a className="card tone-red" href={h} key={t}>
              <FeatureIcon name={i} />
              <h3>{t}</h3>
              <p>{d}</p>
              <span className="card-go">Open <ArrowUpRight size={16} aria-hidden="true" /></span>
            </a>
          ))}
        </div>
      </section>
      <section className="section">
        <div className="shell">
          <details className="disclosure">
            <summary>Coordinator workspace</summary>
            <div className="disclosure-body">
              <p>Authorised coordinators verify requests, confirm donor consent and track fulfilment in a separate workspace.</p>
              <a className="btn" href="/coordinator">Coordinator sign-in</a>
            </div>
          </details>
        </div>
      </section>
    </PageShell>
  );
}
