"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Check, Circle } from "lucide-react";
import type { AcademicProfile } from "@/lib/hooks/use-academic-profile";
import { ProgressRing } from "./Progress";
import Celebrate from "./Celebrate";

const STEPS: { key: string; label: string; next: string; done: (p: AcademicProfile | null, signedIn: boolean) => boolean }[] = [
  { key: "account", label: "Signed in", next: "sign in", done: (_p, s) => s },
  { key: "department", label: "Department", next: "choose your department", done: (p) => Boolean(p?.departmentId) },
  { key: "programme", label: "Programme", next: "choose your programme", done: (p) => Boolean(p?.programme) },
  { key: "semester", label: "Semester", next: "add your semester", done: (p) => Boolean(p?.semester) },
  { key: "scheme", label: "Scheme", next: "add your scheme", done: (p) => Boolean(p?.scheme) },
];

const SEEN_KEY = "sfi.profileGoal.celebrated";

/**
 * Goal tracker for setting up the academic profile. Shows which steps are
 * done, and celebrates once (per browser) when the last one is completed.
 */
export default function ProfileGoal({ profile, signedIn, compact = false, allowCelebrate = true }: { profile: AcademicProfile | null; signedIn: boolean; compact?: boolean; allowCelebrate?: boolean }) {
  const done = STEPS.map((s) => s.done(profile, signedIn));
  const count = done.filter(Boolean).length;
  const pct = (count / STEPS.length) * 100;
  const complete = count === STEPS.length;
  const [celebrate, setCelebrate] = useState(false);

  useEffect(() => {
    if (!complete || !allowCelebrate) return;
    try {
      if (window.localStorage.getItem(SEEN_KEY)) return;
      window.localStorage.setItem(SEEN_KEY, "1");
    } catch { /* storage blocked: celebrate anyway, once per visit */ }
    setCelebrate(true);
  }, [complete, allowCelebrate]);

  const next = STEPS.find((_, i) => !done[i]);

  return (
    <section className="goal-card celebrate" aria-labelledby="goal-title">
      <div style={{ position: "relative" }}>
        <ProgressRing value={pct} label={`Academic profile ${count} of ${STEPS.length} steps complete`} />
        {celebrate && <Celebrate x="50%" y="50%" pieces={18} />}
      </div>
      <div>
        {compact ? <h2 id="goal-title" style={{ fontSize: "var(--text-xl)" }}>{complete ? (allowCelebrate ? "Profile complete" : "All steps filled in") : "Finish your academic profile"}</h2>
          : <h2 id="goal-title">{complete ? "Your profile is complete" : "Finish your academic profile"}</h2>}
        <p aria-live="polite">
          {complete
            ? (allowCelebrate ? "Resources and Study AI now start from your programme and semester." : "Save your profile to keep these details.")
            : `${count} of ${STEPS.length} done. ${next ? `Next: ${next.next}.` : ""}`}
        </p>
        <ul className="goal-steps">
          {STEPS.map((s, i) => (
            <li key={s.key} className={done[i] ? "done" : ""}>
              {done[i] ? <Check size={16} strokeWidth={3} aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />}
              {s.label}<span className="sr-only">{done[i] ? ", done" : ", to do"}</span>
            </li>
          ))}
        </ul>
        {!compact && !complete && (
          <div className="actions">
            <a className="btn primary" href={signedIn ? "/profile" : "/sign-in?next=/profile"}>
              {signedIn ? "Continue setup" : "Sign in to start"} <ArrowRight size={16} aria-hidden="true" />
            </a>
          </div>
        )}
      </div>
    </section>
  );
}
