import PageShell from "../components/PageShell";
import FeatureIcon, { NoticeIcon, type FeatureName } from "../components/FeatureIcon";
import { ArrowUpRight } from "lucide-react";

const items: [title: string, description: string, href: string, icon: FeatureName][] = [
  ["Helpdesk", "Ask for help with anything on campus. You get a private ticket whose status support staff update.", "/support/helpdesk", "helpdesk"],
  ["Grievances", "Raise a formal complaint and follow its private status timeline.", "/support/grievance", "grievance"],
  ["Student issues", "See moderated, anonymised issues and what students are raising most.", "/support/issues", "issues"],
  ["Interventions", "Follow published issues through the action taken and the outcome.", "/support/interventions", "interventions"],
];

const faqs: [question: string, answer: string][] = [
  ["Helpdesk or grievance: which one do I need?", "Use the helpdesk for questions and practical help, such as hostel, fees or academic doubts. Use a grievance when something has gone wrong and you want a formal record and a response."],
  ["Who can see what I submit?", "Tickets and grievances are private. Only authorised support staff can read them. Student issues are published only after moderation, and without your name."],
  ["What if it is urgent?", "For anything urgent or serious, also contact the relevant university office or authority directly. This platform is run by SFI CUSAT and does not replace official channels."],
];

export default function Support() {
  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <div className="eyebrow"><i className="dot" /> Student support</div>
          <h1>Support when you <em>need it.</em></h1>
          <p>Ask a question, raise a grievance, or see what other students are raising. Your private requests stay private.</p>
          <div className="actions"><a className="btn primary" href="/support/helpdesk#ticket">Open a helpdesk ticket</a><a className="btn" href="/support/grievance">Raise a grievance</a></div>
        </div>
      </section>
      <section className="section">
        <div className="shell grid2">
          {items.map(([t, d, h, i]) => (
            <a className="card tone-teal" href={h} key={t}>
              <FeatureIcon name={i} />
              <h3>{t}</h3>
              <p>{d}</p>
              <span className="card-go">Open {t.toLowerCase()} <ArrowUpRight size={16} aria-hidden="true" /></span>
            </a>
          ))}
        </div>
      </section>
      <section className="section" aria-labelledby="faq-heading">
        <div className="shell">
          <h2 id="faq-heading" style={{ marginBottom: 16 }}>Not sure where to start?</h2>
          {faqs.map(([q, a], i) => (
            <details className="disclosure" key={q} open={i === 0}>
              <summary>{q}</summary>
              <div className="disclosure-body"><p>{a}</p></div>
            </details>
          ))}
        </div>
      </section>
      <section className="section">
        <div className="shell">
          <div className="notice"><NoticeIcon kind="privacy" /><div><strong>Privacy and escalation</strong><p>Private support data is visible only to authorised staff. For urgent or serious matters, contact the appropriate official university or statutory authority as well.</p></div></div>
        </div>
      </section>
    </PageShell>
  );
}
