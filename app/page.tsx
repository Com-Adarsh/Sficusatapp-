import PageShell from "./components/PageShell";
import IntentTabs from "./components/IntentTabs";
import FeatureIcon, { type FeatureName } from "./components/FeatureIcon";
import { ArrowRight, ArrowUpRight, Info, Search, Sparkles, UserRound } from "lucide-react";

const services: Array<{ title: string; description: string; href: string; icon: FeatureName; tone: string }> = [
  { title: "Learn", description: "Notes, question papers, syllabus and verified academic updates.", href: "/resources", icon: "learn", tone: "indigo" },
  { title: "Study AI", description: "Ask a question and get a step-by-step explanation.", href: "/ai", icon: "ai", tone: "violet" },
  { title: "Support", description: "Helpdesk, grievances, hostels and student issues.", href: "/support", icon: "support", tone: "teal" },
  { title: "Opportunities", description: "Scholarships, internships, jobs and fellowships.", href: "/opportunities", icon: "opportunities", tone: "amber" },
];

const initiatives: Array<{ name: string; title: string; description: string; href: string; icon: FeatureName; tone: string }> = [
  { name: "Aashraya", title: "Blood donation", description: "Request blood, register as a donor or find a campus camp.", href: "/aashraya", icon: "blood", tone: "red" },
  { name: "Sahayi", title: "Exam accessibility", description: "Request a scribe or join the volunteer network.", href: "/sahayi", icon: "scribe", tone: "sky" },
  { name: "Samskara", title: "Culture and creativity", description: "Events, competitions, the magazine and volunteers.", href: "/samskara", icon: "culture", tone: "magenta" },
];

export default function Home() {
  return (
    <PageShell>
      <section className="pro-home-hero">
        <div className="shell">
          <div className="pro-welcome-row">
            <div>
              <span className="pro-kicker"><span className="pro-status-dot" aria-hidden="true" /> Run by students, for students</span>
              <h1>Everything you need at <em>CUSAT.</em></h1>
              <p>Find notes, get help, apply for opportunities and join campus initiatives, all from one place.</p>
            </div>
            <a className="pro-avatar-link" href="/dashboard" aria-label="Open your dashboard"><span className="pro-avatar"><UserRound size={20} aria-hidden="true" /></span></a>
          </div>

          <form className="pro-search" action="/search" role="search">
            <Search size={20} aria-hidden="true" />
            <label htmlFor="home-search" className="sr-only">Search notes, services and opportunities</label>
            <input id="home-search" name="q" placeholder="Search notes, hostels, scholarships…" autoComplete="off" />
            <button type="submit" aria-label="Search"><ArrowRight size={18} aria-hidden="true" /></button>
          </form>
        </div>
      </section>

      <div className="shell pro-main">
        <section className="pro-section" aria-labelledby="intent-heading" style={{ paddingTop: 0 }}>
          <div className="pro-section-head">
            <h2 id="intent-heading">What do you need today?</h2>
          </div>
          <IntentTabs />
        </section>

        <section className="pro-section" aria-labelledby="services-heading">
          <div className="pro-section-head">
            <h2 id="services-heading">Core services</h2>
            <a href="/search">See everything <ArrowRight size={15} aria-hidden="true" /></a>
          </div>
          <div className="pro-service-grid">
            {services.map((service) => (
              <a className={`pro-service-card tone-${service.tone}`} href={service.href} key={service.title}>
                <FeatureIcon name={service.icon} className="pro-service-icon" />
                <h3>{service.title}</h3>
                <p>{service.description}</p>
                <span className="pro-card-arrow" aria-hidden="true"><ArrowUpRight size={18} /></span>
              </a>
            ))}
          </div>
        </section>

        <section className="pro-feature-card" aria-labelledby="profile-heading">
          <div className="pro-feature-copy">
            <span className="pro-overline">Two minutes, once</span>
            <h2 id="profile-heading">Tell us your programme and semester.</h2>
            <p>Resources and Study AI then start from your department, programme and semester, so you spend less time filtering.</p>
            <div className="pro-feature-actions">
              <a className="pro-button pro-button-primary" href="/profile">Set up my profile <ArrowRight size={16} aria-hidden="true" /></a>
              <a className="pro-button pro-button-light" href="/resources">Browse resources</a>
            </div>
          </div>
          <div className="pro-feature-art" aria-hidden="true"><Sparkles size={48} /><span>Your semester,<br />your shortcuts</span></div>
        </section>

        <section className="pro-section" aria-labelledby="initiatives-heading">
          <div className="pro-section-head">
            <h2 id="initiatives-heading">Student initiatives</h2>
          </div>
          <div className="pro-initiative-grid">
            {initiatives.map((item) => (
              <a className={`pro-initiative-card tone-${item.tone}`} href={item.href} key={item.name}>
                <div className="pro-initiative-top"><FeatureIcon name={item.icon} className="pro-service-icon" /><ArrowUpRight size={18} aria-hidden="true" /></div>
                <span className="pro-initiative-label">{item.name}</span>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </a>
            ))}
          </div>
        </section>

        <section className="pro-trust">
          <span className="pro-trust-icon" aria-hidden="true"><Info size={20} /></span>
          <div><strong>Student-run, not an official CUSAT website.</strong><p>SFI CUSAT maintains this platform for student services and initiatives. Official university decisions and notices remain with CUSAT.</p></div>
        </section>
      </div>
    </PageShell>
  );
}
