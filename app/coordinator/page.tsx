import { redirect } from "next/navigation";
import PageShell from "../components/PageShell";
import { getViewer, readModerationAccess } from "@/lib/auth/viewer";
import { AREA_BY_ID } from "@/lib/moderation";
import { CUSAT_DEPARTMENT_BY_ID } from "@/lib/cusat-catalog";

type Workspace = { title: string; href: string; description: string; initiative?: string };

const COORDINATOR_ROLES = ["initiative_coordinator", "coordinator", "moderator", "super_admin", "admin"];

const WORKSPACES: Workspace[] = [
  { title: "Aashraya coordinator", href: "/aashraya/coordinator", description: "Blood requests, donor matching and camps.", initiative: "aashraya" },
  { title: "Sahayi coordinator", href: "/sahayi/coordinator", description: "Assistance requests, volunteer assignments and confirmations.", initiative: "sahayi" },
  { title: "Samskara operations", href: "/samskara/competitions", description: "Competitions, events, magazine and volunteers.", initiative: "samskara" },
  { title: "CBT examiner workspace", href: "/support/helpdesk/academic/cbt/examiner", description: "Add papers, questions and answer keys, then publish mock tests." },
  { title: "Helpdesk operations", href: "/support/helpdesk", description: "Review support tickets and update their status." },
  { title: "Moderation & operations", href: "/admin", description: "Resource, opportunity and grievance queues." },
];

export default async function CoordinatorHome() {
  const viewer = await getViewer();
  if (!viewer.userId) redirect("/sign-in?next=/coordinator");
  const grants = viewer.grants.filter((g) => COORDINATOR_ROLES.includes(g.name));
  const moderation = await readModerationAccess(viewer.supabase);
  const assignments = moderation?.assignments ?? [];
  if (grants.length === 0 && assignments.length === 0 && !moderation?.is_super_admin) redirect("/403");

  const isStaff = grants.some((g) => g.name === "moderator" || g.name === "super_admin" || g.name === "admin");
  const initiatives = new Set(grants.map((g) => g.initiative).filter(Boolean));
  // initiatives.size === 0 means the role has no initiative scope (production model).
  const visible = grants.length === 0 ? [] : isStaff
    ? WORKSPACES
    : WORKSPACES.filter((w) => w.initiative && (initiatives.size === 0 || initiatives.has(w.initiative)));

  // One card per assigned area, e.g. "Samskara" or "Academic Helpdesk: moderators · Computer Science".
  const areaCards = assignments.flatMap((a) => {
    const area = AREA_BY_ID[a.area_id];
    if (!area) return [];
    const dept = a.department_key ? CUSAT_DEPARTMENT_BY_ID[a.department_key]?.name ?? a.department_key : null;
    const href = a.department_key ? `/support/helpdesk/academic/departments/${a.department_key}` : area.href;
    return [{ key: `${a.area_id}-${a.department_key ?? ""}`, title: dept ? `${area.name} · ${dept}` : area.name, href, description: area.summary }];
  });

  const roleLabel = Array.from(new Set(grants.map((g) => g.name.replace(/_/g, " ")))).join(", ");

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <div className="eyebrow">Coordinator workspace</div>
          <h1>Your coordinator <em>tools.</em></h1>
          <p>Workspaces you can manage with your current role and area assignments. Access is checked against your account in the database, not just this menu.</p>
          <div className="chips">
            {roleLabel && <span className="chip">{roleLabel}</span>}
            {Array.from(initiatives).map((i) => <span className="chip" key={i}>{i}</span>)}
            {assignments.length > 0 && <span className="chip">{assignments.length} area assignment{assignments.length === 1 ? "" : "s"}</span>}
          </div>
          {moderation?.is_super_admin && <div className="actions"><a className="btn primary" href="/admin/moderators">Manage moderators</a></div>}
        </div>
      </section>
      <section className="section">
        <div className="shell">
          {areaCards.length > 0 && (
            <>
              <h2>Areas you moderate</h2>
              <div className="grid2" style={{ marginTop: 12, marginBottom: 28 }}>
                {areaCards.map((c) => <a className="card" href={c.href} key={c.key}><h3>{c.title}</h3><p>{c.description}</p></a>)}
              </div>
            </>
          )}
          {visible.length ? (
            <>
              {areaCards.length > 0 && <h2>Role workspaces</h2>}
              <div className="grid2" style={{ marginTop: areaCards.length ? 12 : 0 }}>
                {visible.map((w) => (
                  <a className="card" href={w.href} key={w.href}>
                    <h3>{w.title}</h3>
                    <p>{w.description}</p>
                  </a>
                ))}
              </div>
            </>
          ) : areaCards.length === 0 && !moderation?.is_super_admin ? (
            <div className="notice">Your role isn&apos;t linked to an initiative yet. Ask a super admin to set the initiative on your coordinator role.</div>
          ) : null}
        </div>
      </section>
    </PageShell>
  );
}
