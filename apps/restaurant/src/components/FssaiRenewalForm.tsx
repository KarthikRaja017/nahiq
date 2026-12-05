"use client";
import { useState } from "react";
import { authedApi, errMsg } from "@/lib/api";
import { Button, Card, Input, Label } from "@/components/ui";
import UploadField from "./UploadField";

/**
 * FSSAI renewal — shop owner (or staff in scope) uploads the renewed
 * certificate and enters the new expiry. The backend sets
 * verification_status='pending'; orders resume only after staff approval
 * via the verify endpoint.
 */
export default function FssaiRenewalForm({ restaurantId, currentExpiry }: {
  restaurantId: string; currentExpiry?: string | null;
}) {
  const [validUntil, setValidUntil] = useState("");
  const [docUrl, setDocUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function submit() {
    setBusy(true); setMsg("");
    try {
      await authedApi().renewFssai(restaurantId, { fssai_valid_until: validUntil, fssai_document_url: docUrl || undefined });
      setMsg("Renewal submitted — your restaurant is back in the verification queue. Orders resume after staff approval.");
    } catch (e) { setMsg(errMsg(e)); } finally { setBusy(false); }
  }
  return (
    <Card className="space-y-3 p-4">
      <h2 className="font-extrabold">Renew FSSAI licence</h2>
      <p className="text-sm text-muted">Current expiry: {currentExpiry ?? "—"}. Renewing sends the restaurant back for re-verification.</p>
      <UploadField restaurantId={restaurantId} kind="fssai" label="Renewed FSSAI certificate (PDF)" value={docUrl} onChange={setDocUrl} />
      <div><Label>New FSSAI valid until</Label><Input type="date" value={validUntil} onChange={e => setValidUntil(e.target.value)} /></div>
      <Button disabled={!validUntil || busy} onClick={() => void submit()}>{busy ? "Submitting…" : "Submit renewal"}</Button>
      {msg && <p className="text-sm font-semibold text-muted">{msg}</p>}
    </Card>
  );
}
