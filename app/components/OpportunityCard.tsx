import { BadgeCheck, CalendarClock, ExternalLink, MapPin } from "lucide-react";
import { CATEGORY_LABELS, deadlineStatus, formatDeadline, safeHttpUrl, type Opportunity } from "@/lib/opportunities";

export default function OpportunityCard({ item, extra }: { item: Opportunity; extra?: React.ReactNode }) {
  const status = deadlineStatus(item.deadline);
  const link = safeHttpUrl(item.apply_url);
  return (
    <article className="card opportunity-card">
      <div className="chips" style={{ marginTop: 0 }}>
        <span className="chip">{CATEGORY_LABELS[item.category] ?? item.category}</span>
        {item.verified && <span className="chip chip-verified"><BadgeCheck size={15} aria-hidden="true" /> Verified</span>}
        <span className={`status${status.soon ? " status-urgent" : ""}`}>{status.label}</span>
      </div>
      <h3 style={{ marginTop: 12 }}>{item.title}</h3>
      <p><strong style={{ color: "var(--ink)" }}>{item.organisation}</strong>{item.location ? <> · <MapPin size={14} aria-hidden="true" style={{ verticalAlign: -2 }} /> {item.location}</> : null}</p>
      {item.eligibility && <p><small>Eligibility: {item.eligibility}</small></p>}
      {item.description && <p>{item.description.length > 220 ? `${item.description.slice(0, 220)}…` : item.description}</p>}
      <div className="chips">
        <span className="chip"><CalendarClock size={15} aria-hidden="true" /> Deadline: {formatDeadline(item.deadline)}</span>
        {item.amount && <span className="chip">{item.amount}</span>}
      </div>
      <div className="actions">
        {link
          ? <a className="btn primary" href={link} target="_blank" rel="noopener noreferrer nofollow">Apply on official site <ExternalLink size={16} aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a>
          : <span className="chip">Application link pending verification</span>}
        {extra}
      </div>
    </article>
  );
}
