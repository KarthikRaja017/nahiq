"use client";
export const dynamic = "force-dynamic";
import { useEffect, useState } from "react";
import { authedApi, errMsg, getToken, saveAuth, type SubscriptionPlan } from "@/lib/api";
import { inr } from "@/lib/format";
import { Button, Card, Input, Label, Select, Textarea, Toggle } from "@/components/ui";
import UploadField from "@/components/UploadField";

const STEPS = ["Account", "Restaurant info", "Outlet & address", "Documents", "Logo & cover", "Operating hours", "Menu", "Customisation", "Prep & slots", "Subscription", "Terms", "Submit"];
const KEY = "nahiq_onboarding";
type Data = {
  ownerName: string; ownerEmail: string; ownerPhone: string; password: string;
  name: string; description: string; city: string; area: string; address: string; cuisines: string;
  gstin: string; fssai: string; fssaiValidUntil: string; fssaiDocumentUrl: string; bankAccount: string;
  logoUrl: string; coverUrl: string;
  openTime: string; closeTime: string;
  categories: string; sampleItem: string; samplePrice: string;
  customGroup: string; customOptions: string;
  prepMinutes: string; slotCapacity: string;
  planId: string; terms: boolean;
};
const DEFAULTS: Data = { ownerName: "", ownerEmail: "", ownerPhone: "", password: "", name: "", description: "", city: "Chennai", area: "", address: "", cuisines: "South Indian", gstin: "", fssai: "", fssaiValidUntil: "", fssaiDocumentUrl: "", bankAccount: "", logoUrl: "", coverUrl: "", openTime: "10:00", closeTime: "22:00", categories: "Mains, Starters", sampleItem: "", samplePrice: "", customGroup: "Size", customOptions: "Regular, Large", prepMinutes: "20", slotCapacity: "10", planId: "", terms: false };

export default function OnboardingPage() {
  const [step, setStep] = useState(0);
  const [d, setD] = useState<Data>(DEFAULTS);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [done, setDone] = useState("");
  useEffect(() => {
    try { const raw = localStorage.getItem(KEY); if (raw) { const p = JSON.parse(raw); setD({ ...DEFAULTS, ...p.data }); setStep(p.step ?? 0); } } catch { /* ignore */ }
    authedApi().listPlans().then(setPlans).catch(() => { /* plans load again at step 9 */ });
  }, []);
  useEffect(() => { localStorage.setItem(KEY, JSON.stringify({ step, data: d })); }, [step, d]);
  const set = (k: keyof Data, v: string | boolean) => setD({ ...d, [k]: v });
  const field = (label: string, k: keyof Data, opts?: { type?: string; placeholder?: string }) => (
    <div><Label>{label}</Label><Input type={opts?.type ?? "text"} value={String(d[k])} placeholder={opts?.placeholder} onChange={e => set(k, e.target.value)} /></div>
  );

  async function submit() {
    setBusy(true); setError("");
    try {
      // Self-registration: a guest owner first creates their shop_owner
      // account (POST /auth/register — only customer/shop_owner may
      // self-register), then the restaurant is created under that account.
      // A signed-in shop owner skips registration.
      if (!getToken()) {
        if (!d.ownerEmail || !d.password) throw new Error("Enter the owner email and an account password (step 1) first — the account is created when you submit.");
        const reg = await authedApi().register({
          email: d.ownerEmail.trim(), phone: d.ownerPhone.trim() || undefined,
          password: d.password, full_name: d.ownerName.trim() || undefined, role: "shop_owner",
          terms_accepted: true,
        });
        saveAuth(reg.access_token, reg.user);
      }
      const r = await authedApi().createRestaurant({
        name: d.name, description: d.description || undefined, city: d.city,
        area: d.area || undefined, address: d.address || undefined,
        cuisine_type: d.cuisines.trim() || undefined,
        image_url: d.logoUrl || undefined,
        avg_prep_time_minutes: parseInt(d.prepMinutes || "20", 10),
        default_slot_capacity: parseInt(d.slotCapacity || "10", 10),
        fssai_license_number: d.fssai.trim(), fssai_valid_until: d.fssaiValidUntil,
        fssai_document_url: d.fssaiDocumentUrl || undefined,
        gstin: d.gstin.trim() || undefined,
        terms_accepted: true,
      });
      localStorage.setItem("nahiq_restaurant_id", String(r.id)); localStorage.setItem("nahiq_restaurant_name", r.name);
      setDone(`Submitted for admin approval — restaurant id ${r.id}. A Super Admin, or the City Manager of ${r.city}, must verify it before it goes live.`);
      localStorage.removeItem(KEY);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-extrabold">Restaurant onboarding</h1>
      <p className="text-sm text-muted">Progress is saved in this browser as you go. If you are not signed in, submitting first creates your shop-owner account (POST /auth/register, role shop_owner) and then the restaurant via POST /restaurants for admin approval. FSSAI licence number (14 digits) and its expiry are required — the restaurant stays hidden until it is verified.</p>
      <div className="flex flex-wrap gap-1">{STEPS.map((s, i) => (
        <button key={s} onClick={() => setStep(i)} className={`rounded-full px-2.5 py-1 text-xs font-bold cursor-pointer ${i === step ? "bg-primary text-white" : i < step ? "bg-lavender-light text-primary" : "bg-lavender text-muted"}`}>{i + 1}. {s}</button>))}</div>
      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {done ? <Card className="p-6"><p className="font-bold text-emerald-800">{done}</p><Button className="mt-4" onClick={() => { window.location.href = "/"; }}>Go to dashboard</Button></Card> : (
        <Card className="space-y-4 p-5">
          {step === 0 && <>{field("Owner full name", "ownerName")}{field("Owner email", "ownerEmail", { type: "email" })}{field("Owner phone", "ownerPhone", { type: "tel" })}{field("Account password", "password", { type: "password" })}</>}
          {step === 1 && <>{field("Restaurant name", "name")}<div><Label>Description</Label><Textarea rows={3} value={d.description} onChange={e => set("description", e.target.value)} /></div>{field("City", "city")}{field("Cuisines (comma separated)", "cuisines")}</>}
          {step === 2 && <>{field("Area / locality", "area")}<div><Label>Full address</Label><Textarea rows={2} value={d.address} onChange={e => set("address", e.target.value)} /></div></>}
          {step === 3 && <>
            <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-900">FSSAI licence number (14 digits) and expiry are required for onboarding. Upload the certificate here if this restaurant already exists, or paste its URL — otherwise upload it from the dashboard after submitting.</p>
            {field("GSTIN", "gstin")}{field("FSSAI licence no. (14 digits)", "fssai")}{field("FSSAI valid until", "fssaiValidUntil", { type: "date" })}
            <UploadField restaurantId={typeof window !== "undefined" ? (localStorage.getItem("nahiq_restaurant_id") || "") : ""} kind="fssai" label="FSSAI certificate (PDF)" value={d.fssaiDocumentUrl} onChange={v => set("fssaiDocumentUrl", v)} />
            {field("Bank account (for payouts)", "bankAccount")}</>}
          {step === 4 && <>
            <UploadField restaurantId={typeof window !== "undefined" ? (localStorage.getItem("nahiq_restaurant_id") || "") : ""} kind="logo" label="Logo" value={d.logoUrl} onChange={v => set("logoUrl", v)} />
            <UploadField restaurantId={typeof window !== "undefined" ? (localStorage.getItem("nahiq_restaurant_id") || "") : ""} kind="cover" label="Cover photo" value={d.coverUrl} onChange={v => set("coverUrl", v)} />
          </>}
          {step === 5 && <div className="grid grid-cols-2 gap-3">{field("Opens at", "openTime", { type: "time" })}{field("Closes at", "closeTime", { type: "time" })}</div>}
          {step === 6 && <>{field("Menu categories (comma separated)", "categories")}{field("Sample item name", "sampleItem")}{field("Sample item price (₹)", "samplePrice", { type: "number" })}</>}
          {step === 7 && <>{field("Customisation group name", "customGroup")}{field("Options (comma separated)", "customOptions")}<p className="text-xs text-muted">Groups are saved with the menu (see /menu) — the backend has no customisation endpoint yet, so they are stored locally there.</p></>}
          {step === 8 && <div className="grid grid-cols-2 gap-3">{field("Default prep time (minutes)", "prepMinutes", { type: "number" })}{field("Pickup slot capacity", "slotCapacity", { type: "number" })}</div>}
          {step === 9 && <div><Label>Subscription plan (from GET /subscriptions/plans)</Label>
            <Select value={d.planId} onValueChange={v => set("planId", v)} options={plans.map(p => ({ value: p.id, label: `${p.name} — ${inr(p.price_paise)} / ${p.interval}` }))} placeholder={plans.length ? "Choose a plan" : "Plans unavailable — backend not reachable"} />
            {!plans.length && <p className="mt-2 text-sm text-muted">Plans could not be loaded from the API. You can continue and pick a plan later on /subscription.</p>}</div>}
          {step === 10 && <div className="space-y-3">
            <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-900">Draft — these Partner Terms must be reviewed by Indian legal counsel before public launch.</p>
            <label className="flex items-start gap-3 text-sm font-semibold"><Toggle checked={d.terms} onChange={v => set("terms", v)} label="Accept partner terms" /><span>I have read and accept the NahiQ <a href="https://nahiq.in/partner-terms" target="_blank" rel="noreferrer" className="text-royal underline">Restaurant Partner Terms &amp; Subscription Agreement (version 1.0)</a>, including: ₹0 platform fee / 0% commission, subscription billing (Starter ₹299 / Growth ₹599 / Pro ₹999 per month, advance billing, auto-renewal), my FSSAI and allergen obligations with automatic suspension on licence expiry, order acceptance and pickup-slot service levels, and the refund rules for customers.</span></label>
            <p className="text-xs text-muted">Acceptance is recorded against your account and restaurant (terms version 1.0) when you submit. The full terms are also linked from the NahiQ marketing site footer.</p>
          </div>}
          {step === 11 && <div className="space-y-2 text-sm"><p><b>{d.name || "—"}</b> · {d.city} · {d.cuisines}</p><p>{d.address}</p><p>Hours {d.openTime}–{d.closeTime} · prep {d.prepMinutes} min · slot capacity {d.slotCapacity}</p><p>Plan: {plans.find(p => p.id === d.planId)?.name ?? "not selected"}</p><p className="text-muted">Submitting creates the restaurant via POST /restaurants and queues it for admin verification.</p></div>}
          <div className="flex justify-between pt-2">
            <Button variant="outline" disabled={step === 0} onClick={() => setStep(s => s - 1)}>Back</Button>
            {step < STEPS.length - 1
              ? <Button onClick={() => setStep(s => s + 1)}>Continue</Button>
              : <Button disabled={!d.terms || !d.name || !d.fssai || !d.fssaiValidUntil || busy} onClick={() => void submit()}>{busy ? "Submitting…" : "Submit for approval"}</Button>}
          </div>
        </Card>
      )}
    </div>
  );
}
