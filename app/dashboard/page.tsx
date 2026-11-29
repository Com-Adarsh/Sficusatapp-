"use client";

import PageShell from "../components/PageShell";
import FeatureIcon, { type FeatureName } from "../components/FeatureIcon";
import ProfileGoal from "../components/ProfileGoal";
import { useAcademicProfile } from "@/lib/hooks/use-academic-profile";
import { ArrowRight, CircleAlert, LogIn, Sparkles, UserRound } from "lucide-react";

const actions: [title: string, hint: string, href: string, icon: FeatureName, tone: string][] = [
  ["Ask Study AI", "Explain a topic", "/ai", "ai", "violet"],
  ["Find notes", "Notes and PYQs", "/resources", "notes", "indigo"],
  ["Opportunities", "Closing soon", "/opportunities", "opportunities", "amber"],
  ["My attendance", "Classes and absences", "/attendance", "schedule", "indigo"],
  ["Academic helpdesk", "Departments and CBT", "/support/helpdesk/academic", "academic", "teal"],
  ["My blood requests", "Aashraya status", "/aashraya/request/status", "track", "red"],
  ["Scribe assignments", "Sahayi volunteers", "/sahayi/assignments", "volunteer", "sky"],
  ["Notifications", "Replies and updates", "/notifications", "updates", "coral"],
  ["Samskara", "Events and results", "/samskara", "culture", "magenta"],
];

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default function Dashboard() {
  const state = useAcademicProfile();
  const profile = state.status === "ready" ? state.profile : null;
  const academicLabel = profile?.programme
    ? profile.programme + (profile.semester ? " · Semester " + profile.semester : "")
    : "Academic profile not set yet";
  const firstName = profile?.fullName?.split(" ")[0];

  return (
    <PageShell>
      <section className="pro-dashboard-hero">
        <div className="shell">
          <div className="pro-dashboard-top">
            <div>
              <span className="pro-kicker"><span className="pro-status-dot" aria-hidden="true" /> Student dashboard</span>
              <h1 suppressHydrationWarning>{firstName ? <>{greeting()}, <em>{firstName}.</em></> : <>Your student <em>workspace.</em></>}</h1>
              <p>{profile?.programme ? academicLabel : "Everything you use most, in one place."}</p>
            </div>
            <a className="pro-avatar pro-avatar-large" href="/profile" aria-label="Open your profile"><UserRound size={22} aria-hidden="true" /></a>
          </div>
          {state.status === "signed-out" && (
            <a className="pro-profile-prompt" href="/sign-in?next=/dashboard">
              <span className="pro-prompt-icon" aria-hidden="true"><LogIn size={19} /></span>
              <span><strong>Sign in to personalise your dashboard</strong><small>Your profile, requests and notifications appear here once you sign in.</small></span>
              <ArrowRight size={17} aria-hidden="true" />
            </a>
          )}
          {state.status === "unavailable" && (
            <div className="pro-profile-prompt" role="status">
              <span className="pro-prompt-icon" aria-hidden="true"><CircleAlert size={19} /></span>
              <span><strong>Your academic profile could not be loaded</strong><small>{state.message} Everything else on the platform still works.</small></span>
            </div>
          )}
        </div>
      </section>

      <div className="shell pro-main pro-dashboard-main">
        {state.status === "loading" ? (
          <div className="goal-card skeleton" aria-busy="true" aria-label="Loading your profile progress"><span className="skeleton-ring" /><span className="skeleton-lines"><i /><i /><i /></span></div>
        ) : state.status === "ready" && (
          <ProfileGoal profile={profile} signedIn />
        )}

        <section className="pro-section" aria-labelledby="quick-heading">
          <div className="pro-section-head"><h2 id="quick-heading">Jump back in</h2></div>
          <div className="pro-action-grid">
            {actions.map(([title, hint, href, icon, tone]) => (
              <a href={href} key={href} className={`pro-action-card tone-${tone}`}>
                <FeatureIcon name={icon} size={20} className="pro-action-icon" />
                <span><strong>{title}</strong><small>{hint}</small></span>
                <ArrowRight size={16} aria-hidden="true" />
              </a>
            ))}
          </div>
        </section>

        <section className="pro-section" aria-labelledby="academic-heading">
          <div className="pro-section-head"><h2 id="academic-heading">Your academic snapshot</h2><a href="/profile">Edit profile <ArrowRight size={15} aria-hidden="true" /></a></div>
          <div className="pro-academic-grid">
            <div className="pro-academic-main">
              <div className="pro-academic-badge">Academic profile</div>
              <h3>{academicLabel}</h3>
              <p>{profile?.departmentId ? "Resources and Study AI use this to show what fits your course first." : "Add your department, programme, semester and scheme so resources and Study AI start from your course."}</p>
              <div className="pro-meta-row">
                <span><b>{profile?.semester ?? "—"}</b>Semester</span>
                <span><b>{profile?.year ?? "—"}</b>Year</span>
                <span><b>{profile?.scheme ?? "—"}</b>Scheme</span>
              </div>
            </div>
            <div className="pro-academic-side">
              <span className="pro-side-icon" aria-hidden="true"><Sparkles size={20} /></span>
              <strong>Study AI</strong>
              <p>Ask questions with your programme and semester as context.</p>
              <a href="/ai">Open the assistant <ArrowRight size={15} aria-hidden="true" /></a>
            </div>
          </div>
        </section>
      </div>
    </PageShell>
  );
}
