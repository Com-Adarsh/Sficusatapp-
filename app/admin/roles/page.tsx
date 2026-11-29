"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import PageShell from "@/app/components/PageShell";
import { NoticeIcon } from "@/app/components/FeatureIcon";
import { EmptyState, FormMessage } from "@/app/components/States";
import { CUSAT_DEPARTMENTS, CUSAT_DEPARTMENT_BY_ID } from "@/lib/cusat-catalog";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { NOT_SET_UP_MESSAGE, useAppAccess } from "@/lib/hooks/use-app-access";

type Coordinator = { department_key: string; user_id: string; email: string | null; created_at: string };
type Moderator = { user_id: string; email: string | null; created_at: string };
type Msg = { kind: "success" | "error"; text: string } | null;

const rpcMessage = (error: { code?: string; message?: string }) =>
  error.code === "P0002" || error.code === "22023" ? error.message ?? "Check the details and try again." : friendlyError(error);

export default function RolesAdmin() {
  const access = useAppAccess();
  const [coordinators, setCoordinators] = useState<Coordinator[]>([]);
  const [moderators, setModerators] = useState<Moderator[]>([]);
  const [loading, setLoading] = useState(true);
  const [dept, setDept] = useState(CUSAT_DEPARTMENTS[0]?.id ?? "");
  const [coordEmail, setCoordEmail] = useState("");
  const [modEmail, setModEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [coordMsg, setCoordMsg] = useState<Msg>(null);
  const [modMsg, setModMsg] = useState<Msg>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    const [c, m] = await Promise.all([
      supabase.from("academic_department_coordinators").select("department_key,user_id,email,created_at").order("department_key"),
      supabase.from("samskara_moderators").select("user_id,email,created_at").order("created_at"),
    ]);
    setCoordinators((c.data ?? []) as Coordinator[]);
    setModerators((m.data ?? []) as Moderator[]);
    if (c.error) setCoordMsg({ kind: "error", text: friendlyError(c.error) });
    if (m.error) setModMsg({ kind: "error", text: friendlyError(m.error) });
    setLoading(false);
  }, []);

  useEffect(() => { if (access.state === "ready" && access.isAdmin) void load(); }, [access.state, access.isAdmin, load]);

  async function assign(e: FormEvent) {
    e.preventDefault();
    setBusy("assign"); setCoordMsg(null);
    const { error } = await createClient().rpc("academic_assign_coordinator", { p_department_key: dept, p_email: coordEmail });
    setBusy(null);
    if (error) return setCoordMsg({ kind: "error", text: rpcMessage(error) });
    setCoordMsg({ kind: "success", text: `${coordEmail.trim()} can now edit ${CUSAT_DEPARTMENT_BY_ID[dept]?.name ?? dept} and record its attendance.` });
    setCoordEmail("");
    void load();
  }

  async function unassign(c: Coordinator) {
    setBusy(`c-${c.department_key}-${c.user_id}`); setCoordMsg(null);
    const { error } = await createClient().rpc("academic_remove_coordinator", { p_department_key: c.department_key, p_user_id: c.user_id });
    setBusy(null);
    if (error) return setCoordMsg({ kind: "error", text: rpcMessage(error) });
    setCoordMsg({ kind: "success", text: `${c.email ?? "The coordinator"} no longer coordinates ${CUSAT_DEPARTMENT_BY_ID[c.department_key]?.name ?? c.department_key}.` });
    void load();
  }

  async function addModerator(e: FormEvent) {
    e.preventDefault();
    setBusy("mod"); setModMsg(null);
    const { error } = await createClient().rpc("samskara_add_moderator", { p_email: modEmail });
    setBusy(null);
    if (error) return setModMsg({ kind: "error", text: rpcMessage(error) });
    setModMsg({ kind: "success", text: `${modEmail.trim()} is now a Samskara moderator.` });
    setModEmail("");
    void load();
  }

  async function removeModerator(m: Moderator) {
    setBusy(`m-${m.user_id}`); setModMsg(null);
    const { error } = await createClient().rpc("samskara_remove_moderator", { p_user_id: m.user_id });
    setBusy(null);
    if (error) return setModMsg({ kind: "error", text: rpcMessage(error) });
    setModMsg({ kind: "success", text: `${m.email ?? "That account"} is no longer a Samskara moderator.` });
    void load();
  }

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <a className="back" href="/admin">← Operations workspace</a>
          <div className="eyebrow" style={{ marginTop: 14 }}>Admin · Access</div>
          <h1>Coordinators and <em>moderators.</em></h1>
          <p>Assign department coordinators for the Academic Helpdesk and attendance, and choose who moderates Samskara media and events.</p>
        </div>
      </section>
      <section className="section">
        <div className="shell">
          {access.state === "loading" ? <p className="fine" role="status">Checking your access…</p>
            : access.state === "signed-out" ? (
              <div className="notice"><NoticeIcon kind="info" /><div><strong>Sign in as an admin</strong><p><a className="text-link" href="/sign-in?next=/admin/roles">Sign in</a> to manage coordinators and moderators.</p></div></div>
            ) : access.state === "not-set-up" ? (
              <div className="notice"><NoticeIcon kind="info" /><div><strong>Not switched on yet</strong><p>{NOT_SET_UP_MESSAGE}</p></div></div>
            ) : !access.isAdmin ? (
              <div className="notice"><NoticeIcon kind="privacy" /><div><strong>Only admins can manage access</strong><p>Your account does not have the admin role, so you can&apos;t assign coordinators or moderators. Contact the SFI CUSAT unit if you need access.</p></div></div>
            ) : (
              <div className="grid2" style={{ alignItems: "start" }}>
                <div className="card">
                  <h2>Department coordinators</h2>
                  <p>A coordinator can edit only the departments listed against their email, and record attendance for those departments&apos; courses.</p>
                  <form className="formgrid" style={{ marginTop: 14 }} onSubmit={assign}>
                    <label className="full"><span>Department</span>
                      <select className="field" value={dept} onChange={(e) => setDept(e.target.value)}>
                        {CUSAT_DEPARTMENTS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                      </select>
                    </label>
                    <label className="full"><span>Coordinator&apos;s account email</span>
                      <input className="field" type="email" required value={coordEmail} onChange={(e) => setCoordEmail(e.target.value)} placeholder="name@cusat.ac.in" />
                    </label>
                    <div className="full"><button className="btn primary" type="submit" disabled={busy === "assign"} aria-busy={busy === "assign"}>{busy === "assign" ? "Assigning…" : "Assign coordinator"}</button></div>
                  </form>
                  {coordMsg && <div style={{ marginTop: 12 }}><FormMessage kind={coordMsg.kind}>{coordMsg.text}</FormMessage></div>}
                  <h3 style={{ marginTop: 22 }}>Current assignments</h3>
                  {loading ? <p className="fine" role="status">Loading…</p> : coordinators.length === 0 ? <EmptyState title="No coordinators assigned yet">Assign the first one above.</EmptyState> : (
                    <ul className="list">
                      {coordinators.map((c) => (
                        <li className="listitem" key={`${c.department_key}-${c.user_id}`}>
                          <span><strong>{c.email ?? c.user_id}</strong><br /><small>{CUSAT_DEPARTMENT_BY_ID[c.department_key]?.name ?? c.department_key}</small></span>
                          <button className="btn ghost" type="button" disabled={busy === `c-${c.department_key}-${c.user_id}`} onClick={() => void unassign(c)} aria-label={`Remove ${c.email ?? "coordinator"} from ${CUSAT_DEPARTMENT_BY_ID[c.department_key]?.name ?? c.department_key}`}>Remove</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="card">
                  <h2>Samskara moderators</h2>
                  <p>Moderators approve or reject student photos and videos, and create, edit, publish or remove Samskara events. Admins are always moderators.</p>
                  <form className="formgrid" style={{ marginTop: 14 }} onSubmit={addModerator}>
                    <label className="full"><span>Moderator&apos;s account email</span>
                      <input className="field" type="email" required value={modEmail} onChange={(e) => setModEmail(e.target.value)} placeholder="name@cusat.ac.in" />
                    </label>
                    <div className="full"><button className="btn primary" type="submit" disabled={busy === "mod"} aria-busy={busy === "mod"}>{busy === "mod" ? "Adding…" : "Add moderator"}</button></div>
                  </form>
                  {modMsg && <div style={{ marginTop: 12 }}><FormMessage kind={modMsg.kind}>{modMsg.text}</FormMessage></div>}
                  <h3 style={{ marginTop: 22 }}>Current moderators</h3>
                  {loading ? <p className="fine" role="status">Loading…</p> : moderators.length === 0 ? <EmptyState title="No Samskara moderators yet">Add the first one above.</EmptyState> : (
                    <ul className="list">
                      {moderators.map((m) => (
                        <li className="listitem" key={m.user_id}>
                          <span><strong>{m.email ?? m.user_id}</strong><br /><small>Added {new Date(m.created_at).toLocaleDateString("en-IN")}</small></span>
                          <button className="btn ghost" type="button" disabled={busy === `m-${m.user_id}`} onClick={() => void removeModerator(m)} aria-label={`Remove ${m.email ?? "moderator"}`}>Remove</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
        </div>
      </section>
    </PageShell>
  );
}
