"use client";
import FeatureIcon, { NoticeIcon } from "@/app/components/FeatureIcon";

import PageShell from "../../../components/PageShell";
import TicketForm from "../TicketForm";
import { useState } from "react";
import { CUSAT_DEPARTMENTS, CUSAT_PROGRAMMES } from "@/lib/cusat-catalog";

export default function Academic() {
  const [q, setQ] = useState("");
  const [showForm, setShowForm] = useState(false);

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
            <button className="btn" type="button" onClick={() => setShowForm((v) => !v)}>
              {showForm ? "Close form" : "Coordinator? Add your department →"}
            </button>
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

              return (
                <article className="card" key={department.id}>
                  <FeatureIcon name="academic" />
                  <h3>{department.name}</h3>
                  <p>
                    {programmeCount
                      ? `${programmeCount} CAT 2026 programme${programmeCount === 1 ? "" : "s"} in the academic catalogue.`
                      : "Department information can be published here after coordinator verification."}
                  </p>
                  <button className="btn" type="button" onClick={() => {
                    setShowForm(true);
                    setTimeout(() => {
                      document.getElementById("add-department")?.scrollIntoView();
                      const input = document.querySelector<HTMLInputElement>('#add-department input[name="department"]');
                      if (input) { input.value = department.name; input.focus(); }
                    }, 0);
                  }}>
                    Add / update department
                  </button>
                </article>
              );
            })}
          </div>

          <div className="notice" style={{ marginTop: 18 }}>
            <NoticeIcon kind="success" />
            <div>
              <strong>Official CAT 2026 academic catalogue</strong>
              <p>
                The department and programme selectors use the CUSAT CAT 2026
                admissions catalogue. Coordinator-submitted contacts and guidance
                still require moderation before publication.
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
                  <h2>Add your department</h2>
                  <p>
                    Department coordinators can submit useful academic information
                    for students. Every submission is reviewed before publication.
                  </p>
                </div>
              </div>

              <TicketForm category="department_listing" subjectField="department" subjectPrefix="Department information" submitLabel="Submit department" note="Only verified department information is published. Use an official CUSAT email wherever possible." fields={[
                { name: "department", label: "Department and programme", required: true, placeholder: "e.g. Department of Statistics, M.Sc. Statistics" },
                { name: "coordinator", label: "Coordinator name", required: true },
                { name: "designation", label: "Designation", placeholder: "e.g. Department Coordinator" },
                { name: "email", label: "Official email", required: true, placeholder: "name@cusat.ac.in" },
                { name: "office", label: "Office, block or phone" },
                { name: "webpage", label: "Official department webpage", type: "url" },
                { name: "guidance", label: "Student guidance", type: "textarea", placeholder: "Office hours, common contacts, procedures, links…" },
              ]} />
            </div>
          </div>
        </section>
      )}
    </PageShell>
  );
}
