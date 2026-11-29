import { CBT_BASE } from "@/lib/cbt";
import type { ExaminerAccess } from "./useExaminer";

/** Message shown instead of the workspace when the viewer cannot use it. */
export default function ExaminerGate({ access, path }: { access: ExaminerAccess; path: string }) {
  if (access.state === "loading") return <p className="cbtx-muted" role="status">Checking your access…</p>;
  if (access.state === "signed-out") {
    return (
      <div className="notice"><div>
        <strong>Sign in to use the examiner workspace</strong>
        <p>Examiners add papers, questions and answer keys here after signing in.</p>
        <p style={{ marginTop: 12 }}><a className="btn primary" href={`/sign-in?next=${encodeURIComponent(path)}`}>Sign in</a></p>
      </div></div>
    );
  }
  if (access.state === "not-set-up") {
    return <div className="empty" role="status"><strong>The examiner workspace is not set up yet</strong><p>Run migration 0016_cbt_examiner.sql on the database to turn it on.</p></div>;
  }
  return (
    <div className="notice"><div>
      <strong>You are not an examiner yet</strong>
      <p>Ask the SFI CUSAT unit to have a superadmin assign the account you signed in with to CBT mock tests. Until then you can still <a className="text-link" href={CBT_BASE}>take the mock tests</a>.</p>
    </div></div>
  );
}
