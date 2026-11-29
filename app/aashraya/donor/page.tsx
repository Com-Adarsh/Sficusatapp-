"use client";
import PageShell from "../../components/PageShell";
import { FormMessage } from "../../components/States";
import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";

const GROUPS = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"];
type Donor = { blood_group: string; last_donation_date: string | null; availability: string; area: string | null; contact_preference: string };

export default function DonorPage() {
  const [state, setState] = useState<"loading" | "signed-out" | "ready">("loading");
  const [donor, setDonor] = useState<Donor | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    (async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return setState("signed-out");
      const { data } = await supabase.from("donors").select("blood_group,last_donation_date,availability,area,contact_preference").eq("user_id", user.id).maybeSingle();
      setDonor((data as Donor | null) ?? null);
      setState("ready");
    })();
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage(null);
    const f = new FormData(e.currentTarget);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return setState("signed-out");
    setBusy(true);
    const record = {
      user_id: user.id,
      blood_group: String(f.get("blood_group")),
      last_donation_date: String(f.get("last_donation_date") || "") || null,
      availability: String(f.get("availability")),
      area: String(f.get("area") || "").trim() || null,
      contact_preference: String(f.get("contact_preference")),
      updated_at: new Date().toISOString(),
    };
    const { error } = donor
      ? await supabase.from("donors").update(record).eq("user_id", user.id)
      : await supabase.from("donors").insert(record);
    setBusy(false);
    if (error) return setMessage({ kind: "error", text: friendlyError(error) });
    setDonor(record);
    setMessage({ kind: "success", text: donor ? "Your donor details are updated." : "You are registered as a donor. Thank you." });
  }

  return <PageShell>
    <section className="hero compact"><div className="shell"><div className="eyebrow">Aashraya</div><h1>Become a <em>donor.</em></h1><p>Register your availability. Coordinators match eligible donors without publishing your phone number or email.</p></div></section>
    <section className="section"><div className="shell"><div className="authcard wide">
      {state === "loading" ? <p role="status">Checking your account…</p>
        : state === "signed-out" ? <><h2>Sign in to register as a donor</h2><p>Your donor record is tied to your student account so only you and Aashraya coordinators can see it.</p><a className="btn primary" href="/sign-in?next=/aashraya/donor">Sign in</a></>
        : <form className="formgrid" onSubmit={submit}>
            {donor && <p className="full fine">You are already registered. Update your details below.</p>}
            <label>Blood group<select name="blood_group" required defaultValue={donor?.blood_group ?? ""}><option value="">Select</option>{GROUPS.map((g) => <option key={g}>{g}</option>)}</select></label>
            <label>Last donation date<input name="last_donation_date" type="date" max={new Date().toISOString().slice(0, 10)} defaultValue={donor?.last_donation_date ?? ""} /></label>
            <label>Availability<select name="availability" defaultValue={donor?.availability ?? "available"}><option value="available">Available</option><option value="temporarily_unavailable">Temporarily unavailable</option></select></label>
            <label>Area or hostel<input name="area" maxLength={120} placeholder="Optional" defaultValue={donor?.area ?? ""} /></label>
            <label className="full">Contact preference<select name="contact_preference" defaultValue={donor?.contact_preference ?? "reveal_after_accept"}><option value="reveal_after_accept">Share my contact only after I accept a request</option><option value="coordinator_only">Coordinator contacts me directly</option></select></label>
            {message && <div className="full"><FormMessage kind={message.kind}>{message.text}</FormMessage></div>}
            <div className="full"><button className="btn primary" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : donor ? "Update donor details" : "Register as donor"}</button></div>
          </form>}
    </div></div></section>
  </PageShell>;
}
