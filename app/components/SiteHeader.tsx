"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  Accessibility, Bell, BookOpen, CircleUserRound, Droplets, GraduationCap, Home, LayoutDashboard, LifeBuoy,
  LogIn, Menu, Palette, Search, Sparkles, X, type LucideIcon,
} from "lucide-react";

type NavItem = { key: string; label: string; short: string; href: string; icon: LucideIcon };

const primary: NavItem[] = [
  { key: "home", label: "Home", short: "Home", href: "/", icon: Home },
  { key: "learn", label: "Learn", short: "Learn", href: "/resources", icon: BookOpen },
  { key: "ai", label: "Study AI", short: "AI", href: "/ai", icon: Sparkles },
  { key: "support", label: "Support", short: "Support", href: "/support", icon: LifeBuoy },
  { key: "scholarx", label: "Opportunities", short: "Explore", href: "/opportunities", icon: GraduationCap },
  { key: "profile", label: "Profile", short: "Profile", href: "/profile", icon: CircleUserRound },
];

const initiatives: NavItem[] = [
  { key: "aashraya", label: "Aashraya · Blood donation", short: "Aashraya", href: "/aashraya", icon: Droplets },
  { key: "sahayi", label: "Sahayi · Scribe support", short: "Sahayi", href: "/sahayi", icon: Accessibility },
  { key: "samskara", label: "Samskara · Culture", short: "Samskara", href: "/samskara", icon: Palette },
  { key: "updates", label: "Updates", short: "Updates", href: "/updates", icon: Bell },
];

export default function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const pathname = usePathname() ?? "/";
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));

  useEffect(() => {
    try {
      const supabase = createClient();
      supabase.auth.getSession().then(({ data }) => setSignedIn(Boolean(data.session))).catch(() => setSignedIn(false));
      const { data } = supabase.auth.onAuthStateChange((_event, session) => setSignedIn(Boolean(session)));
      return () => data.subscription.unsubscribe();
    } catch {
      setSignedIn(false);
    }
  }, []);

  useEffect(() => setOpen(false), [pathname]);

  // Escape closes the menu and returns focus to its button.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        menuButton.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const account = signedIn
    ? { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard }
    : { href: "/sign-in", label: "Sign in", icon: LogIn };
  const AccountIcon = account.icon;

  return (
    <header className="pro-header">
      <nav className="pro-nav" aria-label="Main navigation">
        <div className="pro-nav-inner shell">
          <a className="pro-brand" href="/" aria-label="SFI CUSAT Student Platform, home">
            <span className="pro-brand-mark">
              <img src="/logos/sfi-cusat.png" alt="" width={32} height={32} />
            </span>
            <span className="pro-brand-copy">
              <strong>SFI CUSAT</strong>
              <small>Student Platform</small>
            </span>
          </a>

          <div className="pro-nav-links desktop-links">
            {primary.map(({ key, label, href, icon: Icon }) => (
              <a key={key} href={href} className={key === "ai" ? "pro-ai-link" : ""} aria-current={isActive(href) ? "page" : undefined} title={label}>
                <Icon size={18} aria-hidden="true" /><span>{label}</span>
              </a>
            ))}
          </div>

          <div className="pro-nav-actions">
            <a className="pro-icon-button" href="/search" aria-label="Search the platform" title="Search">
              <Search size={19} aria-hidden="true" />
            </a>
            {signedIn !== null && (
              <a className="pro-signin desktop-sign" href={account.href}>
                <AccountIcon size={17} aria-hidden="true" />{account.label}
              </a>
            )}
            <button
              ref={menuButton}
              type="button"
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
              {primary.map(({ key, label, href, icon: Icon }) => (
                <a key={key} href={href} aria-current={isActive(href) ? "page" : undefined}>
                  <span><Icon size={19} aria-hidden="true" />{label}</span><span aria-hidden="true">›</span>
                </a>
              ))}
              <p className="pro-menu-group" id="menu-initiatives">Student initiatives</p>
              {initiatives.map(({ key, label, href, icon: Icon }) => (
                <a key={key} href={href} aria-current={isActive(href) ? "page" : undefined}>
                  <span><Icon size={19} aria-hidden="true" />{label}</span><span aria-hidden="true">›</span>
                </a>
              ))}
              {signedIn !== null && (
                <a href={account.href} aria-current={isActive(account.href) ? "page" : undefined}>
                  <span><AccountIcon size={19} aria-hidden="true" />{account.label}</span><span aria-hidden="true">›</span>
                </a>
              )}
            </div>
          </div>
        )}
      </nav>

      <nav className="pro-bottom-nav" aria-label="Quick navigation">
        {primary.slice(0, 5).map(({ key, short, href, icon: Icon }) => (
          <a key={key} href={href} className={key === "ai" ? "pro-bottom-ai" : ""} aria-current={isActive(href) ? "page" : undefined}>
            <Icon size={21} aria-hidden="true" />
            <small>{short}</small>
          </a>
        ))}
      </nav>
    </header>
  );
}
