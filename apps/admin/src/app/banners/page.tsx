"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { authedApi, errMsg, type ImageAsset } from "@/lib/api";
import { Button, Card, Empty, ErrorBox, Input, Label, Select, Spinner, Table } from "@/components/ui";

export default function BannersPage() {
  const [banners, setBanners] = useState<ImageAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ kind: "banner", owner_id: "home", url: "", alt_text: "", sort_order: "0" });

  const load = useCallback(async () => {
    setLoading(true);
    try { setBanners(await authedApi().listBanners()); setError(""); }
    catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function create() {
    if (!form.url) return;
    setBusy(true);
    try {
      await authedApi().createBanner({
        owner_type: "platform", owner_id: form.owner_id, kind: form.kind,
        storage_path: form.url, url: form.url, alt_text: form.alt_text || undefined,
        sort_order: parseInt(form.sort_order || "0", 10),
      });
      setForm({ kind: "banner", owner_id: "home", url: "", alt_text: "", sort_order: "0" });
      void load();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  async function remove(id: string) {
    try { await authedApi().deleteImage(id); void load(); }
    catch (e) { setError(errMsg(e)); }
  }

  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Banners &amp; images</h1>
      <p className="text-sm text-muted">Home banners, cuisine images and zone banners are managed here — the mobile Home carousel reads this same list, so changes go live immediately. Use the signed-upload flow (or paste a URL) for the image file, then register it here.</p>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      <Card className="p-4">
        <h2 className="font-extrabold">Add an image</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div><Label>Kind</Label><Select value={form.kind} onValueChange={v => setForm({ ...form, kind: v })} options={[{ value: "banner", label: "Home banner" }, { value: "cuisine", label: "Cuisine image" }, { value: "zone", label: "Zone banner" }]} /></div>
          <div><Label>Owner id</Label><Input value={form.owner_id} onChange={e => setForm({ ...form, owner_id: e.target.value })} placeholder="home, or a cuisine / zone id" /></div>
          <div><Label>Sort order</Label><Input type="number" value={form.sort_order} onChange={e => setForm({ ...form, sort_order: e.target.value })} /></div>
          <div className="sm:col-span-2"><Label>Image URL</Label><Input value={form.url} onChange={e => setForm({ ...form, url: e.target.value })} placeholder="https://… (signed-upload public URL, or any hosted image)" /></div>
          <div><Label>Alt text</Label><Input value={form.alt_text} onChange={e => setForm({ ...form, alt_text: e.target.value })} placeholder="Describe the image" /></div>
        </div>
        {form.url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={form.url} alt="Preview" className="mt-3 h-32 w-auto rounded-xl border border-line object-cover" />
        )}
        <Button className="mt-3" disabled={!form.url || busy} onClick={() => void create()}>{busy ? "Adding…" : "Add image"}</Button>
      </Card>
      {banners.length ? (
        <Card className="p-4">
          <Table head={["Preview", "Kind", "Owner", "Alt text", "Order", ""]}>
            {banners.map(b => (
              <tr key={b.id} className="border-b border-line">
                <td className="px-3 py-2">{b.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.url} alt={b.alt_text ?? ""} className="h-12 w-20 rounded-lg object-cover" />
                ) : "—"}</td>
                <td className="px-3 py-2 font-bold">{b.kind}</td>
                <td className="px-3 py-2 font-mono text-xs">{b.owner_id}</td>
                <td className="px-3 py-2">{b.alt_text ?? "—"}</td>
                <td className="px-3 py-2">{b.sort_order}</td>
                <td className="px-3 py-2"><Button variant="danger" className="px-2 py-1 text-xs" onClick={() => void remove(b.id)}>Remove</Button></td>
              </tr>
            ))}
          </Table>
        </Card>
      ) : <Empty title="No platform images yet" hint="Add a home banner above — the mobile Home carousel picks it up automatically." />}
    </div>
  );
}
