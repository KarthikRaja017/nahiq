"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { apiFetch, errMsg } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { Button, Card, Empty, ErrorBox, Input, Label, Select, Spinner, Table } from "@/components/ui";

type Webhook = { id: number; url: string; events: string[]; is_active: boolean; secret?: string };
type Delivery = { id: number; event_type: string; event_id: string; status: string; attempts: number; last_status_code: number | null; last_error: string | null; next_retry_at: string | null };

export default function IntegrationsPage() {
  const [rid, setRid] = useState("");
  const [hooks, setHooks] = useState<Webhook[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [selectedHook, setSelectedHook] = useState<number | null>(null);
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState("order.created,order.accepted,order.ready,order.cancelled,payment.verified");
  const [newSecret, setNewSecret] = useState("");
  const [aggregators, setAggregators] = useState<{ id: number; aggregator: string; is_active: boolean }[]>([]);
  const [aggName, setAggName] = useState("generic");
  const [aggSecret, setAggSecret] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (id: string) => {
    setLoading(true);
    try {
      setHooks(await apiFetch<Webhook[]>(`/integrations/restaurants/${id}/webhooks`));
      setAggregators(await apiFetch<typeof aggregators>(`/integrations/restaurants/${id}/aggregator-credentials`));
      setError("");
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const id = restaurantId();
    if (!id) { setLoading(false); setError("No restaurant selected yet — open the dashboard first."); return; }
    setRid(id);
    void load(id);
  }, [load]);

  async function register() {
    try {
      const h = await apiFetch<Webhook>(`/integrations/restaurants/${rid}/webhooks`, {
        method: "POST",
        body: JSON.stringify({ url, events: events.split(",").map(s => s.trim()).filter(Boolean) }),
      });
      setNewSecret(h.secret ?? "");
      setUrl("");
      void load(rid);
    } catch (e) { setError(errMsg(e)); }
  }

  async function showDeliveries(hookId: number) {
    setSelectedHook(hookId);
    try { setDeliveries(await apiFetch<Delivery[]>(`/integrations/restaurants/${rid}/webhooks/${hookId}/deliveries`)); }
    catch (e) { setError(errMsg(e)); }
  }

  async function createAggregator() {
    try {
      const c = await apiFetch<{ secret: string }>(`/integrations/restaurants/${rid}/aggregator-credentials`, {
        method: "POST", body: JSON.stringify({ aggregator: aggName }),
      });
      setAggSecret(c.secret);
      void load(rid);
    } catch (e) { setError(errMsg(e)); }
  }

  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Integrations</h1>
      <p className="text-sm text-muted">Connect your POS or ordering tools to NahiQ. See <code>docs/integrations.md</code> for the full contract.</p>
      {error && <ErrorBox message={error} onRetry={() => rid && void load(rid)} />}

      <Card className="p-4">
        <h2 className="font-extrabold">Outbound webhooks</h2>
        <p className="text-sm text-muted">NahiQ POSTs signed events (order.created, order.accepted, order.ready, order.cancelled, payment.verified) to your URL with an HMAC-SHA256 signature. Failed deliveries retry 5 times with backoff (1m, 5m, 15m, 60m, 240m) — nothing is fire-and-forget.</p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="min-w-64 flex-1"><Label>Webhook URL (https)</Label><Input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://your-pos.example.com/nahiq-events" /></div>
          <div className="min-w-64 flex-1"><Label>Events (comma-separated)</Label><Input value={events} onChange={e => setEvents(e.target.value)} /></div>
          <Button disabled={!url} onClick={() => void register()}>Register webhook</Button>
        </div>
        {newSecret && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-900">Signing secret (shown once — copy it now): <code>{newSecret}</code></p>}
        {hooks.length ? (
          <Table head={["URL", "Events", "Active", "Deliveries"]}>
            {hooks.map(h => (
              <tr key={h.id} className="border-b border-line">
                <td className="px-3 py-2 text-sm">{h.url}</td>
                <td className="px-3 py-2 text-sm">{h.events.join(", ")}</td>
                <td className="px-3 py-2">{h.is_active ? "Yes" : "No"}</td>
                <td className="px-3 py-2"><Button variant="outline" className="px-2 py-1 text-xs" onClick={() => void showDeliveries(h.id)}>View</Button></td>
              </tr>
            ))}
          </Table>
        ) : <Empty title="No webhooks registered" hint="Register a URL above to receive order events." />}
        {selectedHook !== null && deliveries.length > 0 && (
          <Table head={["Event", "Status", "Attempts", "Last HTTP", "Error"]}>
            {deliveries.map(d => (
              <tr key={d.id} className="border-b border-line">
                <td className="px-3 py-2">{d.event_type}</td><td className="px-3 py-2 font-bold">{d.status}</td>
                <td className="px-3 py-2">{d.attempts}</td><td className="px-3 py-2">{d.last_status_code ?? "—"}</td>
                <td className="px-3 py-2 text-sm">{d.last_error ?? "—"}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      <Card className="p-4">
        <h2 className="font-extrabold">Aggregator intake</h2>
        <p className="text-sm text-muted">Accept order.created webhooks from an aggregator (Zomato/Swiggy-style intake via a generic signed route — this is <b>not</b> a live Zomato/Swiggy integration). Orders are priced from your NahiQ menu and land waiting for acceptance. The aggregator signs each request with HMAC-SHA256 over the raw body.</p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div><Label>Aggregator name</Label><Select value={aggName} onValueChange={setAggName} options={[{ value: "generic", label: "Generic" }, { value: "zomato", label: "Zomato (via aggregator)" }, { value: "swiggy", label: "Swiggy (via aggregator)" }, { value: "urbanpiper", label: "UrbanPiper" }]} /></div>
          <Button onClick={() => void createAggregator()}>Create / rotate secret</Button>
        </div>
        {aggSecret && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-900">Aggregator secret (shown once — copy it now): <code>{aggSecret}</code></p>}
        {aggregators.length > 0 && (
          <ul className="mt-2 space-y-1 text-sm">{aggregators.map(a => <li key={a.id}>{a.aggregator} — {a.is_active ? "active" : "inactive"}</li>)}</ul>
        )}
      </Card>
    </div>
  );
}
