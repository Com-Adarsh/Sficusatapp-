import { redirect } from "next/navigation";
import PageShell from "@/app/components/PageShell";
import { NoticeIcon } from "@/app/components/FeatureIcon";
import { getViewer } from "@/lib/auth/viewer";
import { MODERATION_NOT_SET_UP } from "@/lib/moderation";
import ModeratorManager from "./ModeratorManager";

export const dynamic = "force-dynamic";

const PATH = "/admin/moderators";

/**
 * Superadmin-only. The page is gated on the server, and every function it
 * calls (admin_* in migration 0020) checks for a superadmin again.
 */
export default async function ModeratorsPage() {
  const viewer = await getViewer();
  if (!viewer.userId) redirect(`/sign-in?next=${encodeURIComponent(PATH)}`);
  const { data, error } = await viewer.supabase.rpc("is_super_admin");
  const state = error ? "not-set-up" : data === true ? "ok" : "denied";

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <a className="back" href="/admin">← Operations workspace</a>
          <div className="eyebrow" style={{ marginTop: 14 }}>Superadmin · Access</div>
          <h1>Moderators by <em>area.</em></h1>
          <p>Choose who moderates each part of the app. A moderator only gets the area you assign, and removing an assignment takes that access away straight away.</p>
        </div>
      </section>
      <section className="section">
        <div className="shell">
          {state === "ok" ? <ModeratorManager currentUserId={viewer.userId} />
            : state === "not-set-up" ? (
              <div className="notice"><NoticeIcon kind="info" /><div><strong>Not switched on yet</strong><p>{MODERATION_NOT_SET_UP}</p></div></div>
            ) : (
              <div className="notice" role="alert"><NoticeIcon kind="privacy" /><div>
                <strong>Only superadmins can manage moderators</strong>
                <p>Your account is not a superadmin, so you can&apos;t view or change moderator assignments. Superadmin access is set by the project owner in the database; it can&apos;t be requested or granted from the app.</p>
                <div className="actions"><a className="btn" href="/dashboard">Go to your dashboard</a></div>
              </div></div>
            )}
        </div>
      </section>
    </PageShell>
  );
}
