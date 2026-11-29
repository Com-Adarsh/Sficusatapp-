import { CATEGORY_LABELS, deadlineStatus, formatDeadline, safeHttpUrl, type Opportunity } from "@/lib/opportunities";

export default function OpportunityCard({ item, extra }: { item: Opportunity; extra?: React.ReactNode }) {
  const status = deadlineStatus(item.deadline);
  const link = safeHttpUrl(item.apply_url);
  return (
    <article className="card">
      <div className="chips">
        <span className="chip">{CATEGORY_LABELS[item.category] ?? item.category}</span>
        {item.verified && <span className="chip">✓ Verified</span>}
      </div>
      <h3 style={{ marginTop: 12 }}>{item.title}</h3>
      <p><strong>{item.organisation}</strong>{item.location ? ` · ${item.location}` : ""}</p>
      {item.eligibility && <p><small>Eligibility: {item.eligibility}</small></p>}
      {item.description && <p>{item.description.length > 220 ? `${item.description.slice(0, 220)}…` : item.description}</p>}
      <div className="chips">
        <span className="status" style={status.soon ? { background: "#fff1ec", color: "var(--red)" } : undefined}>{status.label}</span>
        <span className="chip">Deadline: {formatDeadline(item.deadline)}</span>
        {item.amount && <span className="chip">{item.amount}</span>}
      </div>
      <div className="actions">
        {link ? <a className="btn primary" href={link} target="_blank" rel="noopener noreferrer nofollow">Apply on official site ↗</a> : <span className="chip">Application link pending verification</span>}
        {extra}
      </div>
    </article>
  );
}
