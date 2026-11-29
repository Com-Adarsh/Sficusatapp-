"use client";
import FeatureIcon, { NoticeIcon } from "@/app/components/FeatureIcon";

import PageShell from "../../../components/PageShell";
import TicketForm from "../TicketForm";
import { ErrorState } from "../../../components/States";
import { useEffect, useState } from "react";
import { CUSAT_DEPARTMENTS, CUSAT_PROGRAMMES } from "@/lib/cusat-catalog";
import { createClient } from "@/lib/supabase/client";
import { isSchemaMissing } from "@/lib/supabase/errors";
import { useAppAccess } from "@/lib/hooks/use-app-access";

type InfoSummary = { department_key: string; coordinator_name: string | null; updated_at: string };

export default function Academic() {
  const [q, setQ] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [info, setInfo] = useState<Record<string, InfoSummary>>({});
  const [infoState, setInfoState] = useState<"loading" | "ready" | "error" | "not-set-up">("loading");
  const access = useAppAccess();

  // Links to #add-department (from a department page) open the access request form.
  useEffect(() => {
    if (window.location.hash === "#add-department") {
      setShowForm(true);
      setTimeout(() => document.getElementById("add-department")?.scrollIntoView(), 0);
    }
  }, []);

  useEffect(() => {
    createClient().from("academic_department_info").select("department_key,coordinator_name,updated_at").then(({ data, error }) => {
      if (error) return setInfoState(isSchemaMissing(error) ? "not-set-up" : "error");
      setInfo(Object.fromEntries((data ?? []).map((r) => [r.department_key, r as InfoSummary])));
      setInfoState("ready");
    });
  }, []);

  const rows = CUSAT_DEPARTMENTS.filter((department) =>
    department.name.toLowerCase().includes(q.toLowerCase()),
  );

  return (
    <PageShell>
      <section className="hero compact form-hero">
        <div className="shell">
          <div className="eyebrow">Academic Helpdesk</div>
          <h1>Find your <em>department.</em></h1>
          <p>
            Find department-level academic information, coordinator contacts,
            programme guidance and student support in one place.
          </p>
          <div className="actions">
            <a className="btn primary" href="/support/helpdesk/academic/cbt">
              Open CBT Examination Platform →
            </a>
            <a className="btn" href="/attendance">My attendance</a>
            {access.isSuperAdmin && <a className="btn" href="/admin/moderators">Manage coordinators and moderators</a>}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="shell">
          <div className="academic-cbt-card">
            <div>
              <span className="cbt-kicker">CBT · COMPUTER-BASED TESTING</span>
              <h2>CUSAT CAT mock tests, <em>free.</em></h2>
              <p>
                Timed computer-based mock exams and practice sessions in the CUSAT CAT
                pattern: Physics, Chemistry and Mathematics with +4 / −1 marking,
                instant solutions and score tracking.
              </p>
              <div className="cbt-pills">
                <span>Timed mock exams</span><span>Question palette</span><span>Pause & resume</span>
                <span>Practice with solutions</span><span>Subject-wise analysis</span>
              </div>
            </div>
            <div className="cbt-card-actions">
              <a className="btn primary" href="/support/helpdesk/academic/cbt">
                Take a mock test
              </a>
              <a className="btn" href="/support/helpdesk/academic/cbt/history">
                My results
              </a>
              <a className="btn" href="/support/helpdesk/academic/cbt/examiner">
                Examiner workspace
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="shell">
          <div className="searchbox">
            <input
              className="field"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search CUSAT department…"
            />
            <span className="chip">{rows.length} departments</span>
          </div>

          <div className="grid3" style={{ marginTop: 18 }}>
            {rows.map((department) => {
              const programmeCount = CUSAT_PROGRAMMES.filter(
                (programme) => programme.departmentId === department.id,
              ).length;

              const entry = info[department.id];
              const mine = access.isAdmin || access.departments.includes(department.id) || access.moderatedDepartments.includes(department.id);

              return (
                <article className="card" key={department.id}>
                  <FeatureIcon name="academic" />
                  <h3>{department.name}</h3>
                  <p>
                    {programmeCount
                      ? `${programmeCount} CAT 2026 programme${programmeCount === 1 ? "" : "s"} in the academic catalogue.`
                      : "Programme details are in the official CUSAT catalogue."}
                  </p>
                  <div className="chips">
                    {infoState === "loading" ? <span className="chip">Checking…</span>
                      : entry ? <span className="chip chip-verified">Coordinator info added</span>
                      : <span className="chip">No coordinator info yet</span>}
                    {access.departments.includes(department.id) && <span className="chip chip-active">You coordinate this</span>}
                    {access.moderatedDepartments.includes(department.id) && <span className="chip chip-active">You moderate this</span>}
                  </div>
                  <div className="actions">
                    <a className="btn" href={`/support/helpdesk/academic/departments/${department.id}`}>
                      {mine ? (entry ? "View / edit" : "Add department info") : "View department"}
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
          {infoState === "error" && <div style={{ marginTop: 18 }}><ErrorState title="Department information could not load">The department list still works. Please refresh to see coordinator details.</ErrorState></div>}

          <div className="notice" style={{ marginTop: 18 }}>
            <NoticeIcon kind="success" />
            <div>
              <strong>Who can edit department pages</strong>
              <p>
                Each department page is written by the coordinator a superadmin has
                assigned to that department. Everyone can read it, but only that
                coordinator, that department's Academic Helpdesk moderators, or an admin can add or change it.
              </p>
              <p>
                Are you a department coordinator without access yet?{" "}
                <button className="text-link" type="button" style={{ background: "none", border: 0, padding: 0, font: "inherit", cursor: "pointer" }} onClick={() => {
                  setShowForm(true);
                  setTimeout(() => document.getElementById("add-department")?.scrollIntoView(), 0);
                }}>Request coordinator access</button>.
              </p>
            </div>
          </div>
        </div>
      </section>

      {showForm && (
        <section className="form-section" id="add-department">
          <div className="shell">
            <div className="form-card">
              <div className="form-card-head">
                <FeatureIcon name="academic" className="form-card-icon" />
                <div>
                  <small>Department coordinator</small>
                  <h2>Request coordinator access</h2>
                  <p>
                    Tell the SFI CUSAT team which department you coordinate. An
                    superadmin verifies you and assigns you to that department, then
                    you can edit its page directly.
                  </p>
                </div>
              </div>

              <TicketForm category="department_listing" subjectField="department" subjectPrefix="Coordinator access request" submitLabel="Request access" note="Sign in with the account you will use to edit the page. Use an official CUSAT email wherever possible." fields={[
                { name: "department", label: "Department", required: true, type: "select", options: CUSAT_DEPARTMENTS.map((d) => [d.name, d.name] as [string, string]) },
                { name: "coordinator", label: "Your name", required: true },
                { name: "designation", label: "Designation", placeholder: "e.g. Department Coordinator" },
                { name: "email", label: "Official email", required: true, placeholder: "name@cusat.ac.in" },
                { name: "guidance", label: "Anything the admin should know", type: "textarea", placeholder: "How the team can verify you…" },
              ]} />
            </div>
          </div>
        </section>
      )}
    </PageShell>
  );
}
