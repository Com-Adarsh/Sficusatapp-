"use client";

import { useMemo, useState } from "react";
import { CATEGORY_LABELS, OPPORTUNITY_CATEGORIES, deadlineStatus, formatDeadline, safeHttpUrl, type Opportunity, type OpportunityCategory } from "@/lib/opportunities";

type Props = { rows: Opportunity[]; initialCategory: OpportunityCategory | "all"; initialQuery: string };

export default function BrowseList({ rows, initialCategory, initialQuery }: Props) {
  const [q, setQ] = useState(initialQuery);
  const [cat, setCat] = useState<OpportunityCategory | "all">(initialCategory);
  const [location, setLocation] = useState("all");
  const [soonOnly, setSoonOnly] = useState(false);

  const locations = useMemo(() => Array.from(new Set(rows.map((r) => r.location?.trim()).filter((l): l is string => Boolean(l)))).sort(), [rows]);

  const filtered = rows.filter((r) => {
    if (cat !== "all" && r.category !== cat) return false;
    if (location !== "all" && r.location?.trim() !== location) return false;
    if (soonOnly && !deadlineStatus(r.deadline).soon) return false;
    const haystack = [r.title, r.organisation, r.location, r.eligibility, ...(r.tags ?? [])].join(" ").toLowerCase();
    return haystack.includes(q.trim().toLowerCase());
  });

  return <>
    <div className="formgrid">
      <select className="field" value={cat} onChange={(e) => setCat(e.target.value as OpportunityCategory | "all")} aria-label="Category">
        <option value="all">All categories</option>
        {OPPORTUNITY_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
      </select>
      <select className="field" value={location} onChange={(e) => setLocation(e.target.value)} aria-label="Location">
        <option value="all">All locations</option>
        {locations.map((l) => <option key={l} value={l}>{l}</option>)}
      </select>
      <input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search organisation or title" aria-label="Search" />
      <select className="field" value={soonOnly ? "soon" : "any"} onChange={(e) => setSoonOnly(e.target.value === "soon")} aria-label="Deadline">
        <option value="any">Deadline: Any</option>
        <option value="soon">Closing within 7 days</option>
      </select>
    </div>
    <div className="chips"><span className="chip">{filtered.length} of {rows.length} open listings</span></div>
    {filtered.length === 0 ? <div className="empty" style={{ marginTop: 18 }}><strong>{rows.length ? "No listings match these filters" : "No open opportunities yet"}</strong><p>{rows.length ? "Try clearing a filter." : <>Verified listings will appear here once published. <a href="/opportunities/submit">Submit one for review.</a></>}</p></div>
      : <div className="table-wrap" style={{ marginTop: 18 }}><table className="table">
        <thead><tr><th>Opportunity</th><th>Type</th><th>Organisation</th><th>Deadline</th><th>Status</th><th></th></tr></thead>
        <tbody>{filtered.map((r) => {
          const status = deadlineStatus(r.deadline);
          const link = safeHttpUrl(r.apply_url);
          return <tr key={r.id}>
            <td><strong>{r.title}</strong>{r.verified && <> <span className="chip">✓ Verified</span></>}{r.location && <><br /><small>{r.location}</small></>}</td>
            <td>{CATEGORY_LABELS[r.category] ?? r.category}</td>
            <td>{r.organisation}</td>
            <td>{formatDeadline(r.deadline)}</td>
            <td><span className="status" style={status.soon ? { background: "#fff1ec", color: "var(--red)" } : undefined}>{status.label}</span></td>
            <td>{link ? <a className="btn" href={link} target="_blank" rel="noopener noreferrer nofollow">Apply<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span></a> : <span className="chip">Link pending</span>}</td>
          </tr>;
        })}</tbody>
      </table></div>}
  </>;
}
