import FeatureIcon from "@/app/components/FeatureIcon";
import PageShell from "../../../components/PageShell";
import TicketForm from "../TicketForm";

export default function Spots() {
  return <PageShell>
    <section className="hero compact form-hero"><div className="shell">
      <div className="eyebrow">Nearby Student Spots</div><h1>Go out, hang out, <em>connect.</em></h1>
      <p>Tea spots, cafés, parlours and food places that students recommend around campus.</p>
      <div className="actions"><a className="btn primary" href="#add">Suggest a spot</a><a className="btn" href="/support/helpdesk">Back to helpdesk</a></div>
    </div></section>
    <section className="section"><div className="shell">
      <div className="empty" role="status"><strong>No verified spots yet</strong><p>Student suggestions are checked by a moderator before they are listed here.</p></div>
    </div></section>
    <section className="form-section" id="add"><div className="shell"><div className="form-card">
      <div className="form-card-head"><FeatureIcon name="spots" className="form-card-icon" /><div><small>Community contribution</small><h2>Suggest a student-friendly spot</h2></div></div>
      <TicketForm category="spot_listing" subjectField="name" subjectPrefix="Spot suggestion" submitLabel="Suggest this spot" fields={[
        { name: "name", label: "Place name", required: true },
        { name: "category", label: "Category", type: "select", options: [["tea", "Tea / snacks"], ["cafe", "Café"], ["parlour", "Parlour"], ["food", "Food"], ["other", "Other"]] },
        { name: "area", label: "Area or locality", required: true },
        { name: "map", label: "Map link", type: "url" },
        { name: "why", label: "Why students may like it", type: "textarea", placeholder: "Price, atmosphere, opening hours, speciality…" },
      ]} />
    </div></div></section>
  </PageShell>;
}
