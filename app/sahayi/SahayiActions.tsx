"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";

type Result = { error: { code?: string; message?: string } | null };

function useAction() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  async function run(task: () => PromiseLike<Result>, success: string) {
    setBusy(true);
    setMsg(null);
    const { error } = await task();
    setBusy(false);
    if (error) return setMsg({ kind: "err", text: friendlyError(error) });
    setMsg({ kind: "ok", text: success });
    setTimeout(() => window.location.reload(), 600);
  }
  const note = msg && <span className={`form-inline-msg ${msg.kind}`} role={msg.kind === "err" ? "alert" : "status"}>{msg.kind === "err" ? "! " : "✓ "}{msg.text}</span>;
  return { busy, run, note };
}

/** Volunteer accepts or declines a proposed assignment. */
export function VolunteerResponse({ assignmentId, requesterConfirmed }: { assignmentId: string; requesterConfirmed: boolean }) {
  const { busy, run, note } = useAction();
  const supabase = createClient();
  return <div className="actions">
    <button className="btn primary" disabled={busy} onClick={() => run(() => supabase.from("scribe_assignments").update({
      status: requesterConfirmed ? "confirmed" : "volunteer_confirmed",
      volunteer_confirmed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", assignmentId), "Accepted.")}>Accept</button>
    <button className="btn" disabled={busy} onClick={() => run(() => supabase.from("scribe_assignments").update({ status: "declined", updated_at: new Date().toISOString() }).eq("id", assignmentId), "Declined.")}>Decline</button>
    {note}
  </div>;
}

/** Coordinator approves or rejects a volunteer application. */
export function VolunteerReview({ volunteerId }: { volunteerId: string }) {
  const { busy, run, note } = useAction();
  const supabase = createClient();
  const set = (status: string) => () => run(() => supabase.from("scribe_volunteers").update({ status, updated_at: new Date().toISOString() }).eq("id", volunteerId), status === "approved" ? "Approved." : "Rejected.");
  return <div className="actions"><button className="btn primary" disabled={busy} onClick={set("approved")}>Approve</button><button className="btn" disabled={busy} onClick={set("rejected")}>Reject</button>{note}</div>;
}

/** Coordinator proposes an approved volunteer for a request. */
export function ProposeMatch({ requestId, volunteers }: { requestId: string; volunteers: { id: string; label: string }[] }) {
  const { busy, run, note } = useAction();
  const [volunteerId, setVolunteerId] = useState(volunteers[0]?.id ?? "");
  if (volunteers.length === 0) return <p className="fine">No approved volunteers to propose yet.</p>;
  return <div className="actions">
    <label className="sr-only" htmlFor={`v-${requestId}`}>Volunteer</label>
    <select id={`v-${requestId}`} className="field" style={{ width: "auto" }} value={volunteerId} onChange={(e) => setVolunteerId(e.target.value)}>{volunteers.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</select>
    <button className="btn primary" disabled={busy || !volunteerId} onClick={() => run(async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      const created = await supabase.from("scribe_assignments").insert({ request_id: requestId, volunteer_id: volunteerId, coordinator_id: user?.id ?? null });
      if (created.error) return created;
      return supabase.from("scribe_requests").update({ status: "matching", updated_at: new Date().toISOString() }).eq("id", requestId);
    }, "Match proposed.")}>Propose match</button>
    {note}
  </div>;
}

/** Coordinator completes a confirmed assignment and issues a verifiable certificate. */
export function CompleteAssignment({ assignmentId, requestId, recipientId }: { assignmentId: string; requestId: string; recipientId: string }) {
  const { busy, run, note } = useAction();
  return <div className="actions"><button className="btn primary" disabled={busy} onClick={() => run(async () => {
    const supabase = createClient();
    const code = `SAHAYI-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = new Date().toISOString();
    const steps = [
      () => supabase.from("scribe_assignments").update({ status: "completed", updated_at: now }).eq("id", assignmentId),
      () => supabase.from("scribe_requests").update({ status: "completed", updated_at: now }).eq("id", requestId),
      () => supabase.from("scribe_certificates").insert({ assignment_id: assignmentId, recipient_id: recipientId, certificate_code: code }),
      () => supabase.from("scribe_certificate_public").insert({ certificate_code: code, role_label: "Sahayi Scribe Volunteer", issued_at: now }),
    ];
    for (const step of steps) { const r = await step(); if (r.error) return r; }
    return { error: null };
  }, "Completed and certificate issued.")}>Mark completed and issue certificate</button>{note}</div>;
}
