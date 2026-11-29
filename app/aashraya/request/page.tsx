"use client";
import { SuccessMark } from "@/app/components/Celebrate";
import FeatureIcon from "@/app/components/FeatureIcon";
import PageShell from "../../components/PageShell";
import {useState,type FormEvent} from "react";
import { FormMessage } from "../../components/States";
import { requireBrowserUser } from "@/lib/supabase/require-user";
import { friendlyError } from "@/lib/supabase/errors";

export default function Request(){
 const[sent,setSent]=useState(false);const[busy,setBusy]=useState(false);const[error,setError]=useState("");
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();setError("");
  const f=new FormData(e.currentTarget);
  const neededBy=new Date(String(f.get("needed_by")));
  if(Number.isNaN(neededBy.getTime()))return setError("Please choose when the blood is needed by.");
  const session=await requireBrowserUser();if(!session)return;
  setBusy(true);
  const {error}=await session.supabase.from("blood_requests").insert({requester_id:session.user.id,blood_group:String(f.get("blood_group")),units:Number(f.get("units")),hospital:String(f.get("hospital")).trim(),district:String(f.get("district")).trim(),urgency:String(f.get("urgency")),needed_by:neededBy.toISOString(),additional_info:String(f.get("additional_info")||"").trim()||null});
  setBusy(false);
  if(error)return setError(friendlyError(error));
  setSent(true);
 }
 return <PageShell>
  <section className="hero compact form-hero"><div className="shell">
   <div className="eyebrow">Aashraya · Blood Donation Cell</div>
   <h1>Request <em>blood support.</em></h1>
   <p>Tell us what is needed. Your request is designed to be reviewed by an Aashraya coordinator before any donor contact is shared.</p>
   <div className="form-hero-meta"><span>Coordinator reviewed</span><span>Privacy first</span></div>
  </div></section>
  {sent?<div className="shell"><div className="form-success"><SuccessMark /><h2>Request sent for <em>review.</em></h2><p>Your request is saved and waiting for an Aashraya coordinator. You can follow it from your request list.</p><div className="actions"><a className="btn primary" href="/aashraya/request/status">Track my requests</a><a className="btn" href="/aashraya">Back to Aashraya</a></div></div></div>:
  <section className="section form-section"><div className="shell form-layout">
   <div className="form-card"><div className="form-card-head"><FeatureIcon name="blood" className="form-card-icon" /><div><small>Step 1 · Request details</small><h2>Tell us what you need</h2><p>Use the details below so the coordinator can assess urgency and coordinate support.</p></div></div>
    <form className="polished-form" onSubmit={submit}>
     <div className="polished-grid">
      <label className="polished-field"><span>Blood group <b>*</b></span><select name="blood_group" required><option value="">Select blood group</option><option>A+</option><option>A-</option><option>B+</option><option>B-</option><option>O+</option><option>O-</option><option>AB+</option><option>AB-</option></select></label>
      <label className="polished-field"><span>Units needed <b>*</b></span><input name="units" type="number" min="1" max="20" defaultValue="1" required/></label>
      <label className="polished-field"><span>Hospital <b>*</b></span><input name="hospital" required maxLength={160} placeholder="Hospital name"/></label>
      <label className="polished-field"><span>District <b>*</b></span><input name="district" required maxLength={80} placeholder="District"/></label>
      <label className="polished-field"><span>Urgency</span><select name="urgency" defaultValue="routine"><option value="routine">Routine</option><option value="urgent">Urgent</option><option value="emergency">Emergency</option></select></label>
      <label className="polished-field"><span>Needed by <b>*</b></span><input name="needed_by" type="datetime-local" required/></label>
      <label className="polished-field full"><span>Additional information</span><textarea name="additional_info" rows={4} maxLength={2000} placeholder="Anything the coordinator should know. Do not include medical records."/></label>
     </div>
     <div className="form-actions"><div className="form-note"><strong>✓</strong><span>You need to be signed in. Details are shared only as needed for coordination.</span></div><button className="btn primary" disabled={busy} aria-busy={busy}>{busy?"Submitting…":"Submit blood request"}</button></div>{error&&<FormMessage kind="error">{error}</FormMessage>}
    </form>
   </div>
   <aside className="form-aside"><div className="form-aside-card"><div className="form-aside-number">HOW IT WORKS</div><h3>Support reaches the right people.</h3><p>Your request enters coordinator review before donor contact is shared.</p><div className="form-aside-list"><div><i>1</i> Submit the request</div><div><i>2</i> Coordinator verifies details</div><div><i>3</i> Donor support is coordinated</div></div></div><div className="form-aside-card"><h3>Emergency?</h3><p>Aashraya is a volunteer network, not a blood bank. In an emergency call 112 and contact the hospital blood bank directly.</p></div></aside>
  </div></section>}
 </PageShell>
}