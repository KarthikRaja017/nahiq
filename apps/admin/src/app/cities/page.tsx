"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { authedApi, errMsg, type City } from "@/lib/api";
import { Button, Card, Empty, ErrorBox, Input, Label, Spinner, Table } from "@/components/ui";

export default function CitiesPage() {
  const [cities, setCities] = useState<City[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [name, setName] = useState(""); const [state, setState] = useState("Tamil Nadu");
  const [busy, setBusy] = useState(false); const [formError, setFormError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try { setCities(await authedApi().listCities()); setError(""); }
    catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function create(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setFormError("");
    try {
      await authedApi().createCity({ name: name.trim(), state: state.trim() || "Tamil Nadu" });
      setName(""); void load();
    } catch (e2) { setFormError(errMsg(e2)); } finally { setBusy(false); }
  }
  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Cities</h1>
      <p className="text-sm text-muted">Super Admin only — GET / POST /admin/cities. A City Manager is scoped to one of these cities; a new city must exist here before a manager can be created for it.</p>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      <Card className="p-5">
        <form onSubmit={create} className="flex flex-wrap items-end gap-3">
          <div className="min-w-48 flex-1"><Label>City name</Label><Input required value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Madurai" /></div>
          <div className="min-w-40 flex-1"><Label>State</Label><Input value={state} onChange={e => setState(e.target.value)} /></div>
          <Button type="submit" disabled={busy || !name.trim()}>{busy ? "Creating…" : "+ Add city"}</Button>
        </form>
        {formError && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</p>}
      </Card>
      {cities.length ? (
        <Card className="p-2"><Table head={["City", "State", "Active", "Id"]}>
          {cities.map(c => (
            <tr key={c.id} className="border-b border-line">
              <td className="px-3 py-2 font-semibold">{c.name}</td>
              <td className="px-3 py-2">{c.state ?? "—"}</td>
              <td className="px-3 py-2">{c.is_active ? "Yes" : "No"}</td>
              <td className="px-3 py-2 font-mono text-xs">{c.id}</td>
            </tr>))}
        </Table></Card>
      ) : !error && <Empty title="No cities yet" hint="Add the first city above — Chennai and Coimbatore come from the seed data." />}
    </div>
  );
}
