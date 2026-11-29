"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";

/** Lets a signed-in student flag a wrong or unclear question for the SFI academic team. */
export default function ReportQuestion({ questionId, label }: { questionId: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");

  useEffect(() => { setOpen(false); setReason(""); setState("idle"); setMessage(""); }, [questionId]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      setState("error");
      setMessage("Sign in to report a question, so the team can follow up with you.");
      return;
    }
    const { error } = await supabase.from("cbt_question_reports").insert({ question_id: questionId, reason: reason.trim() });
    if (error) { setState("error"); setMessage(friendlyError(error)); return; }
    setState("sent");
  }

  if (state === "sent") return <p className="cbtx-report-done" role="status">Thanks. The academic team will check {label}.</p>;

  return (
    <div className="cbtx-report">
      {!open ? (
        <button type="button" className="cbtx-link" onClick={() => setOpen(true)}>Report a problem with this question</button>
      ) : (
        <form onSubmit={send}>
          <label htmlFor={`report-${questionId}`}>What is wrong with {label}?</label>
          <textarea
            id={`report-${questionId}`} className="field" rows={2} maxLength={500} minLength={3} required value={reason}
            onChange={(e) => setReason(e.target.value)} placeholder="e.g. Option C should be 7.5 × 10³ K, or the figure is missing"
          />
          <div className="cbtx-report-actions">
            <button className="btn" type="submit" disabled={state === "sending" || reason.trim().length < 3}>{state === "sending" ? "Sending…" : "Send report"}</button>
            <button className="cbtx-link" type="button" onClick={() => setOpen(false)}>Cancel</button>
          </div>
          {state === "error" && <p className="cbtx-error-text" role="alert">{message} {message.startsWith("Sign in") && <a className="text-link" href={`/sign-in?next=${encodeURIComponent(typeof window !== "undefined" ? window.location.pathname : "/")}`}>Sign in</a>}</p>}
        </form>
      )}
    </div>
  );
}
