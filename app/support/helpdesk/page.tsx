import { ArrowUpRight } from "lucide-react";
import FeatureIcon from "@/app/components/FeatureIcon";
import PageShell from "../../components/PageShell";
import TicketForm from "./TicketForm";

const groups = [
  ["Hostel Helpdesk", "University and PG hostels for boys and girls. Suggest a hostel for moderator verification.", "/support/helpdesk/hostels", "hostel"],
  ["Academic Helpdesk", "Departments, programmes and the CBT examination platform.", "/support/helpdesk/academic", "academic"],
  ["Nearby Student Spots", "Tea spots, cafés, parlours and other places students recommend around campus.", "/support/helpdesk/spots", "spots"],
] as const;

export default function Helpdesk() {
  return <PageShell>
    <section className="hero compact form-hero"><div className="shell">
      <div className="eyebrow">Student Support · Helpdesk</div>
      <h1>Find the right <em>help.</em></h1>
      <p>Open a private support ticket, or browse hostel, academic and campus-life help.</p>
      <div className="actions"><a className="btn primary" href="#ticket">Open a ticket</a><a className="btn" href="/support/grievance">Submit a grievance</a></div>
    </div></section>
    <section className="section"><div className="shell grid3">{groups.map(([t, d, h, i]) => <a className="card tone-teal" href={h} key={t}><FeatureIcon name={i} /><h3>{t}</h3><p>{d}</p><span className="card-go">Open <ArrowUpRight size={16} aria-hidden="true" /></span></a>)}</div></section>
    <section className="form-section" id="ticket"><div className="shell"><div className="form-card">
      <div className="form-card-head"><FeatureIcon name="helpdesk" className="form-card-icon" /><div><small>Private support ticket</small><h2>How can we help?</h2><p>Support staff see your ticket and update its status. It is never published.</p></div></div>
      <TicketForm
        category={{ field: "category" }}
        subjectField="subject"
        submitLabel="Open ticket"
        fields={[
          { name: "category", label: "Topic", type: "select", required: true, options: [["general", "General"], ["academic", "Academic"], ["hostel", "Hostel"], ["scholarship", "Scholarship"], ["accessibility", "Accessibility"], ["platform", "This website"], ["takedown", "Photo or content takedown"], ["listing_suggestion", "Suggest a listing"]] },
          { name: "subject", label: "Subject", required: true, maxLength: 160, placeholder: "A short summary" },
          { name: "details", label: "Details", type: "textarea", required: true, placeholder: "What do you need help with? Avoid passwords and unnecessary personal details." },
        ]}
      />
    </div></div></section>
  </PageShell>;
}
