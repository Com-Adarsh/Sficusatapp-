"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import PageShell from "@/app/components/PageShell";
import FeatureIcon, { NoticeIcon } from "@/app/components/FeatureIcon";
import { EmptyState, ErrorState, FormMessage, formatDate } from "@/app/components/States";
import { CUSAT_DEPARTMENT_BY_ID, programmesForDepartment } from "@/lib/cusat-catalog";
import { createClient } from "@/lib/supabase/client";
import { friendlyError, isSchemaMissing } from "@/lib/supabase/errors";
import { NOT_SET_UP_MESSAGE, useAppAccess } from "@/lib/hooks/use-app-access";

type Info = {
  department_key: string; department_name: string; coordinator_name: string | null; designation: string | null;
  contact_email: string | null; phone: string | null; office: string | null; office_hours: string | null;
  webpage: string | null; guidance: string | null; updated_at: string;
};

const FIELDS: { name: keyof Info; label: string; type?: "email" | "url" | "textarea"; placeholder?: string; max: number }[] = [
  { name: "coordinator_name", label: "Coordinator name", max: 120 },
  { name: "designation", label: "Designation", placeholder: "e.g. Department Coordinator", max: 120 },
  { name: "contact_email", label: "Official email", type: "email", placeholder: "name@cusat.ac.in", max: 200 },
  { name: "phone", label: "Office phone", max: 60 },
  { name: "office", label: "Office, block or room", max: 200 },
  { name: "office_hours", label: "Office hours", placeholder: "e.g. Mon–Fri, 10 am – 4 pm", max: 200 },
  { name: "webpage", label: "Official department webpage", type: "url", placeholder: "https://", max: 300 },
  { name: "guidance", label: "Guidance for students", type: "textarea", placeholder: "Procedures, common contacts, links, deadlines…", max: 4000 },
];

const BASE = "/support/helpdesk/academic";

export default function DepartmentPage() {
  const params = useParams<{ key: string }>();
  const key = String(params?.key ?? "");
  const department = CUSAT_DEPARTMENT_BY_ID[key];
  const access = useAppAccess();
  const [info, setInfo] = useState<Info | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "not-set-up">("loading");
  const [canEdit, setCanEdit] = useState(false);
  const [canRemove, setCanRemove] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await createClient().from("academic_department_info").select("*").eq("department_key", key).maybeSingle();
    if (error) return setState(isSchemaMissing(error) ? "not-set-up" : "error");
    setInfo((data as Info | null) ?? null);
    setState("ready");
  }, [key]);

  useEffect(() => { if (department) void load(); }, [department, load]);

  // Ask the database, which applies the same rule to the write itself.
  useEffect(() => {
    if (access.state !== "ready" || !department) return;
    createClient().rpc("can_edit_department", { p_department_key: key }).then(({ data }) => setCanEdit(data === true));
    // can_remove_department arrives with migration 0020; before it, nobody but admins could delete.
    createClient().rpc("can_remove_department", { p_department_key: key }).then(({ data }) => setCanRemove(data === true));
  }, [access.state, department, key]);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!department) return;
    setMessage(null);
    const f = new FormData(e.currentTarget);
    const row: Record<string, string | null> = { department_key: key, department_name: department.name };
    for (const field of FIELDS) row[field.name] = String(f.get(field.name) ?? "").trim() || null;
    setBusy(true);
    const supabase = createClient();
    const { error } = info
      ? await supabase.from("academic_department_info").update(row).eq("department_key", key).select("department_key").single()
      : await supabase.from("academic_department_info").insert(row).select("department_key").single();
    setBusy(false);
    if (error) {
      // 42501 = row level security; PGRST116 = the update matched no row the user may change.
      const denied = error.code === "42501" || error.code === "PGRST116";
      setMessage({ kind: "error", text: denied
        ? "You can't edit this department. Only its assigned coordinator, its Academic Helpdesk moderators, or an admin can make changes. Nothing was saved."
        : friendlyError(error, "Could not save the department information.") });
      return;
    }
    setEditing(false);
    setMessage({ kind: "success", text: "Saved. Students now see the updated information." });
    void load();
  }

  async function removePage() {
    setMessage(null);
    setBusy(true);
    const { error } = await createClient().from("academic_department_info").delete().eq("department_key", key).select("department_key").single();
    setBusy(false);
    setConfirmRemove(false);
    if (error) {
      const denied = error.code === "42501" || error.code === "PGRST116";
      setMessage({ kind: "error", text: denied
        ? "You can't remove this page. Only this department's Academic Helpdesk moderators, or an admin, can remove it. Nothing was removed."
        : friendlyError(error, "Could not remove the department information.") });
      return;
    }
    setMessage({ kind: "success", text: "Removed. Students now see that this department has no information yet." });
    void load();
  }

  if (!department) {
    return (
      <PageShell>
        <section className="section"><div className="shell">
          <EmptyState title="Department not found" action={<a className="btn" href={BASE}>All departments</a>}>That department is not in the CUSAT catalogue.</EmptyState>
        </div></section>
      </PageShell>
    );
  }

  const programmes = programmesForDepartment(key);

  return (
    <PageShell>
      <section className="hero compact form-hero">
        <div className="shell">
          <a className="back" href={BASE}>← All departments</a>
          <div className="eyebrow" style={{ marginTop: 14 }}>Academic Helpdesk · Department</div>
          <h1>{department.name}</h1>
          <p>{info?.updated_at ? `Last updated ${formatDate(info.updated_at, true)} by the department coordinator.` : "Contacts and guidance published by this department's coordinator."}</p>
        </div>
      </section>

      <section className="section">
        <div className="shell">
          {message && <div style={{ marginBottom: 16 }}><FormMessage kind={message.kind}>{message.text}</FormMessage></div>}

          {state === "loading" ? <p role="status" className="fine">Loading department information…</p>
            : state === "not-set-up" ? <div className="notice"><NoticeIcon kind="info" /><div><strong>Department pages are not switched on yet</strong><p>{NOT_SET_UP_MESSAGE}</p></div></div>
            : state === "error" ? <ErrorState title="Department information could not load" />
            : editing ? (
              <form className="form-card" onSubmit={save} aria-labelledby="edit-heading">
                <div className="form-card-head">
                  <FeatureIcon name="academic" className="form-card-icon" />
                  <div><small>Department coordinator</small><h2 id="edit-heading">{info ? "Update department information" : "Add department information"}</h2><p>Everything here is shown publicly to students.</p></div>
                </div>
                <div className="formgrid">
                  {FIELDS.map((field) => (
                    <label key={field.name} className={field.type === "textarea" ? "full" : undefined}>
                      <span>{field.label}</span>
                      {field.type === "textarea"
                        ? <textarea className="field" name={field.name} rows={6} maxLength={field.max} placeholder={field.placeholder} defaultValue={(info?.[field.name] as string | null) ?? ""} />
                        : <input className="field" name={field.name} type={field.type ?? "text"} maxLength={field.max} placeholder={field.placeholder} defaultValue={(info?.[field.name] as string | null) ?? ""} pattern={field.type === "url" ? "https?://.+" : undefined} />}
                    </label>
                  ))}
                </div>
                <div className="actions">
                  <button className="btn primary" type="submit" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : "Save department information"}</button>
                  <button className="btn" type="button" onClick={() => setEditing(false)} disabled={busy}>Cancel</button>
                </div>
              </form>
            ) : (
              <div className="grid2">
                <div className="card">
                  <h2>Coordinator and contacts</h2>
                  {info ? (
                    <dl className="dept-details">
                      {FIELDS.filter((f) => f.name !== "guidance" && info[f.name]).map((f) => (
                        <div key={f.name}>
                          <dt>{f.label}</dt>
                          <dd>{f.type === "email" ? <a className="text-link" href={`mailto:${info[f.name]}`}>{info[f.name]}</a>
                            : f.type === "url" ? <a className="text-link" href={String(info[f.name])} target="_blank" rel="noopener noreferrer">{info[f.name]}<span className="sr-only"> (opens in a new tab)</span></a>
                            : info[f.name]}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : <p>The department coordinator has not added contact details yet.</p>}
                  {info?.guidance && <><h3 style={{ marginTop: 20 }}>Guidance for students</h3><p style={{ whiteSpace: "pre-line" }}>{info.guidance}</p></>}
                </div>
                <div className="card">
                  <h2>Programmes</h2>
                  {programmes.length ? <ul className="list">{programmes.map((p) => <li className="listitem" key={p.id}><span>{p.name}</span><small>{p.level} · {p.durationYears} yr</small></li>)}</ul>
                    : <p>No CAT 2026 programmes are listed for this department.</p>}
                </div>
              </div>
            )}

          {state === "ready" && !editing && (
            <div style={{ marginTop: 18 }}>
              {canEdit ? (
                <div className="notice"><NoticeIcon kind="success" /><div>
                  <strong>{access.departments.includes(key) ? "You are this department's coordinator"
                    : access.moderatedDepartments.includes(key) ? "You moderate this department's page"
                    : "You can edit this page as an admin"}</strong>
                  <p>Changes you save appear to students straight away.</p>
                  <div className="actions">
                    <button className="btn primary" type="button" onClick={() => { setMessage(null); setEditing(true); }}>{info ? "Edit department information" : "Add department information"}</button>
                    {canRemove && info && (confirmRemove
                      ? <><button className="btn dark" type="button" disabled={busy} aria-busy={busy} onClick={() => void removePage()}>Confirm removal</button><button className="btn ghost" type="button" onClick={() => setConfirmRemove(false)}>Keep page</button></>
                      : <button className="btn ghost" type="button" onClick={() => setConfirmRemove(true)}>Remove page…</button>)}
                  </div>
                </div></div>
              ) : access.state === "signed-out" ? (
                <div className="notice"><NoticeIcon kind="info" /><div>
                  <strong>Department coordinator?</strong>
                  <p><a className="text-link" href={`/sign-in?next=${encodeURIComponent(`${BASE}/departments/${key}`)}`}>Sign in</a> with the account a superadmin assigned to this department to edit this page.</p>
                </div></div>
              ) : access.state === "ready" && (
                <div className="notice"><NoticeIcon kind="privacy" /><div>
                  <strong>View only</strong>
                  <p>Only the coordinator or Academic Helpdesk moderators assigned to {department.name}, or an admin, can change this page. If you coordinate this department, <a className="text-link" href={`${BASE}#add-department`}>request coordinator access</a>.</p>
                </div></div>
              )}
            </div>
          )}
        </div>
      </section>
    </PageShell>
  );
}
