"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { EmptyState, ErrorState, FormMessage, formatDate } from "@/app/components/States";
import { CUSAT_DEPARTMENTS, CUSAT_DEPARTMENT_BY_ID } from "@/lib/cusat-catalog";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { AREA_BY_ID, MODERATION_AREAS, areaName, type ModerationArea } from "@/lib/moderation";

type AreaRow = { id: string; name: string; description: string; scope: "area" | "department"; workspace_path: string | null; sort_order: number };
type AssignmentRow = {
  id: string; area_id: string; department_key: string | null; user_id: string; user_email: string | null; user_name: string | null;
  assigned_by: string | null; assigned_by_email: string | null; assigned_at: string; updated_by_email: string | null; updated_at: string;
};
type Person = { user_id: string; email: string | null; full_name: string | null; roles: string[]; assignments: { id: string; area_id: string; department_key: string | null }[] };
type AuditRow = {
  id: number; created_at: string; actor_email: string | null; action: string; area_id: string | null;
  target_table: string | null; target_id: string | null; target_user_email: string | null; department_key: string | null; details: Record<string, unknown>;
};
type Msg = { kind: "success" | "error"; text: string } | null;

const deptName = (key: string | null) => (key ? CUSAT_DEPARTMENT_BY_ID[key]?.name ?? key : "");
const roleLabel = (r: string) => r.replace(/_/g, " ");
const personLabel = (p: { user_email?: string | null; email?: string | null; user_name?: string | null; full_name?: string | null }) =>
  (p.user_name ?? p.full_name) ? `${p.user_name ?? p.full_name} (${p.user_email ?? p.email})` : (p.user_email ?? p.email ?? "Unknown account");

const ACTION_LABEL: Record<string, string> = {
  "assignment.added": "Assigned moderator",
  "assignment.removed": "Removed moderator",
  "assignment.changed": "Changed department",
  "assignment.migrated": "Moved existing assignments",
};
function describeAction(a: AuditRow) {
  if (ACTION_LABEL[a.action]) return ACTION_LABEL[a.action];
  const [entity, verb] = a.action.split(".");
  const noun = ({ media: "media", event: "event", resource: "resource", opportunity: "opportunity", department_page: "department page", cbt_paper: "CBT paper" } as Record<string, string>)[entity] ?? entity;
  return `${noun.charAt(0).toUpperCase()}${noun.slice(1)} ${verb ?? ""}`.trim();
}

function rpcMessage(error: { code?: string; message?: string }) {
  if (error.code === "42501") return "You can't change moderator assignments. Only superadmins can. Nothing was changed.";
  if (["P0002", "22023", "23505"].includes(error.code ?? "")) return error.message ?? "Check the details and try again.";
  return friendlyError(error);
}

export default function ModeratorManager({ currentUserId }: { currentUserId: string }) {
  const [areas, setAreas] = useState<ModerationArea[]>(MODERATION_AREAS.map((a) => ({ ...a })));
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [auditState, setAuditState] = useState<"loading" | "ready" | "error">("loading");
  const [auditArea, setAuditArea] = useState("");
  const [message, setMessage] = useState<Msg>(null);
  const messageRef = useRef<HTMLDivElement>(null);

  // Assign form
  const [area, setArea] = useState<string>("samskara");
  const [dept, setDept] = useState<string>("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Person[]>([]);
  const [searchState, setSearchState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [selected, setSelected] = useState<Person | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // Row actions
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [changing, setChanging] = useState<{ id: string; dept: string } | null>(null);

  const ids = { area: useId(), dept: useId(), search: useId(), results: useId(), auditArea: useId() };
  const selectedArea = AREA_BY_ID[area] ?? areas.find((a) => a.id === area);

  const load = useCallback(async () => {
    const supabase = createClient();
    const [a, list] = await Promise.all([
      supabase.from("moderation_areas").select("id,name,description,scope,workspace_path,sort_order").order("sort_order"),
      supabase.rpc("admin_list_assignments"),
    ]);
    if (!a.error && a.data?.length) {
      setAreas((a.data as AreaRow[]).map((r) => ({ id: r.id, name: r.name, scope: r.scope, href: r.workspace_path ?? AREA_BY_ID[r.id]?.href ?? "#", summary: r.description })));
    }
    if (list.error) { setLoadState("error"); return; }
    setAssignments((list.data ?? []) as AssignmentRow[]);
    setLoadState("ready");
  }, []);

  const loadAudit = useCallback(async (areaId: string) => {
    setAuditState("loading");
    let q = createClient().from("moderation_audit_log")
      .select("id,created_at,actor_email,action,area_id,target_table,target_id,target_user_email,department_key,details")
      .order("created_at", { ascending: false }).limit(50);
    if (areaId) q = q.eq("area_id", areaId);
    const { data, error } = await q;
    if (error) { setAuditState("error"); return; }
    setAudit((data ?? []) as AuditRow[]);
    setAuditState("ready");
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void loadAudit(auditArea); }, [auditArea, loadAudit]);

  // Debounced account search.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setResults([]); setSearchState("idle"); return; }
    setSearchState("loading");
    const t = setTimeout(async () => {
      const { data, error } = await createClient().rpc("admin_search_users", { p_query: q });
      if (error) { setSearchState("error"); return; }
      setResults((data ?? []) as Person[]);
      setSearchState("ready");
    }, 300);
    return () => clearTimeout(t);
  }, [query]);

  const announce = (m: Msg) => {
    setMessage(m);
    requestAnimationFrame(() => messageRef.current?.focus());
  };

  const refreshSelected = useCallback(async (person: Person) => {
    const { data } = await createClient().rpc("admin_search_users", { p_query: person.email ?? "" });
    const fresh = ((data ?? []) as Person[]).find((p) => p.user_id === person.user_id);
    if (fresh) setSelected(fresh);
  }, []);

  const duplicate = useMemo(() => !!selected && selected.assignments.some((a) =>
    a.area_id === area && (selectedArea?.scope !== "department" || a.department_key === dept)), [selected, area, dept, selectedArea]);

  async function assign(e: FormEvent) {
    e.preventDefault();
    if (!selected) return announce({ kind: "error", text: "Search for and choose a person first." });
    if (selectedArea?.scope === "department" && !dept) return announce({ kind: "error", text: "Choose a department for this area." });
    setBusy("assign");
    const { error } = await createClient().rpc("admin_assign_moderator", {
      p_area: area, p_user_id: selected.user_id, p_department_key: selectedArea?.scope === "department" ? dept : null,
    });
    setBusy(null);
    if (error) return announce({ kind: "error", text: rpcMessage(error) });
    announce({ kind: "success", text: `Saved. ${personLabel(selected)} now moderates ${areaName(area)}${selectedArea?.scope === "department" ? ` for ${deptName(dept)}` : ""}. Their access works from their next page load.` });
    void refreshSelected(selected);
    void load(); void loadAudit(auditArea);
  }

  async function remove(row: AssignmentRow) {
    setBusy(`remove-${row.id}`);
    const { error } = await createClient().rpc("admin_remove_assignment", { p_assignment_id: row.id });
    setBusy(null); setConfirmRemove(null);
    if (error) return announce({ kind: "error", text: rpcMessage(error) });
    announce({ kind: "success", text: `Removed. ${personLabel(row)} no longer moderates ${areaName(row.area_id)}${row.department_key ? ` for ${deptName(row.department_key)}` : ""}. Their other roles and assignments are unchanged.` });
    if (selected?.user_id === row.user_id) void refreshSelected(selected);
    void load(); void loadAudit(auditArea);
  }

  async function change(row: AssignmentRow, newDept: string) {
    setBusy(`change-${row.id}`);
    const { error } = await createClient().rpc("admin_change_assignment", { p_assignment_id: row.id, p_department_key: newDept });
    setBusy(null);
    if (error) return announce({ kind: "error", text: rpcMessage(error) });
    setChanging(null);
    announce({ kind: "success", text: `Changed. ${personLabel(row)} now covers ${deptName(newDept)} instead of ${deptName(row.department_key)} for ${areaName(row.area_id)}.` });
    void load(); void loadAudit(auditArea);
  }

  const byArea = (id: string) => assignments.filter((a) => a.area_id === id);

  return (
    <>
      <div ref={messageRef} tabIndex={-1} aria-live="polite" style={{ outline: "none" }}>
        {message && <div style={{ marginBottom: 18 }}><FormMessage kind={message.kind}>{message.text}</FormMessage></div>}
      </div>

      <div className="grid2" style={{ alignItems: "start" }}>
        <form className="card" onSubmit={assign} aria-labelledby="assign-heading">
          <h2 id="assign-heading">Assign a moderator</h2>
          <p>Pick the area, find the person by email or name, check what they already have, then save.</p>
          <div className="formgrid" style={{ marginTop: 14 }}>
            <label className="full" htmlFor={ids.area}><span>Area</span>
              <select id={ids.area} className="field" value={area} onChange={(e) => { setArea(e.target.value); setDept(""); }}>
                {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
            {selectedArea && <p className="full fine" style={{ margin: 0 }}>{selectedArea.summary}</p>}
            {selectedArea?.scope === "department" && (
              <label className="full" htmlFor={ids.dept}><span>Department</span>
                <select id={ids.dept} className="field" required value={dept} onChange={(e) => setDept(e.target.value)}>
                  <option value="">Choose a department</option>
                  {CUSAT_DEPARTMENTS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </label>
            )}
            <label className="full" htmlFor={ids.search}><span>Find a person</span>
              <input id={ids.search} className="field" type="search" autoComplete="off" value={query}
                onChange={(e) => { setQuery(e.target.value); setSelected(null); }}
                placeholder="Email or name, at least 2 letters" aria-describedby={`${ids.results}-status`} />
            </label>
          </div>

          <p id={`${ids.results}-status`} className="fine" role="status" style={{ marginTop: 8 }}>
            {searchState === "loading" ? "Searching…" : searchState === "error" ? "Search failed. Try again."
              : searchState === "ready" ? (results.length ? `${results.length} account${results.length === 1 ? "" : "s"} found` : "No accounts match. The person must sign up before they can be assigned.") : ""}
          </p>

          {!selected && results.length > 0 && (
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="sr-only">Choose a person</legend>
              <ul className="list">
                {results.map((p) => (
                  <li className="listitem" key={p.user_id}>
                    <span>
                      <strong>{p.full_name ?? p.email}</strong>{p.full_name && <><br /><small>{p.email}</small></>}
                      <span className="chips" style={{ marginTop: 6 }}>
                        {p.roles.map((r) => <span className="chip" key={r}>{roleLabel(r)}</span>)}
                        {p.assignments.map((a) => <span className="chip" key={a.id}>{areaName(a.area_id)}{a.department_key ? `: ${deptName(a.department_key)}` : ""}</span>)}
                        {!p.roles.length && !p.assignments.length && <small>No roles or assignments yet</small>}
                      </span>
                    </span>
                    <button className="btn" type="button" onClick={() => setSelected(p)} aria-label={`Choose ${p.full_name ?? p.email}`}>Choose</button>
                  </li>
                ))}
              </ul>
            </fieldset>
          )}

          {selected && (
            <div className="notice" style={{ marginTop: 12 }} aria-live="polite">
              <div>
                <strong>Before you save: {personLabel(selected)}</strong>
                <p>Current roles: {selected.roles.length ? selected.roles.map(roleLabel).join(", ") : "none (student)"}.</p>
                <p>Current assignments: {selected.assignments.length
                  ? selected.assignments.map((a) => `${areaName(a.area_id)}${a.department_key ? ` (${deptName(a.department_key)})` : ""}`).join("; ")
                  : "none"}.</p>
                {selected.user_id === currentUserId && <p>This is your own account. As a superadmin you can already moderate every area.</p>}
                {duplicate && <p role="alert"><strong>They already have this assignment.</strong> Choose another area or department.</p>}
                <div className="actions">
                  <button className="btn primary" type="submit" disabled={busy === "assign" || duplicate || (selectedArea?.scope === "department" && !dept)} aria-busy={busy === "assign"}>
                    {busy === "assign" ? "Saving…" : `Assign to ${selectedArea?.name ?? "area"}${selectedArea?.scope === "department" && dept ? `: ${deptName(dept)}` : ""}`}
                  </button>
                  <button className="btn ghost" type="button" onClick={() => setSelected(null)}>Choose someone else</button>
                </div>
              </div>
            </div>
          )}
        </form>

        <div className="card">
          <h2>How access works</h2>
          <ul className="list">
            <li className="listitem"><span>Each assignment covers one area (and one department for Academic Helpdesk). It grants nothing anywhere else.</span></li>
            <li className="listitem"><span>An area can have several moderators. The same person can&apos;t be assigned twice to the same area and department.</span></li>
            <li className="listitem"><span>Removing an assignment revokes that area at once, in the app and in the database. The account and its other roles stay.</span></li>
            <li className="listitem"><span>Department coordinators keep editing only their own department. Academic Helpdesk moderators can also remove pages in their departments.</span></li>
            <li className="listitem"><span>Superadmin access can only be set in the database by the project owner. Nobody can grant it from the app.</span></li>
          </ul>
        </div>
      </div>

      <div className="sectionhead" style={{ marginTop: 34 }}><div><h2>Current moderators</h2><p>{loadState === "ready" ? `${assignments.length} assignment${assignments.length === 1 ? "" : "s"} across ${areas.length} areas` : " "}</p></div></div>
      {loadState === "loading" ? <p className="fine" role="status">Loading assignments…</p>
        : loadState === "error" ? <ErrorState title="Assignments could not load"><button className="btn" type="button" onClick={() => void load()}>Try again</button></ErrorState>
        : (
          <div className="grid2" style={{ alignItems: "start" }}>
            {areas.map((a) => {
              const rows = byArea(a.id);
              return (
                <section className="card" key={a.id} aria-labelledby={`area-${a.id}`}>
                  <div className="chips" style={{ marginTop: 0 }}><span className="chip">{rows.length} moderator{rows.length === 1 ? "" : "s"}</span>{a.scope === "department" && <span className="chip">Per department</span>}</div>
                  <h3 id={`area-${a.id}`} style={{ marginTop: 10 }}>{a.name}</h3>
                  <p className="fine">{a.summary}</p>
                  {rows.length === 0 ? <EmptyState title="No moderators yet"><button className="btn" type="button" onClick={() => { setArea(a.id); setDept(""); document.getElementById(ids.area)?.focus(); }}>Assign someone</button></EmptyState> : (
                    <ul className="list">
                      {rows.map((r) => (
                        <li className="listitem" key={r.id} style={{ flexWrap: "wrap" }}>
                          <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                            <strong>{r.user_name ?? r.user_email}</strong>{r.user_name && <><br /><small>{r.user_email}</small></>}
                            {r.department_key && <><br /><small>{deptName(r.department_key)}</small></>}
                            <br /><small>Assigned by {r.assigned_by_email ?? "the database setup"} on {formatDate(r.assigned_at, true)}</small>
                            {r.updated_by_email && r.updated_at !== r.assigned_at && r.updated_by_email !== r.assigned_by_email && <><br /><small>Changed by {r.updated_by_email} on {formatDate(r.updated_at, true)}</small></>}
                          </span>
                          <span className="actions" style={{ marginTop: 0 }}>
                            {changing?.id === r.id ? (
                              <>
                                <label className="sr-only" htmlFor={`change-${r.id}`}>New department for {r.user_email}</label>
                                <select id={`change-${r.id}`} className="field" value={changing.dept} onChange={(e) => setChanging({ id: r.id, dept: e.target.value })}>
                                  {CUSAT_DEPARTMENTS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                                </select>
                                <button className="btn primary" type="button" disabled={busy === `change-${r.id}` || changing.dept === r.department_key} aria-busy={busy === `change-${r.id}`} onClick={() => void change(r, changing.dept)}>Save</button>
                                <button className="btn ghost" type="button" onClick={() => setChanging(null)}>Cancel</button>
                              </>
                            ) : confirmRemove === r.id ? (
                              <>
                                <button className="btn dark" type="button" disabled={busy === `remove-${r.id}`} aria-busy={busy === `remove-${r.id}`} onClick={() => void remove(r)}>Confirm removal</button>
                                <button className="btn ghost" type="button" onClick={() => setConfirmRemove(null)}>Keep</button>
                              </>
                            ) : (
                              <>
                                {a.scope === "department" && <button className="btn ghost" type="button" onClick={() => { setConfirmRemove(null); setChanging({ id: r.id, dept: r.department_key ?? "" }); }} aria-label={`Change department for ${r.user_email}`}>Change</button>}
                                <button className="btn ghost" type="button" onClick={() => { setChanging(null); setConfirmRemove(r.id); }} aria-label={`Remove ${r.user_email} from ${a.name}${r.department_key ? `, ${deptName(r.department_key)}` : ""}`}>Remove</button>
                              </>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        )}

      <div className="sectionhead" style={{ marginTop: 34 }}>
        <div><h2>Audit log</h2><p>Assignment changes and moderation actions, newest first. Nobody can edit this log from the app.</p></div>
        <label htmlFor={ids.auditArea} style={{ display: "grid", gap: 6, fontWeight: 700, fontSize: "var(--text-sm)" }}><span>Area</span>
          <select id={ids.auditArea} className="field" value={auditArea} onChange={(e) => setAuditArea(e.target.value)}>
            <option value="">All areas</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
      </div>
      {auditState === "loading" ? <p className="fine" role="status">Loading the audit log…</p>
        : auditState === "error" ? <ErrorState title="The audit log could not load" />
        : audit.length === 0 ? <EmptyState title="Nothing logged yet">Assignment changes and moderation actions appear here.</EmptyState>
        : (
          <div className="table-wrap">
            <table className="table" style={{ minWidth: 640 }}>
              <caption className="sr-only">Moderation audit log</caption>
              <thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">Action</th><th scope="col">Area</th><th scope="col">Affected</th></tr></thead>
              <tbody>
                {audit.map((x) => {
                  const d = x.details ?? {};
                  const title = typeof d.title === "string" ? d.title : null;
                  const affected = [x.target_user_email, title ? `“${title}”` : null, x.department_key ? deptName(x.department_key) : null,
                    typeof d.from_department === "string" ? `from ${deptName(d.from_department)}` : null,
                    typeof d.reason === "string" ? `reason: ${d.reason}` : null,
                    typeof d.rows === "number" ? `${d.rows} row${d.rows === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ");
                  return (
                    <tr key={x.id}>
                      <td>{formatDate(x.created_at, true)}</td>
                      <td style={{ overflowWrap: "anywhere" }}>{x.actor_email ?? "Database setup"}</td>
                      <td>{describeAction(x)}</td>
                      <td>{x.area_id ? areaName(x.area_id) : "—"}</td>
                      <td style={{ overflowWrap: "anywhere" }}>{affected || `${x.target_table ?? ""} ${x.target_id ?? ""}`.trim() || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
    </>
  );
}
