"use client";

import { useMemo, useState } from "react";
import { ExternalLink, Sparkles, X } from "lucide-react";
import { CUSAT_DEPARTMENTS, CUSAT_PROGRAMMES, programmesForDepartment } from "@/lib/cusat-catalog";
import { RESOURCE_TYPES, RESOURCE_TYPE_LABELS, safeHttpUrl, type PublishedResource, type ResourceType } from "@/lib/resources";

type Props = { rows: PublishedResource[]; initialType: ResourceType | "all"; initialQuery: string };

const ALL = "all";
const norm = (value: string | null | undefined) => (value ?? "").trim().toLowerCase();

export default function BrowseList({ rows, initialType, initialQuery }: Props) {
  const [q, setQ] = useState(initialQuery);
  const [dept, setDept] = useState(ALL);
  const [programme, setProgramme] = useState(ALL);
  const [year, setYear] = useState(ALL);
  const [sem, setSem] = useState(ALL);
  const [type, setType] = useState<ResourceType | "all">(initialType);

  const programmeOptions = useMemo(() => {
    if (dept === ALL) return CUSAT_PROGRAMMES;
    const id = CUSAT_DEPARTMENTS.find((d) => d.name === dept)?.id;
    return id ? programmesForDepartment(id) : CUSAT_PROGRAMMES;
  }, [dept]);

  const years = useMemo(
    () => Array.from(new Set(rows.map((r) => r.schemeYear?.trim()).filter((y): y is string => Boolean(y)))).sort().reverse(),
    [rows],
  );

  const search = norm(q);
  function matchesExceptType(r: PublishedResource) {
    if (dept !== ALL && norm(r.department) !== norm(dept)) return false;
    if (programme !== ALL && norm(r.programme) !== norm(programme)) return false;
    if (year !== ALL && r.schemeYear?.trim() !== year) return false;
    if (sem !== ALL && r.semester !== Number(sem)) return false;
    if (!search) return true;
    const haystack = [r.title, r.description, r.programme, r.department, r.courseCode, r.courseTitle, RESOURCE_TYPE_LABELS[r.resourceType]].join(" ").toLowerCase();
    return haystack.includes(search);
  }
  const filtered = rows.filter((r) => matchesExceptType(r) && (type === ALL || r.resourceType === type));

  // Counts per type for the current department/programme/year/semester/search.
  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = { all: 0 };
    for (const r of rows) {
      if (!matchesExceptType(r)) continue;
      counts.all += 1;
      counts[r.resourceType] = (counts[r.resourceType] ?? 0) + 1;
    }
    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, dept, programme, year, sem, search]);

  const activeFilters = [dept, programme, year, sem, type].filter((v) => v !== ALL).length + (search ? 1 : 0);
  const clearAll = () => { setDept(ALL); setProgramme(ALL); setYear(ALL); setSem(ALL); setType("all"); setQ(""); };

  return <>
    <div className="formgrid">
      <select className="field" value={dept} onChange={(e) => { setDept(e.target.value); setProgramme(ALL); }} aria-label="Department">
        <option value={ALL}>All departments</option>
        {CUSAT_DEPARTMENTS.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
      </select>
      <select className="field" value={programme} onChange={(e) => setProgramme(e.target.value)} aria-label="Programme">
        <option value={ALL}>All programmes</option>
        {programmeOptions.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
      </select>
      <select className="field" value={year} onChange={(e) => setYear(e.target.value)} aria-label="Scheme year">
        <option value={ALL}>All years</option>
        {years.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
      <select className="field" value={sem} onChange={(e) => setSem(e.target.value)} aria-label="Semester">
        <option value={ALL}>All semesters</option>
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((s) => <option key={s} value={String(s)}>Sem {s}</option>)}
      </select>
    </div>

    <div className="searchbox" style={{ marginTop: 12 }}>
      <label htmlFor="resource-q" className="sr-only">Search resources</label>
      <input id="resource-q" type="search" className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search course code, course name or resource title…" />
    </div>

    <div className="filter-bar" role="group" aria-label="Filter by resource type">
      {(["all", ...RESOURCE_TYPES] as const).map((t) => (
        <button key={t} type="button" className="chip" aria-pressed={type === t} onClick={() => setType(t as ResourceType | "all")}>
          {t === ALL ? "All types" : RESOURCE_TYPE_LABELS[t as ResourceType]}
          <span className="count">{typeCounts[t] ?? 0}</span>
        </button>
      ))}
    </div>

    <div className="results-meta">
      <p role="status" aria-live="polite">{filtered.length} of {rows.length} published resource{rows.length === 1 ? "" : "s"}</p>
      {activeFilters > 0 && <button type="button" className="link-button" onClick={clearAll}><X size={14} aria-hidden="true" style={{ verticalAlign: -2 }} /> Clear {activeFilters} filter{activeFilters === 1 ? "" : "s"}</button>}
    </div>

    {filtered.length === 0
      ? <div className="empty" style={{ marginTop: 18 }}>
          <strong>{rows.length === 0 ? "No published resources yet" : "No resources match these filters"}</strong>
          <p>{rows.length === 0 ? "Upload a resource and have it approved by a coordinator." : "Try a different department, semester or search term."}</p>
          {rows.length === 0 ? <a className="btn primary" href="/resources/upload">Upload a resource</a> : <button type="button" className="btn" onClick={clearAll}>Clear filters</button>}
        </div>
      : <div className="table-wrap" style={{ marginTop: 18 }}>
          <table className="table">
            <thead><tr><th>Course / resource</th><th>Department</th><th>Programme</th><th>Year</th><th>Semester</th><th>Course code</th><th>Type</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {filtered.map((r) => {
                const link = safeHttpUrl(r.externalUrl);
                return <tr key={r.id}>
                  <td><strong>{r.title}</strong>{r.courseTitle ? <><br /><small>{r.courseTitle}</small></> : null}</td>
                  <td>{r.department ?? "—"}</td>
                  <td>{r.programme ?? "—"}</td>
                  <td>{r.schemeYear ?? "—"}</td>
                  <td>{r.semester ? `Sem ${r.semester}` : "—"}</td>
                  <td>{r.courseCode ?? "—"}</td>
                  <td><span className="status">{RESOURCE_TYPE_LABELS[r.resourceType] ?? r.resourceType}</span></td>
                  <td>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {link ? <a className="btn" href={link} target="_blank" rel="noopener noreferrer">Open <ExternalLink size={15} aria-hidden="true" /><span className="sr-only">{r.title} (opens in a new tab)</span></a> : <button className="btn" type="button" disabled>Preview</button>}
                      <a className="btn primary" href={"/ai?subject=" + encodeURIComponent(r.courseTitle ?? r.title)}><Sparkles size={15} aria-hidden="true" /> Ask AI<span className="sr-only"> about {r.title}</span></a>
                    </div>
                  </td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>}
  </>;
}
