import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, Inbox, TriangleAlert } from "lucide-react";
import Celebrate from "./Celebrate";

/** Shown when a live query succeeds but returns nothing. */
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty" role="status">
      <span className="icon tone-ink" aria-hidden="true" style={{ margin: "0 auto 12px" }}><Inbox size={22} /></span>
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action && <div className="actions" style={{ justifyContent: "center", marginTop: 14 }}>{action}</div>}
    </div>
  );
}

/** Shown when a live query fails. Never falls back to sample data. */
export function ErrorState({ title = "This section could not load", children }: { title?: string; children?: ReactNode }) {
  return (
    <div className="empty state-error" role="alert">
      <span className="icon tone-red" aria-hidden="true" style={{ margin: "0 auto 12px" }}><TriangleAlert size={22} /></span>
      <strong>{title}</strong>
      <p>{children ?? "The live data source did not respond. Please refresh or try again shortly."}</p>
    </div>
  );
}

/** Inline result message for forms. Uses text plus an icon, not colour alone. */
export function FormMessage({ kind, children }: { kind: "success" | "error"; children: ReactNode }) {
  return (
    <div className={`form-message form-message-${kind}`} role={kind === "error" ? "alert" : "status"}>
      <span aria-hidden="true">{kind === "error" ? <CircleAlert size={18} /> : <CircleCheck size={18} />}</span>
      {kind === "success" && <Celebrate x="30px" y="30px" />}
      <div>{children}</div>
    </div>
  );
}

export function StatusChip({ status }: { status: string }) {
  return <span className="status">{status.replace(/_/g, " ")}</span>;
}

export const formatDate = (value: string | null | undefined, withTime = false) =>
  value
    ? new Date(value).toLocaleString("en-IN", withTime
        ? { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }
        : { dateStyle: "medium", timeZone: "Asia/Kolkata" })
    : "Date to be announced";
