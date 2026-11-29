"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { ArrowRight, BookOpen, HeartHandshake, LifeBuoy, Rocket, type LucideIcon } from "lucide-react";
import FeatureIcon, { type FeatureName } from "./FeatureIcon";

type Action = { title: string; hint: string; href: string; icon: FeatureName };
type Intent = { id: string; label: string; icon: LucideIcon; actions: Action[] };

const INTENTS: Intent[] = [
  {
    id: "study", label: "Study", icon: BookOpen, actions: [
      { title: "Find notes and PYQs", hint: "By programme and semester", href: "/resources/browse", icon: "notes" },
      { title: "Ask Study AI", hint: "Step-by-step explanations", href: "/ai", icon: "ai" },
      { title: "Practise for CAT", hint: "Timed mock tests", href: "/support/helpdesk/academic/cbt", icon: "schedule" },
    ],
  },
  {
    id: "help", label: "Get help", icon: LifeBuoy, actions: [
      { title: "Open a helpdesk ticket", hint: "Private, tracked to a reply", href: "/support/helpdesk", icon: "helpdesk" },
      { title: "Raise a grievance", hint: "Formal, with a status timeline", href: "/support/grievance", icon: "grievance" },
      { title: "Request a scribe", hint: "Exam accessibility support", href: "/sahayi/request", icon: "scribe" },
    ],
  },
  {
    id: "grow", label: "Grow", icon: Rocket, actions: [
      { title: "Scholarships", hint: "Money for your studies", href: "/scholarships", icon: "scholarship" },
      { title: "Internships", hint: "Research and industry", href: "/opportunities/browse?category=internship", icon: "internship" },
      { title: "Samskara events", hint: "Culture, competitions, magazine", href: "/samskara", icon: "culture" },
    ],
  },
  {
    id: "give", label: "Give back", icon: HeartHandshake, actions: [
      { title: "Become a blood donor", hint: "Join the Aashraya network", href: "/aashraya/donor", icon: "donor" },
      { title: "Volunteer as a scribe", hint: "Help a classmate in exams", href: "/sahayi/volunteer", icon: "volunteer" },
      { title: "Share your notes", hint: "Upload for moderator review", href: "/resources/upload", icon: "upload" },
    ],
  },
];

/** "What do you need today?" — ARIA tabs with arrow-key navigation. */
export default function IntentTabs() {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const base = useId();

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const last = INTENTS.length - 1;
    let next = active;
    if (e.key === "ArrowRight") next = active === last ? 0 : active + 1;
    else if (e.key === "ArrowLeft") next = active === 0 ? last : active - 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = last;
    else return;
    e.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  }

  const intent = INTENTS[active];
  return (
    <div className="intent-tabs">
      <div className="tabs-list" role="tablist" aria-label="What do you need today?" onKeyDown={onKey}>
        {INTENTS.map((item, i) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              ref={(el) => { tabs.current[i] = el; }}
              type="button"
              role="tab"
              id={`${base}-tab-${item.id}`}
              aria-selected={i === active}
              aria-controls={`${base}-panel`}
              tabIndex={i === active ? 0 : -1}
              onClick={() => setActive(i)}
            >
              <Icon size={17} aria-hidden="true" />{item.label}
            </button>
          );
        })}
      </div>
      <div className="tab-panel intent-panel" role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-tab-${intent.id}`} key={intent.id}>
        {intent.actions.map((a) => (
          <a className="intent-action" href={a.href} key={a.href}>
            <FeatureIcon name={a.icon} size={20} />
            <span><strong>{a.title}</strong><small>{a.hint}</small></span>
            <ArrowRight size={18} aria-hidden="true" />
          </a>
        ))}
      </div>
    </div>
  );
}
