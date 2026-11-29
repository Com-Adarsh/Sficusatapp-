import FeatureIcon from "@/app/components/FeatureIcon";
import PageShell from "../../components/PageShell";
import TicketForm from "../../support/helpdesk/TicketForm";

export default function ScholarshipChat() {
  return <PageShell>
    <section className="hero compact"><div className="shell">
      <div className="eyebrow">Scholarship Help</div><h1>Ask your <em>doubt.</em></h1>
      <p>Send a scholarship question to the SFI CUSAT support team, or get an instant explanation from Study AI. Neither is an official scholarship authority, so always confirm with the official notification.</p>
      <div className="actions"><a className="btn" href="/ai?subject=Scholarships">Ask Study AI instead</a><a className="btn" href="/scholarships">Browse scholarships</a></div>
    </div></section>
    <section className="form-section"><div className="shell"><div className="form-card">
      <div className="form-card-head"><FeatureIcon name="scholarship" className="form-card-icon" /><div><small>Private question</small><h2>Your scholarship question</h2><p>A volunteer replies through your helpdesk ticket.</p></div></div>
      <TicketForm category="scholarship" subjectField="scholarship" subjectPrefix="Scholarship question" submitLabel="Send question" fields={[
        { name: "scholarship", label: "Scholarship name", required: true, placeholder: "e.g. e-Grantz, NSP, university merit scholarship" },
        { name: "question", label: "Your question", type: "textarea", required: true, placeholder: "Eligibility, documents, deadlines, application steps…" },
      ]} />
    </div></div></section>
  </PageShell>;
}
