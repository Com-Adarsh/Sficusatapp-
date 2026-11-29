"use client";
import { SuccessMark } from "@/app/components/Celebrate";
import FeatureIcon from "@/app/components/FeatureIcon";
import PageShell from "../../components/PageShell"; import ModuleLogo from "../../components/ModuleLogo";
import { FormMessage } from "../../components/States";
import { useState, type FormEvent } from "react";
import { requireBrowserUser } from "@/lib/supabase/require-user";
import { friendlyError } from "@/lib/supabase/errors";

export default function Volunteers() {
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);
    const session = await requireBrowserUser();
    if (!session) return;
    setBusy(true);
    const skills = String(f.get("skills") ?? "").trim();
    const availability = [String(f.get("availability") ?? "").trim(), skills && `Skills: ${skills}`].filter(Boolean).join(" · ");
    const { error } = await session.supabase.from("volunteer_signups").insert({ user_id: session.user.id, area: String(f.get("area")), availability: availability || null });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    setDone(true);
  }

  return <PageShell><section className="hero compact form-hero"><div className="shell">
    <div className="module-brand-row"><ModuleLogo type="samskara" size="md" /><div className="eyebrow">Samskara · Volunteers</div></div><h1>Be part of the <em>team.</em></h1><p>Join cultural event teams, production support and volunteer shifts. A coordinator reviews every sign-up.</p>
  </div></section>
  {done ? <div className="shell"><div className="form-success"><SuccessMark /><h2>Sign-up <em>received.</em></h2><p>Your volunteer interest is saved and pending coordinator review.</p><div className="actions"><a className="btn primary" href="/samskara">Back to Samskara</a></div></div></div> :
  <section className="form-section"><div className="shell form-layout"><div className="form-card"><div className="form-card-head"><FeatureIcon name="team" className="form-card-icon" /><div><small>Volunteer profile</small><h2>Show us what you can bring</h2><p>Your name and contact come from your student account.</p></div></div>
  <form className="polished-form" onSubmit={submit}><div className="polished-grid">
    <label className="polished-field"><span>Preferred role <b>*</b></span><select name="area" required defaultValue="event_support"><option value="event_support">Event support</option><option value="media">Media</option><option value="stage_production">Stage / production</option><option value="design">Design</option><option value="other">Other</option></select></label>
    <label className="polished-field"><span>Availability</span><input name="availability" maxLength={200} placeholder="e.g. evenings, weekends" /></label>
    <label className="polished-field full"><span>Skills and interests</span><textarea name="skills" rows={4} maxLength={1000} placeholder="Tell the cultural team what you can contribute" /></label>
  </div>
  {error && <FormMessage kind="error">{error}</FormMessage>}
  <div className="form-actions"><div className="form-note"><span>You need to be signed in to join.</span></div><button className="btn primary" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : "Join volunteer pool"}</button></div></form>
  </div></div></section>}
  </PageShell>;
}
