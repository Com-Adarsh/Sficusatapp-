"use client";

import { useState, type FormEvent } from "react";
import { FormMessage } from "../../components/States";
import { requireBrowserUser } from "@/lib/supabase/require-user";
import { friendlyError } from "@/lib/supabase/errors";

export type TicketField = {
  name: string;
  label: string;
  type?: "text" | "url" | "textarea" | "select";
  required?: boolean;
  options?: [value: string, label: string][];
  placeholder?: string;
  full?: boolean;
  maxLength?: number;
};

type Props = {
  /** Fixed ticket category, or a field name whose value becomes the category. */
  category: string | { field: string };
  /** Field whose value is the ticket subject. */
  subjectField: string;
  subjectPrefix?: string;
  fields: TicketField[];
  submitLabel: string;
  note?: string;
};

/**
 * Creates a private helpdesk ticket (public.helpdesk_tickets). Community listing
 * suggestions use the same queue so a moderator verifies them before anything
 * is published. The student is taken to the ticket page to follow its status.
 */
export default function TicketForm({ category, subjectField, subjectPrefix, fields, submitLabel, note }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);
    const value = (name: string) => String(f.get(name) ?? "").trim();
    const session = await requireBrowserUser();
    if (!session) return;
    setBusy(true);
    const cat = typeof category === "string" ? category : value(category.field) || "general";
    const subject = `${subjectPrefix ? subjectPrefix + ": " : ""}${value(subjectField)}`.slice(0, 200);
    const description = fields
      .filter((field) => field.name !== subjectField && value(field.name))
      .map((field) => {
        const v = value(field.name);
        const shown = field.options?.find(([key]) => key === v)?.[1] ?? v;
        return `${field.label}: ${shown}`;
      })
      .join("\n") || value(subjectField);
    const ticketCode = `HD-${Date.now().toString(36).toUpperCase()}`;
    const { data, error } = await session.supabase
      .from("helpdesk_tickets")
      .insert({ ticket_code: ticketCode, requester_id: session.user.id, category: cat, subject, description })
      .select("id")
      .single();
    setBusy(false);
    if (error) return setError(friendlyError(error));
    window.location.href = `/support/helpdesk/${data.id}`;
  }

  return (
    <form className="polished-form" onSubmit={submit}>
      <div className="polished-grid">
        {fields.map((field) => (
          <label className={`polished-field${field.full || field.type === "textarea" ? " full" : ""}`} key={field.name}>
            <span>{field.label} {field.required && <b>*</b>}</span>
            {field.type === "textarea" ? <textarea name={field.name} rows={5} required={field.required} maxLength={field.maxLength ?? 4000} placeholder={field.placeholder} />
              : field.type === "select" ? <select name={field.name} required={field.required} defaultValue={field.options?.[0]?.[0]}>{field.options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              : <input name={field.name} type={field.type ?? "text"} required={field.required} maxLength={field.maxLength ?? 300} placeholder={field.placeholder} />}
          </label>
        ))}
      </div>
      {error && <FormMessage kind="error">{error}</FormMessage>}
      <div className="form-actions">
        <div className="form-note"><strong aria-hidden="true">✓</strong><span>{note ?? "You need to be signed in. You can follow the ticket's status after submitting."}</span></div>
        <button className="btn primary" disabled={busy} aria-busy={busy}>{busy ? "Submitting…" : submitLabel}</button>
      </div>
    </form>
  );
}
