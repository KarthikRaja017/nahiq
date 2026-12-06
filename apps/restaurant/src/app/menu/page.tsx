"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { apiFetch, authedApi, errMsg, type MenuItem } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { inr } from "@/lib/format";
import { Badge, Button, Card, Dialog, Empty, ErrorBox, Input, Label, Select, Spinner, Table, Textarea, Toggle } from "@/components/ui";
import UploadField from "@/components/UploadField";

type Form = { name: string; description: string; price: string; is_veg: boolean; prep_minutes: string; image_url: string; category_id: string };
const EMPTY_FORM: Form = { name: "", description: "", price: "", is_veg: true, prep_minutes: "15", image_url: "", category_id: "" };

type RawMenuItem = MenuItem & { prep_time_minutes?: number | null };
type MenuResponse =
  | RawMenuItem[]
  | {
      categories?: { id: number | string; name: string; items?: RawMenuItem[] }[];
      uncategorised?: RawMenuItem[];
      menu_items?: RawMenuItem[];
      menu?: RawMenuItem[];
    };

function normalizeMenu(res: MenuResponse): { items: (MenuItem & { category_name?: string })[]; categories: { id: string; name: string }[] } {
  const mapItem = (it: RawMenuItem, categoryName?: string): MenuItem & { category_name?: string } => ({
    ...it,
    id: String(it.id),
    category_id: it.category_id != null ? String(it.category_id) : null,
    prep_minutes: it.prep_minutes ?? it.prep_time_minutes ?? null,
    category_name: categoryName,
  });
  if (Array.isArray(res)) {
    return { items: res.map(it => mapItem(it)), categories: [] };
  }
  if (Array.isArray(res?.categories)) {
    const categories = res.categories.map(c => ({ id: String(c.id), name: c.name }));
    const items = [
      ...res.categories.flatMap(c => (c.items ?? []).map(it => mapItem(it, c.name))),
      ...((res.uncategorised ?? []).map(it => mapItem(it, "Uncategorised"))),
    ];
    return { items, categories };
  }
  const list = res?.menu_items ?? res?.menu ?? [];
  return { items: Array.isArray(list) ? list.map(it => mapItem(it)) : [], categories: [] };
}

export default function MenuPage() {
  const [items, setItems] = useState<(MenuItem & { category_name?: string })[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [dialog, setDialog] = useState(false); const [editing, setEditing] = useState<MenuItem | null>(null);
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [groups, setGroups] = useState<Record<string, { name: string; required: boolean; options: string[] }[]>>({});
  const rid = restaurantId();

  const load = useCallback(async () => {
    if (!rid) { setLoading(false); return; }
    setLoading(true);
    try {
      const raw = await apiFetch<MenuResponse>(`/restaurants/${rid}/menu`).catch(() => authedApi().getRestaurant(rid) as Promise<MenuResponse>);
      const normalized = normalizeMenu(raw);
      setItems(normalized.items);
      setCategories(normalized.categories);
      setError("");
      try { setGroups(JSON.parse(localStorage.getItem("nahiq_custom_groups") || "{}")); } catch { /* ignore */ }
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, [rid]);
  useEffect(() => { void load(); }, [load]);

  async function save() {
    setBusy(true);
    try {
      const catId = form.category_id && /^\d+$/.test(form.category_id.trim()) ? Number(form.category_id.trim()) : undefined;
      const payload = { name: form.name, description: form.description, price_paise: Math.round(parseFloat(form.price || "0") * 100), is_veg: form.is_veg, prep_time_minutes: parseInt(form.prep_minutes || "15", 10), image_url: form.image_url || undefined, category_id: catId };
      if (editing) await apiFetch(`/menu-items/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      else await apiFetch(`/restaurants/${rid}/menu-items`, { method: "POST", body: JSON.stringify(payload) });
      setDialog(false); setEditing(null); setForm(EMPTY_FORM); void load();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }
  async function toggleAvail(it: MenuItem) {
    try { await apiFetch(`/menu-items/${it.id}`, { method: "PATCH", body: JSON.stringify({ is_available: !it.is_available }) }); void load(); }
    catch (e) { setError(errMsg(e)); }
  }
  async function remove(it: MenuItem) {
    if (!confirm(`Delete ${it.name}?`)) return;
    try { await apiFetch(`/menu-items/${it.id}`, { method: "DELETE" }); void load(); } catch (e) { setError(errMsg(e)); }
  }
  function saveGroups(itemId: string, next: { name: string; required: boolean; options: string[] }[]) {
    const g = { ...groups, [itemId]: next };
    setGroups(g); localStorage.setItem("nahiq_custom_groups", JSON.stringify(g));
  }

  if (loading) return <Spinner />;
  if (!rid) return <Empty title="No restaurant selected" hint="Pick a restaurant on the dashboard first (stored in localStorage)." />;
  const catName = (it: MenuItem & { category_name?: string }) =>
    it.category_name ?? categories.find(c => c.id === it.category_id)?.name ?? it.category_id ?? "Uncategorised";
  const cats = [...new Set(items.map(catName))];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">Menu</h1>
        <div className="flex gap-2">
          <Button variant="outline" onClick={async () => { const next = items.map(i => ({ ...i, is_available: true })); setItems(next); await Promise.allSettled(items.filter(i => !i.is_available).map(i => apiFetch(`/menu-items/${i.id}`, { method: "PATCH", body: JSON.stringify({ is_available: true }) }))); void load(); }}>Enable all</Button>
          <Button onClick={() => { setEditing(null); setForm(EMPTY_FORM); setDialog(true); }}>+ Add item</Button>
        </div>
      </div>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      <p className="text-xs text-muted">Categories come from the restaurant&apos;s menu categories. Customisation groups are stored locally — see below.</p>
      {cats.map(cat => (
        <Card key={cat} className="p-4">
          <h2 className="mb-2 font-extrabold">{cat}</h2>
          <Table head={["Item", "Price", "Veg", "Prep", "Available", "Actions"]}>
            {items.filter(i => catName(i) === cat).map(it => (
              <tr key={it.id} className="border-b border-line align-top">
                <td className="px-3 py-2"><b>{it.name}</b><p className="text-xs text-muted">{it.description}</p>
                  <div className="mt-1 text-xs"><b>Customisation groups (local only):</b> {(groups[it.id] ?? []).map(g => `${g.name} (${g.required ? "required" : "optional"}): ${g.options.join(", ")}`).join(" · ") || "none"}
                    <button className="ml-2 font-bold text-royal underline cursor-pointer" onClick={() => {
                      const name = prompt("Group name (e.g. Size)"); if (!name) return;
                      const opts = (prompt("Options, comma separated (e.g. Small, Large)") ?? "").split(",").map(s => s.trim()).filter(Boolean);
                      saveGroups(it.id, [...(groups[it.id] ?? []), { name, required: false, options: opts }]);
                    }}>+ add group</button></div></td>
                <td className="px-3 py-2">{inr(it.price_paise)}</td>
                <td className="px-3 py-2">{it.is_veg ? <Badge status="READY">Veg</Badge> : <Badge status="REFUND_PENDING">Non-veg</Badge>}</td>
                <td className="px-3 py-2">{it.prep_minutes ?? "—"} min</td>
                <td className="px-3 py-2"><Toggle checked={it.is_available} onChange={() => void toggleAvail(it)} label={`Availability of ${it.name}`} /></td>
                <td className="px-3 py-2"><div className="flex gap-2">
                  <Button variant="outline" className="px-2 py-1 text-xs" onClick={() => { setEditing(it); setForm({ name: it.name, description: it.description ?? "", price: String((it.price_paise ?? 0) / 100), is_veg: it.is_veg, prep_minutes: String(it.prep_minutes ?? 15), image_url: it.image_url ?? "", category_id: it.category_id ?? "" }); setDialog(true); }}>Edit</Button>
                  <Button variant="danger" className="px-2 py-1 text-xs" onClick={() => void remove(it)}>Delete</Button></div></td>
              </tr>
            ))}
          </Table>
        </Card>
      ))}
      {!items.length && <Empty title="No menu items yet" hint="Add your first item — it is created via POST /restaurants/{id}/menu-items." />}
      <Dialog open={dialog} onOpenChange={setDialog} title={editing ? "Edit item" : "Add menu item"} wide>
        <div className="space-y-3">
          <div><Label>Name</Label><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
          <div><Label>Description</Label><Textarea rows={2} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Price (₹)</Label><Input type="number" min="0" step="0.01" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} /></div>
            <div><Label>Prep minutes</Label><Input type="number" min="1" value={form.prep_minutes} onChange={e => setForm({ ...form, prep_minutes: e.target.value })} /></div>
          </div>
          <div><Label>Category</Label>{categories.length ? <Select value={form.category_id || "__none__"} onValueChange={v => setForm({ ...form, category_id: v === "__none__" ? "" : v })} options={[{ value: "__none__", label: "Uncategorised" }, ...categories.map(c => ({ value: c.id, label: c.name }))]} /> : <Input value={form.category_id} onChange={e => setForm({ ...form, category_id: e.target.value })} placeholder="Optional numeric category ID" />}</div>
          <UploadField restaurantId={rid} kind="menu" label="Item photo" value={form.image_url} onChange={v => setForm({ ...form, image_url: v })} />
          <div><Label>Type</Label><Select value={form.is_veg ? "veg" : "nonveg"} onValueChange={v => setForm({ ...form, is_veg: v === "veg" })} options={[{ value: "veg", label: "Veg" }, { value: "nonveg", label: "Non-veg" }]} /></div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setDialog(false)}>Cancel</Button><Button disabled={!form.name || !form.price || busy} onClick={() => void save()}>{busy ? "Saving…" : "Save item"}</Button></div>
        </div>
      </Dialog>
    </div>
  );
}
