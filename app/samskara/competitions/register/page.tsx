"use client";
import { SuccessMark } from "@/app/components/Celebrate";
import FeatureIcon from "@/app/components/FeatureIcon";
import PageShell from "../../../components/PageShell";
import { FormMessage } from "../../../components/States";
import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { requireBrowserUser } from "@/lib/supabase/require-user";
import { friendlyError } from "@/lib/supabase/errors";

type Competition = { id: string; title: string; mode: string | null; registration_deadline: string | null };

export default function Register() {
  const [competitions, setCompetitions] = useState<Competition[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("competition") ?? "";
    createClient().from("competitions").select("id,title,mode,registration_deadline").eq("status", "published").order("title")
      .then(({ data, error }) => {
        if (error) { setLoadError(friendlyError(error)); setCompetitions([]); return; }
        const open = ((data ?? []) as Competition[]).filter((c) => !c.registration_deadline || new Date(c.registration_deadline) >= new Date());
        setCompetitions(open);
        setSelected(open.some((c) => c.id === wanted) ? wanted : open[0]?.id ?? "");
      });
  }, []);

  const current = competitions?.find((c) => c.id === selected);
  const allowsTeam = current?.mode === "team" || current?.mode === "both";

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const form = new FormData(e.currentTarget);
    const session = await requireBrowserUser();
    if (!session) return;
    setBusy(true);
    const team = String(form.get("team_name") ?? "").trim();
    const { data, error } = await session.supabase.from("competition_registrations")
      .insert({ competition_id: selected, user_id: session.user.id, team_name: allowsTeam && team ? team : null })
      .select("id").single();
    setBusy(false);
    if (error) return setError(error.code === "23505" ? "You are already registered for this competition." : friendlyError(error));
    setDone(data.id);
  }

  return <PageShell>
    <section className="hero compact form-hero"><div className="shell">
      <div className="eyebrow">Samskara · Competition Registration</div><h1>Register to <em>participate.</em></h1>
      <p>Pick an open competition and confirm your entry. Your registration is linked to your signed-in student account.</p>
    </div></section>
    {done ? <div className="shell"><div className="form-success"><SuccessMark /><h2>Registration <em>saved.</em></h2><p>You are registered for {current?.title}. Reference: <strong>{done.slice(0, 8).toUpperCase()}</strong>.</p><div className="actions"><a className="btn primary" href="/samskara/competitions">Back to competitions</a></div></div></div> :
    <section className="form-section"><div className="shell form-layout"><div className="form-card">
      <div className="form-card-head"><FeatureIcon name="competitions" className="form-card-icon" /><div><small>Participant details</small><h2>Choose your competition</h2></div></div>
      {competitions === null ? <p role="status">Loading open competitions…</p>
        : loadError ? <FormMessage kind="error">{loadError}</FormMessage>
        : competitions.length === 0 ? <div className="empty" role="status"><strong>No competitions are open for registration</strong><p>Check back when the Samskara team publishes the next one.</p><a className="btn" href="/samskara/competitions" style={{ marginTop: 12 }}>See all competitions</a></div>
        : <form className="polished-form" onSubmit={submit}><div className="polished-grid">
            <label className="polished-field full"><span>Competition <b>*</b></span><select required value={selected} onChange={(e) => setSelected(e.target.value)}>{competitions.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
            {allowsTeam && <label className="polished-field full"><span>Team name {current?.mode === "team" && <b>*</b>}</span><input name="team_name" maxLength={120} required={current?.mode === "team"} placeholder="Leave blank to enter individually" /></label>}
          </div>
          {error && <FormMessage kind="error">{error}</FormMessage>}
          <div className="form-actions"><div className="form-note"><strong aria-hidden="true">★</strong><span>You will need to be signed in. Event communication uses your account email.</span></div><button className="btn primary" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : "Submit registration"}</button></div>
        </form>}
    </div></div></section>}
  </PageShell>;
}
