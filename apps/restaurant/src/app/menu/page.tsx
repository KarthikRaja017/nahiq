"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { Clock, FolderPlus, Image as ImageIcon, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { apiFetch, authedApi, errMsg, type MenuItem } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { inr } from "@/lib/format";
import { Button, Card, Dialog, Empty, ErrorBox, Input, Label, Select, Spinner, Textarea, Toggle, cn } from "@/components/ui";
import UploadField from "@/components/UploadField";
import CustomisationBuilder from "@/components/CustomisationBuilder";

type Form = { name: string; description: string; price: string; is_veg: boolean; prep_minutes: string; image_url: string; category_id: string };
const EMPTY_FORM: Form = { name: "", description: "", price: "", is_veg: true, prep_minutes: "15", image_url: "", category_id: "" };

type Cat = { id: string; name: string; description?: string | null; image_url?: string | null; sort_order?: number };
type CatForm = { name: string; description: string; image_url: string; sort_order: string };
const EMPTY_CAT: CatForm = { name: "", description: "", image_url: "", sort_order: "0" };

type RawMenuItem = MenuItem & { prep_time_minutes?: number | null };
type MenuResponse =
  | RawMenuItem[]
  | {
      categories?: { id: number | string; name: string; description?: string | null; image_url?: string | null; sort_order?: number; items?: RawMenuItem[] }[];
      uncategorised?: RawMenuItem[];
      menu_items?: RawMenuItem[];
      menu?: RawMenuItem[];
    };

function normalizeMenu(res: MenuResponse): { items: (MenuItem & { category_name?: string })[]; categories: Cat[] } {
  const mapItem = (it: RawMenuItem, categoryName?: string): MenuItem & { category_name?: string } => ({
    ...it,
    id: String(it.id),
    category_id: it.category_id != null ? String(it.category_id) : null,
    prep_minutes: it.prep_minutes ?? it.prep_time_minutes ?? null,
    category_name: categoryName,
  });
  if (Array.isArray(res)) {
    return { items: res.map((it) => mapItem(it)), categories: [] };
  }
  if (Array.isArray(res?.categories)) {
    const categories: Cat[] = res.categories.map((c) => ({
      id: String(c.id),
      name: c.name,
      description: c.description ?? null,
      image_url: c.image_url ?? null,
      sort_order: c.sort_order ?? 0,
    }));
    const items = [
      ...res.categories.flatMap((c) => (c.items ?? []).map((it) => mapItem(it, c.name))),
      ...(res.uncategorised ?? []).map((it) => mapItem(it, "Uncategorised")),
    ];
    return { items, categories };
  }
  const list = res?.menu_items ?? res?.menu ?? [];
  return { items: Array.isArray(list) ? list.map((it) => mapItem(it)) : [], categories: [] };
}

/** Dish/category photo with a clean placeholder if the image fails to load. */
function Thumb({ src, alt, className }: { src?: string | null; alt: string; className: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className={cn("flex shrink-0 items-center justify-center border border-dashed border-line bg-lavender/40 text-muted", className)}>
        <ImageIcon size={18} />
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} onError={() => setFailed(true)} className={cn("shrink-0 border border-line object-cover", className)} />
  );
}

export default function MenuPage() {
  const [items, setItems] = useState<(MenuItem & { category_name?: string })[]>([]);
  const [categories, setCategories] = useState<Cat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(false);
  const [editing, setEditing] = useState<MenuItem | null>(null);
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [catDialog, setCatDialog] = useState(false);
  const [editingCat, setEditingCat] = useState<Cat | null>(null);
  const [catForm, setCatForm] = useState<CatForm>(EMPTY_CAT);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [activeCat, setActiveCat] = useState("All");
  const rid = restaurantId();

  const load = useCallback(async () => {
    if (!rid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const raw = await apiFetch<MenuResponse>(`/restaurants/${rid}/menu`).catch(
        () => authedApi().getRestaurant(rid) as Promise<MenuResponse>
      );
      const normalized = normalizeMenu(raw);
      setItems(normalized.items);
      setCategories(normalized.categories);
      setError("");
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [rid]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    setBusy(true);
    try {
      const catId = form.category_id && /^\d+$/.test(form.category_id.trim()) ? Number(form.category_id.trim()) : undefined;
      const payload = {
        name: form.name,
        description: form.description,
        price_paise: Math.round(parseFloat(form.price || "0") * 100),
        is_veg: form.is_veg,
        prep_time_minutes: parseInt(form.prep_minutes || "15", 10),
        image_url: form.image_url || undefined,
        category_id: catId,
      };
      if (editing) await apiFetch(`/menu-items/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      else await apiFetch(`/restaurants/${rid}/menu-items`, { method: "POST", body: JSON.stringify(payload) });
      setDialog(false);
      setEditing(null);
      setForm(EMPTY_FORM);
      void load();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveCategory() {
    if (!rid || !catForm.name.trim()) return;
    setBusy(true);
    try {
      const payload = {
        name: catForm.name.trim(),
        description: catForm.description.trim() || null,
        image_url: catForm.image_url.trim() || null,
        sort_order: parseInt(catForm.sort_order || "0", 10),
      };
      if (editingCat) {
        await authedApi().updateMenuCategory(editingCat.id, payload);
      } else {
        await authedApi().createMenuCategory(rid, payload);
      }
      setCatDialog(false);
      setEditingCat(null);
      setCatForm(EMPTY_CAT);
      void load();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function deleteCategory(cat: Cat) {
    if (!confirm(`Delete category "${cat.name}"? Items in it will become uncategorised.`)) return;
    try {
      await authedApi().deleteMenuCategory(cat.id);
      void load();
    } catch (e) {
      setError(errMsg(e));
    }
  }

  async function toggleAvail(it: MenuItem) {
    try {
      await apiFetch(`/menu-items/${it.id}`, { method: "PATCH", body: JSON.stringify({ is_available: !it.is_available }) });
      void load();
    } catch (e) {
      setError(errMsg(e));
    }
  }

  async function remove(it: MenuItem) {
    if (!confirm(`Delete ${it.name}?`)) return;
    try {
      await apiFetch(`/menu-items/${it.id}`, { method: "DELETE" });
      void load();
    } catch (e) {
      setError(errMsg(e));
    }
  }

  if (loading) return <Spinner />;
  if (!rid) return <Empty title="No restaurant selected" hint="Pick a restaurant on the dashboard first (stored in localStorage)." />;

  const catName = (it: MenuItem & { category_name?: string }) =>
    it.category_name ?? categories.find((c) => c.id === it.category_id)?.name ?? it.category_id ?? "Uncategorised";
  const cats = [...new Set([...categories.map((c) => c.name), ...items.map(catName)])];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">Menu</h1>
          <p className="text-sm text-muted">
            {items.length} item{items.length === 1 ? "" : "s"} · {items.filter((i) => i.is_available).length} available ·{" "}
            {categories.length} categor{categories.length === 1 ? "y" : "ies"} — photos show on the customer app.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setEditingCat(null);
              setCatForm(EMPTY_CAT);
              setCatDialog(true);
            }}
          >
            <FolderPlus size={15} /> Add category
          </Button>
          <Button
            variant="outline"
            onClick={async () => {
              const next = items.map((i) => ({ ...i, is_available: true }));
              setItems(next);
              await Promise.allSettled(
                items.filter((i) => !i.is_available).map((i) => apiFetch(`/menu-items/${i.id}`, { method: "PATCH", body: JSON.stringify({ is_available: true }) }))
              );
              void load();
            }}
          >
            Enable all
          </Button>
          <Button
            onClick={() => {
              setEditing(null);
              setForm(EMPTY_FORM);
              setDialog(true);
            }}
          >
            <Plus size={15} /> Add item
          </Button>
        </div>
      </div>

      {error && <ErrorBox message={error} onRetry={() => void load()} />}

      {/* Search + category filter */}
      <div className="space-y-3">
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dishes…"
            className="rounded-full py-2.5 pl-10"
            aria-label="Search menu items"
          />
        </div>
        <div className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <div className="flex min-w-max gap-2">
            {["All", ...cats].map((cat) => (
              <button
                key={cat}
                onClick={() => setActiveCat(cat)}
                aria-pressed={activeCat === cat}
                className={cn(
                  "cursor-pointer rounded-full border px-4 py-1.5 text-[13px] font-extrabold transition-[background-color,color,border-color] duration-150",
                  activeCat === cat
                    ? "border-primary bg-primary text-white"
                    : "border-line bg-white text-muted hover:border-royal/40 hover:text-ink"
                )}
              >
                {cat}
                {cat !== "All" && (
                  <span className="ml-1.5 tabular-nums opacity-70">
                    {items.filter((i) => catName(i) === cat).length}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Categories strip with image upload status */}
      <Card className="p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-ink">Categories ({categories.length})</h2>
          <span className="text-xs text-muted">Click edit to add or replace a category photo</span>
        </div>
        {categories.length ? (
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((c) => (
              <div
                key={c.id}
                className="flex items-center gap-3 rounded-xl border border-line/80 bg-[var(--color-surface)] p-2.5"
              >
                <Thumb src={c.image_url} alt={c.name} className="h-12 w-12 rounded-xl" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-ink">{c.name}</p>
                  <p className="truncate text-xs text-muted">
                    {items.filter((i) => i.category_id === c.id).length} items · {c.image_url ? "Photo set" : "No photo yet"}
                  </p>
                </div>
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingCat(c);
                      setCatForm({
                        name: c.name,
                        description: c.description ?? "",
                        image_url: c.image_url ?? "",
                        sort_order: String(c.sort_order ?? 0),
                      });
                      setCatDialog(true);
                    }}
                  >
                    <Pencil size={12} />
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void deleteCategory(c)}>
                    <Trash2 size={13} className="text-red-600" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-xs text-muted">No categories created yet. Add one to group dishes and upload category photos.</p>
        )}
      </Card>

      {cats
        .filter((cat) => activeCat === "All" || cat === activeCat)
        .map((cat) => {
          const catItems = items.filter(
            (i) =>
              catName(i) === cat &&
              (!query.trim() || i.name.toLowerCase().includes(query.trim().toLowerCase()))
          );
          if (!catItems.length) return null;
          const catObj = categories.find((c) => c.name === cat);
          return (
            <section key={cat} aria-label={cat}>
              <div className="mb-2.5 flex items-center gap-2.5 px-0.5">
                {catObj?.image_url && <Thumb src={catObj.image_url} alt="" className="h-8 w-8 rounded-lg" />}
                <h2 className="text-base font-extrabold text-ink">{cat}</h2>
                <span className="rounded-full bg-lavender px-2 py-0.5 text-[11px] font-extrabold text-primary tabular-nums">
                  {catItems.length}
                </span>
                <span className="text-xs font-semibold text-muted">
                  {catItems.filter((i) => i.is_available).length} available
                </span>
              </div>
              <Card className="divide-y divide-line/60 overflow-hidden">
                {catItems.map((it) => (
                  <div
                    key={it.id}
                    className={cn(
                      "flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-lavender/25 sm:gap-4",
                      !it.is_available && "opacity-60"
                    )}
                  >
                    <Thumb src={it.image_url} alt={it.name} className="h-14 w-14 rounded-2xl sm:h-16 sm:w-16" />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate text-[15px] font-extrabold text-ink">
                        <span
                          className={cn(
                            "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[4px] border-2",
                            it.is_veg ? "border-emerald-600" : "border-red-700"
                          )}
                          title={it.is_veg ? "Veg" : "Non-veg"}
                          aria-label={it.is_veg ? "Veg" : "Non-veg"}
                        >
                          <span className={cn("h-1.5 w-1.5 rounded-full", it.is_veg ? "bg-emerald-600" : "bg-red-700")} />
                        </span>
                        <span className="truncate">{it.name}</span>
                      </p>
                      {it.description && <p className="mt-0.5 line-clamp-1 text-xs text-muted">{it.description}</p>}
                      <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[13px]">
                        <span className="font-extrabold tabular-nums text-ink">{inr(it.price_paise)}</span>
                        {it.prep_minutes != null && (
                          <span className="inline-flex items-center gap-1 font-semibold text-muted">
                            <Clock size={12} /> {it.prep_minutes} min
                          </span>
                        )}
                        <span className={cn("font-bold", it.is_available ? "text-emerald-700" : "text-muted")}>
                          {it.is_available ? "Available" : "Unavailable"}
                        </span>
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2 sm:flex-row sm:items-center">
                      <Toggle
                        checked={it.is_available}
                        onChange={() => void toggleAvail(it)}
                        label={`Availability of ${it.name}`}
                      />
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`Edit ${it.name}`}
                          onClick={() => {
                            setEditing(it);
                            setForm({
                              name: it.name,
                              description: it.description ?? "",
                              price: String((it.price_paise ?? 0) / 100),
                              is_veg: it.is_veg,
                              prep_minutes: String(it.prep_minutes ?? 15),
                              image_url: it.image_url ?? "",
                              category_id: it.category_id ?? "",
                            });
                            setDialog(true);
                          }}
                        >
                          <Pencil size={13} /> <span className="hidden sm:inline">Edit</span>
                        </Button>
                        <Button size="sm" variant="ghost" aria-label={`Delete ${it.name}`} onClick={() => void remove(it)}>
                          <Trash2 size={14} className="text-red-600" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </Card>
            </section>
          );
        })}

      {items.length > 0 &&
        query.trim() &&
        !items.some((i) => i.name.toLowerCase().includes(query.trim().toLowerCase())) && (
          <Empty title={`No dishes match “${query.trim()}”`} hint="Try a different search, or clear it to see the full menu." />
        )}

      {!items.length && (
        <Empty title="No menu items yet" hint="Add your first item — upload its food photo straight to Supabase Storage." />
      )}

      <CustomisationBuilder restaurantId={rid} items={items} />

      {/* Item modal */}
      <Dialog open={dialog} onOpenChange={setDialog} title={editing ? "Edit item" : "Add menu item"} wide>
        <div className="space-y-3">
          <div>
            <Label>Name</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <Label>Description</Label>
            <Textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Price (₹)</Label>
              <Input type="number" min="0" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
            </div>
            <div>
              <Label>Prep minutes</Label>
              <Input type="number" min="1" value={form.prep_minutes} onChange={(e) => setForm({ ...form, prep_minutes: e.target.value })} />
            </div>
          </div>
          <div>
            <Label>Category</Label>
            {categories.length ? (
              <Select
                value={form.category_id || "__none__"}
                onValueChange={(v) => setForm({ ...form, category_id: v === "__none__" ? "" : v })}
                options={[{ value: "__none__", label: "Uncategorised" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
              />
            ) : (
              <Input value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} placeholder="Optional numeric category ID" />
            )}
          </div>
          <UploadField restaurantId={rid} kind="menu" label="Dish photo (Supabase bucket)" value={form.image_url} onChange={(v) => setForm({ ...form, image_url: v })} />
          <div>
            <Label>Type</Label>
            <Select
              value={form.is_veg ? "veg" : "nonveg"}
              onValueChange={(v) => setForm({ ...form, is_veg: v === "veg" })}
              options={[{ value: "veg", label: "Veg" }, { value: "nonveg", label: "Non-veg" }]}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDialog(false)}>
              Cancel
            </Button>
            <Button disabled={!form.name || !form.price || busy} onClick={() => void save()}>
              {busy ? "Saving…" : "Save item"}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Category modal */}
      <Dialog open={catDialog} onOpenChange={setCatDialog} title={editingCat ? "Edit category" : "Add menu category"} wide>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Label>Category name</Label>
              <Input value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} placeholder="e.g. Tiffin, Biryani, Starters" />
            </div>
            <div>
              <Label>Sort order</Label>
              <Input type="number" value={catForm.sort_order} onChange={(e) => setCatForm({ ...catForm, sort_order: e.target.value })} />
            </div>
          </div>
          <div>
            <Label>Description</Label>
            <Input value={catForm.description} onChange={(e) => setCatForm({ ...catForm, description: e.target.value })} placeholder="Optional short description" />
          </div>
          <UploadField
            restaurantId={rid}
            kind="category"
            label="Category food photo (Supabase bucket)"
            value={catForm.image_url}
            onChange={(v) => setCatForm({ ...catForm, image_url: v })}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCatDialog(false)}>
              Cancel
            </Button>
            <Button disabled={!catForm.name.trim() || busy} onClick={() => void saveCategory()}>
              {busy ? "Saving…" : "Save category"}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
