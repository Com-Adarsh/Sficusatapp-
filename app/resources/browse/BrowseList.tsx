"use client";

import { useMemo, useState } from "react";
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
  const filtered = rows.filter((r) => {
    if (dept !== ALL && norm(r.department) !== norm(dept)) return false;
    if (programme !== ALL && norm(r.programme) !== norm(programme)) return false;
    if (year !== ALL && r.schemeYear?.trim() !== year) return false;
    if (sem !== ALL && r.semester !== Number(sem)) return false;
    if (type !== ALL && r.resourceType !== type) return false;
    if (!search) return true;
    const haystack = [r.title, r.description, r.programme, r.department, r.courseCode, r.courseTitle, RESOURCE_TYPE_LABELS[r.resourceType]].join(" ").toLowerCase();
    return haystack.includes(search);
  });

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
      <select className="field" value={type} onChange={(e) => setType(e.target.value as ResourceType | "all")} aria-label="Type">
        <option value={ALL}>All types</option>
        {RESOURCE_TYPES.map((t) => <option key={t} value={t}>{RESOURCE_TYPE_LABELS[t]}</option>)}
      </select>
    </div>

    <div className="searchbox" style={{ marginTop: 12 }}>
      <input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search course code, course name or resource title…" aria-label="Search resources" />
    </div>

    <div className="chips">
      <span className="chip">{filtered.length} published resources</span>
      <span className="chip">Department-wise</span>
      <span className="chip">Programme-wise</span>
      <span className="chip">Semester-wise</span>
    </div>

    {filtered.length === 0
      ? <div className="empty" style={{ marginTop: 18 }}>
          <strong>{rows.length === 0 ? "No published resources yet" : "No resources match these filters"}</strong>
          <p>{rows.length === 0 ? "Upload a resource and have it approved by a coordinator." : "Try a different department, semester or search term."}</p>
          <a className="btn primary" href="/resources/upload">Upload a resource</a>
        </div>
      : <div className="table-wrap" style={{ marginTop: 18 }}>
          <table className="table">
            <thead><tr><th>Course / resource</th><th>Department</th><th>Programme</th><th>Year</th><th>Semester</th><th>Course code</th><th>Type</th><th /></tr></thead>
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
                      {link ? <a className="btn" href={link} target="_blank" rel="noopener noreferrer">Open</a> : <button className="btn" type="button" disabled>Preview</button>}
                      <a className="btn primary" href={"/ai?subject=" + encodeURIComponent(r.courseTitle ?? r.title)}>Ask AI</a>
                    </div>
                  </td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>}
  </>;
}
