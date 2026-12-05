"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { authedApi, errMsg, type ScopedRestaurant } from "@/lib/api";
import { Button, Card, Empty, ErrorBox, Spinner } from "@/components/ui";

export default function VerificationPage() {
  const [list, setList] = useState<ScopedRestaurant[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState(""); const [busy, setBusy] = useState<string | number>("");
  const load = useCallback(async () => {
    setLoading(true);
    try { setList(await authedApi().adminPendingRestaurants()); setError(""); }
    catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function decide(r: ScopedRestaurant, approved: boolean) {
    setBusy(r.id);
    try { await authedApi().verifyRestaurant(r.id, approved); setList(l => l.filter(x => x.id !== r.id)); }
    catch (e) { setError(errMsg(e)); } finally { setBusy(""); }
  }
  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Verification queue</h1>
      <p className="text-sm text-muted">Pending restaurants from GET /admin/restaurants/pending. Approve or reject via PATCH /admin/restaurants/{"{id}"}/verify — Super Admin anywhere, City Manager only in their own city, KAM only for mapped restaurants they did not onboard themselves (the backend returns 403 otherwise).</p>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {list.length ? (
        <div className="grid gap-3 md:grid-cols-2">{list.map(r => (
          <Card key={r.id} className="p-4">
            <h2 className="font-extrabold">{r.name}</h2>
            <p className="text-sm text-muted">{r.city} · {r.area ?? ""} · {r.cuisine_type ?? ""}</p>
            <p className="mt-1 text-sm">{r.description ?? ""}</p>
            <p className="mt-1 text-sm text-muted">{r.address ?? ""}</p>
            <div className="mt-3 flex gap-2">
              <Button disabled={busy === r.id} onClick={() => void decide(r, true)}>{busy === r.id ? "…" : "Approve"}</Button>
              <Button variant="danger" disabled={busy === r.id} onClick={() => void decide(r, false)}>Reject</Button>
            </div>
          </Card>))}
        </div>
      ) : <Empty title="No pending verifications" hint="New onboarding submissions appear here." />}
    </div>
  );
}
