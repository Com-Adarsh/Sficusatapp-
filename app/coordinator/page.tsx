import { redirect } from "next/navigation";
import PageShell from "../components/PageShell";
import { createServerClient } from "@/lib/supabase/server";

type Workspace = { title: string; href: string; description: string; initiative?: string };

const COORDINATOR_ROLES = ["initiative_coordinator", "moderator", "super_admin"];

const WORKSPACES: Workspace[] = [
  { title: "Aashraya coordinator", href: "/aashraya/coordinator", description: "Blood requests, donor matching and camps.", initiative: "aashraya" },
  { title: "Sahayi coordinator", href: "/sahayi/coordinator", description: "Assistance requests, volunteer assignments and confirmations.", initiative: "sahayi" },
  { title: "Samskara operations", href: "/samskara/competitions", description: "Competitions, events, magazine and volunteers.", initiative: "samskara" },
  { title: "CBT tests", href: "/support/helpdesk/academic/cbt/coordinator", description: "Create, publish and review mock tests." },
  { title: "Helpdesk operations", href: "/support/helpdesk", description: "Review support tickets and update their status." },
  { title: "Moderation & operations", href: "/admin", description: "Resource, opportunity and grievance queues." },
];

export default async function CoordinatorHome() {
  const supabase = await createServerClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/sign-in?next=/coordinator");

  // RLS only lets a user read their own role rows, so this is scoped to the viewer.
  const { data: rows } = await supabase
    .from("user_roles")
    .select("initiative, roles(name)")
    .eq("user_id", auth.claims.sub);

  const grants = (rows ?? []).flatMap((row) => {
    const roles = row.roles as { name: string } | { name: string }[] | null;
    const names = Array.isArray(roles) ? roles.map((r) => r.name) : roles ? [roles.name] : [];
    return names.map((name) => ({ name, initiative: row.initiative as string | null }));
  }).filter((g) => COORDINATOR_ROLES.includes(g.name));

  if (grants.length === 0) redirect("/403");

  const isStaff = grants.some((g) => g.name === "moderator" || g.name === "super_admin");
  const initiatives = new Set(grants.map((g) => g.initiative).filter(Boolean));
  const visible = isStaff
    ? WORKSPACES
    : WORKSPACES.filter((w) => w.initiative && (initiatives.size === 0 || initiatives.has(w.initiative)));

  const roleLabel = Array.from(new Set(grants.map((g) => g.name.replace(/_/g, " ")))).join(", ");

  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <div className="eyebrow">Coordinator workspace</div>
          <h1>Your coordinator <em>tools.</em></h1>
          <p>Workspaces you can manage with your current role. Access is checked against your account&apos;s roles, not just this menu.</p>
          <div className="chips"><span className="chip">{roleLabel}</span>{Array.from(initiatives).map((i) => <span className="chip" key={i}>{i}</span>)}</div>
        </div>
      </section>
      <section className="section">
        <div className="shell">
          {visible.length ? (
            <div className="grid2">
              {visible.map((w) => (
                <a className="card" href={w.href} key={w.href}>
                  <h3>{w.title}</h3>
                  <p>{w.description}</p>
                </a>
              ))}
            </div>
          ) : (
            <div className="notice">Your role isn&apos;t linked to an initiative yet. Ask a super admin to set the initiative on your coordinator role.</div>
          )}
        </div>
      </section>
    </PageShell>
  );
}
