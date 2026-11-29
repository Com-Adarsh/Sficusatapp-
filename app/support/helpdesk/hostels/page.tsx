import FeatureIcon from "@/app/components/FeatureIcon";
import PageShell from "../../../components/PageShell";
import TicketForm from "../TicketForm";

export default function Hostels() {
  return <PageShell>
    <section className="hero compact form-hero"><div className="shell">
      <div className="eyebrow">Hostel Helpdesk</div><h1>Find a place to <em>stay.</em></h1>
      <p>University and PG hostels for boys and girls. Every community listing is verified by a moderator before it is published.</p>
      <div className="actions"><a className="btn primary" href="#add">Suggest a hostel</a><a className="btn" href="/support/helpdesk">Back to helpdesk</a></div>
    </div></section>
    <section className="section"><div className="shell">
      <div className="empty" role="status"><strong>No verified hostel listings yet</strong><p>The directory opens once moderators have verified the first listings. For university hostel allotment, follow the official CUSAT hostel notices.</p></div>
    </div></section>
    <section className="form-section" id="add"><div className="shell"><div className="form-card">
      <div className="form-card-head"><FeatureIcon name="hostel" className="form-card-icon" /><div><small>Community contribution</small><h2>Suggest a hostel</h2><p>Your suggestion goes to the helpdesk queue for verification.</p></div></div>
      <TicketForm category="hostel_listing" subjectField="name" subjectPrefix="Hostel suggestion" submitLabel="Submit for verification" fields={[
        { name: "name", label: "Hostel name", required: true },
        { name: "type", label: "Type", type: "select", options: [["pg", "PG hostel"], ["university", "University hostel"]] },
        { name: "for", label: "For", type: "select", options: [["boys", "Boys"], ["girls", "Girls"], ["any", "Any"]] },
        { name: "area", label: "Area or locality", required: true },
        { name: "rent", label: "Rent range" },
        { name: "contact", label: "Contact method", placeholder: "Phone, website or owner contact" },
        { name: "facilities", label: "Facilities and details", type: "textarea", placeholder: "Food, Wi-Fi, curfew, distance, rooms, rules…" },
        { name: "map", label: "Google Maps link", type: "url", full: true },
      ]} />
    </div></div></section>
  </PageShell>;
}
