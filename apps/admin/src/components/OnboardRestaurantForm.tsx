"use client";
import { useState } from "react";
import { authedApi, errMsg } from "@/lib/api";
import { Button, Card, Input, Label, Textarea } from "@/components/ui";

/** Onboard a restaurant via POST /restaurants. Super Admin, City Manager
 * (own city only) and KAM only — a KAM-onboarded restaurant is
 * auto-mapped to that KAM by the backend. The restaurant still needs
 * verification (Super Admin anywhere, City Manager in their city, mapped
 * KAM who did not onboard it) before going live. FSSAI licence number
 * (14 digits) + expiry are required. */
export default function OnboardRestaurantForm() {
  const [name, setName] = useState("");
  const [city, setCity] = useState("Chennai");
  const [area, setArea] = useState("");
  const [address, setAddress] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [description, setDescription] = useState("");
  const [fssai, setFssai] = useState("");
  const [fssaiValidUntil, setFssaiValidUntil] = useState("");
  const [gstin, setGstin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(""); const [done, setDone] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setDone("");
    try {
      const r = await authedApi().createRestaurant({
        name: name.trim(), city: city.trim(), area: area.trim() || undefined,
        address: address.trim() || undefined, cuisine_type: cuisine.trim() || undefined,
        description: description.trim() || undefined,
        fssai_license_number: fssai.trim(), fssai_valid_until: fssaiValidUntil,
        gstin: gstin.trim() || undefined,
      });
      setDone(`“${r.name}” created (id ${r.id}) and queued for verification — a Super Admin, or the City Manager of ${r.city}, must approve it before it goes live.`);
      setName(""); setArea(""); setAddress(""); setCuisine(""); setDescription("");
      setFssai(""); setFssaiValidUntil(""); setGstin("");
    } catch (e2) { setError(errMsg(e2)); } finally { setBusy(false); }
  }
  return (
    <Card className="p-5">
      <form onSubmit={submit} className="space-y-4">
        <div><Label>Restaurant name</Label><Input required value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Adyar Ananda Bhavan" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>City</Label><Input required value={city} onChange={e => setCity(e.target.value)} /></div>
          <div><Label>Area / locality</Label><Input value={area} onChange={e => setArea(e.target.value)} placeholder="Adyar" /></div>
        </div>
        <div><Label>Full address</Label><Textarea rows={2} value={address} onChange={e => setAddress(e.target.value)} /></div>
        <div><Label>Cuisine type</Label><Input value={cuisine} onChange={e => setCuisine(e.target.value)} placeholder="South Indian, Veg" /></div>
        <div><Label>Description</Label><Textarea rows={2} value={description} onChange={e => setDescription(e.target.value)} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>FSSAI licence no. (14 digits)</Label><Input required value={fssai} onChange={e => setFssai(e.target.value)} placeholder="10012043001234" pattern="\d{14}" title="Exactly 14 digits" /></div>
          <div><Label>FSSAI valid until</Label><Input required type="date" value={fssaiValidUntil} onChange={e => setFssaiValidUntil(e.target.value)} /></div>
        </div>
        <div><Label>GSTIN (optional)</Label><Input value={gstin} onChange={e => setGstin(e.target.value)} placeholder="33AAAAA0000A1Z5" /></div>
        {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {done && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">{done}</p>}
        <Button type="submit" disabled={busy || !name.trim() || !city.trim() || !fssai.trim() || !fssaiValidUntil}>{busy ? "Submitting…" : "Submit for approval"}</Button>
      </form>
    </Card>
  );
}
