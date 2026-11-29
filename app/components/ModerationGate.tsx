import { NoticeIcon } from "@/app/components/FeatureIcon";
import { MODERATION_NOT_SET_UP } from "@/lib/moderation";

type Props = {
  state: "loading" | "signed-out" | "not-set-up" | "ready";
  allowed: boolean;
  /** e.g. "study resources" */
  areaLabel: string;
  path: string;
  /** Where people without access can still go. */
  fallback?: { href: string; label: string };
};

/**
 * Shown instead of a moderation queue when the viewer can't use it. Purely
 * informative: the database refuses the same reads and writes on its own.
 */
export default function ModerationGate({ state, allowed, areaLabel, path, fallback }: Props) {
  if (state === "loading") return <p className="fine" role="status">Checking your access…</p>;
  if (state === "signed-out") {
    return <div className="notice"><NoticeIcon kind="info" /><div><strong>Sign in to moderate</strong><p><a className="text-link" href={`/sign-in?next=${encodeURIComponent(path)}`}>Sign in</a> with the account a superadmin assigned to {areaLabel}.</p></div></div>;
  }
  if (state === "not-set-up") {
    return <div className="notice"><NoticeIcon kind="info" /><div><strong>Not switched on yet</strong><p>{MODERATION_NOT_SET_UP}</p></div></div>;
  }
  if (!allowed) {
    return (
      <div className="notice" role="alert"><NoticeIcon kind="privacy" /><div>
        <strong>You don&apos;t moderate {areaLabel}</strong>
        <p>Only moderators a superadmin has assigned to {areaLabel} can use this page. Moderating another area does not include this one. Ask the SFI CUSAT unit if you need access.</p>
        {fallback && <div className="actions"><a className="btn" href={fallback.href}>{fallback.label}</a></div>}
      </div></div>
    );
  }
  return null;
}
