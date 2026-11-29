import {
  Accessibility, Award, BadgeCheck, BedDouble, Bell, BookOpen, BookOpenText, BriefcaseBusiness, CalendarDays,
  CircleAlert, CircleCheck, ClipboardCheck, Clock, Coffee, Copyright, Droplets, FileText, FileUp, Flag,
  GraduationCap, HandCoins, HandHeart, HandHelping, Images, Info, LayoutDashboard, LifeBuoy, Megaphone,
  MessageSquareWarning, Newspaper, Palette, Rocket, Route, School, ScrollText, Search, ShieldCheck, Sparkles,
  Tent, Trophy, UserRound, Users, UsersRound, type LucideIcon,
} from "lucide-react";

/**
 * One icon per platform feature, so the same idea always looks the same
 * everywhere (home, hubs, search, notices). Each feature also owns a tone
 * that colours its tile; see `.tone-*` in styles/tokens.css.
 */
export const FEATURES = {
  // Learn (indigo)
  learn: [BookOpen, "indigo"],
  notes: [BookOpenText, "indigo"],
  papers: [FileText, "indigo"],
  syllabus: [ScrollText, "indigo"],
  academic: [School, "indigo"],
  upload: [FileUp, "indigo"],
  // Study AI (violet)
  ai: [Sparkles, "violet"],
  // Opportunities / ScholarX (amber)
  scholarship: [HandCoins, "amber"],
  internship: [Rocket, "amber"],
  job: [BriefcaseBusiness, "amber"],
  fellowship: [Award, "amber"],
  opportunities: [GraduationCap, "amber"],
  // Support (teal)
  support: [LifeBuoy, "teal"],
  grievance: [MessageSquareWarning, "teal"],
  helpdesk: [HandHelping, "teal"],
  issues: [Megaphone, "teal"],
  interventions: [Route, "teal"],
  hostel: [BedDouble, "teal"],
  spots: [Coffee, "teal"],
  // Aashraya blood donation (red)
  blood: [Droplets, "red"],
  track: [ClipboardCheck, "red"],
  donor: [HandHeart, "red"],
  camp: [Tent, "red"],
  // Sahayi accessibility (sky)
  scribe: [Accessibility, "sky"],
  volunteer: [UsersRound, "sky"],
  // Samskara culture (magenta)
  culture: [Palette, "magenta"],
  events: [CalendarDays, "magenta"],
  competitions: [Trophy, "magenta"],
  magazine: [Newspaper, "magenta"],
  gallery: [Images, "magenta"],
  team: [Users, "magenta"],
  // Account + general (ink)
  dashboard: [LayoutDashboard, "ink"],
  profile: [UserRound, "ink"],
  search: [Search, "ink"],
  updates: [Bell, "coral"],
  verified: [BadgeCheck, "teal"],
  schedule: [Clock, "indigo"],
  // Notices
  alert: [CircleAlert, "red"],
  success: [CircleCheck, "teal"],
  info: [Info, "sky"],
  privacy: [ShieldCheck, "teal"],
  copyright: [Copyright, "amber"],
  results: [Trophy, "amber"],
  takedown: [Flag, "red"],
} satisfies Record<string, [LucideIcon, string]>;

export type FeatureName = keyof typeof FEATURES;

/** Coloured icon tile. Decorative: the text beside it carries the meaning. */
export default function FeatureIcon({ name, size = 22, className = "icon" }: { name: FeatureName; size?: number; className?: string }) {
  const [Icon, tone] = FEATURES[name];
  return (
    <span className={`${className} tone-${tone}`} aria-hidden="true">
      <Icon size={size} strokeWidth={2.1} />
    </span>
  );
}

/** Icon for a notice box, replacing the old text glyphs (!, ✓, i). */
export function NoticeIcon({ kind = "alert" }: { kind?: "alert" | "success" | "info" | "privacy" | "copyright" | "results" | "takedown" }) {
  return <FeatureIcon name={kind} size={20} />;
}
