"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { BookOpen, CircleUserRound, Home, LifeBuoy, Menu, Search, Sparkles, X, BriefcaseBusiness } from "lucide-react";

const primary = [
  ["home", "Home", "/"],
  ["learn", "Learn", "/resources"],
  ["ai", "Study AI", "/ai"],
  ["support", "Support", "/support"],
  ["scholarx", "Opportunities", "/opportunities"],
  ["profile", "Profile", "/profile"],
];

const icons: Record<string, React.ReactNode> = {
  home: <Home size={18} aria-hidden="true" />,
  learn: <BookOpen size={18} aria-hidden="true" />,
  ai: <Sparkles size={18} aria-hidden="true" />,
  support: <LifeBuoy size={18} aria-hidden="true" />,
  scholarx: <BriefcaseBusiness size={18} aria-hidden="true" />,
  profile: <CircleUserRound size={18} aria-hidden="true" />,
};

export default function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const pathname = usePathname() ?? "/";
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data }) => setSignedIn(Boolean(data.session)));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setSignedIn(Boolean(session)));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => setOpen(false), [pathname]);

  const account = signedIn ? { href: "/dashboard", label: "Dashboard" } : { href: "/sign-in", label: "Sign in" };

  return (
    <header className="pro-header">
      <nav className="pro-nav" aria-label="Main navigation">
        <div className="pro-nav-inner shell">
          <a className="pro-brand" href="/" aria-label="SFI CUSAT Digital Student Platform home">
            <span className="pro-brand-mark">
              <img src="/logos/sfi-cusat.png" alt="" width={33} height={33} />
            </span>
            <span className="pro-brand-copy">
              <strong>SFI CUSAT</strong>
              <small>Student Platform</small>
            </span>
          </a>

          <div className="pro-nav-links desktop-links">
            {primary.map(([key, label, href]) => (
              <a key={key} href={href} className={key === "ai" ? "pro-ai-link" : ""} aria-current={isActive(href) ? "page" : undefined}>
                {icons[key]}<span>{label}</span>
              </a>
            ))}
          </div>

          <div className="pro-nav-actions">
            <a className="pro-icon-button" href="/search" aria-label="Search">
              <Search size={19} aria-hidden="true" />
            </a>
            {signedIn !== null && <a className="pro-signin desktop-sign" href={account.href}>{account.label}</a>}
            <button
              className="pro-menu-button"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              aria-controls="mobile-menu"
              aria-label={open ? "Close menu" : "Open menu"}
            >
              {open ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
            </button>
          </div>
        </div>

        {open && (
          <div className="pro-mobile-menu" id="mobile-menu">
            <div className="shell">
              {primary.map(([key, label, href]) => (
                <a key={key} href={href} onClick={() => setOpen(false)} aria-current={isActive(href) ? "page" : undefined}>
                  <span>{icons[key]}{label}</span><span aria-hidden="true">›</span>
                </a>
              ))}
              <a href={account.href} onClick={() => setOpen(false)}>
                <span>{account.label}</span><span aria-hidden="true">›</span>
              </a>
            </div>
          </div>
        )}
      </nav>

      <nav className="pro-bottom-nav" aria-label="Mobile navigation">
        {primary.slice(0, 5).map(([key, label, href]) => (
          <a key={key} href={href} className={key === "ai" ? "pro-bottom-ai" : ""} aria-current={isActive(href) ? "page" : undefined}>
            <span aria-hidden="true">{icons[key]}</span>
            <small>{key === "scholarx" ? "Explore" : label.replace("Study AI", "AI")}</small>
          </a>
        ))}
      </nav>
    </header>
  );
}
