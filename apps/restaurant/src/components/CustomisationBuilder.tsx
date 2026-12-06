"use client";
import { useCallback, useEffect, useState } from "react";
import { authedApi, errMsg, type CustomizationGroup, type CustomizationTemplate, type MenuItem } from "@/lib/api";
import { inr } from "@/lib/format";
import { Badge, Button, Card, Dialog, Empty, ErrorBox, Input, Label, Select, Spinner, Toggle } from "./ui";

/** Module 2 — Customisation Builder. Groups/options/conditions/templates
 *  are real API objects (Phase 1 customisation engine). Attaching a
 *  template COPIES its groups, so later edits are independent. */
export default function CustomisationBuilder({ restaurantId, items }: { restaurantId: string; items: MenuItem[] }) {
  const [groups, setGroups] = useState<CustomizationGroup[]>([]);
  const [templates, setTemplates] = useState<CustomizationTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [attachItemId, setAttachItemId] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [form, setForm] = useState({ name: "", description: "", selection_type: "single", required: false, min_selections: "0", max_selections: "1", options: "" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [g, t] = await Promise.all([
        authedApi().listCustomizationGroups(restaurantId),
        authedApi().listCustomizationTemplates(restaurantId),
      ]);
      setGroups(g);
      setTemplates(t);
      setError("");
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, [restaurantId]);
  useEffect(() => { void load(); }, [load]);

  async function createGroup() {
    setBusy(true);
    try {
      const options = form.options.split(",").map((s) => s.trim()).filter(Boolean).map((name) => ({ name, extra_price_paise: 0 }));
      await authedApi().createCustomizationGroup(restaurantId, {
        name: form.name, description: form.description || undefined,
        selection_type: form.selection_type, required: form.required,
        min_selections: parseInt(form.min_selections || "0", 10) || 0,
        max_selections: form.selection_type === "single" ? 1 : (parseInt(form.max_selections || "1", 10) || undefined),
        options,
      });
      setDialog(false);
      setForm({ name: "", description: "", selection_type: "single", required: false, min_selections: "0", max_selections: "1", options: "" });
      void load();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  async function toggleGroup(g: CustomizationGroup) {
    try { await authedApi().updateCustomizationGroup(g.id, { is_active: !g.is_active }); void load(); }
    catch (e) { setError(errMsg(e)); }
  }

  async function moveGroup(g: CustomizationGroup, dir: -1 | 1) {
    const sorted = [...groups].sort((a, b) => a.display_order - b.display_order);
    const i = sorted.findIndex((x) => x.id === g.id);
    const j = i + dir;
    if (j < 0 || j >= sorted.length) return;
    try {
      await authedApi().updateCustomizationGroup(g.id, { display_order: sorted[j].display_order });
      await authedApi().updateCustomizationGroup(sorted[j].id, { display_order: g.display_order });
      void load();
    } catch (e) { setError(errMsg(e)); }
  }

  async function addOption(g: CustomizationGroup) {
    const name = prompt("Option name (e.g. Extra cheese)");
    if (!name) return;
    const price = prompt("Extra price in ₹ (0 for free)", "0") ?? "0";
    try {
      await authedApi().addCustomizationOption(g.id, { name, extra_price_paise: Math.round(parseFloat(price || "0") * 100) });
      void load();
    } catch (e) { setError(errMsg(e)); }
  }

  async function attachGroup(g: CustomizationGroup) {
    if (!attachItemId) { setError("Pick a menu item to attach this group to."); return; }
    try {
      await authedApi().attachCustomizationGroup(attachItemId, g.id);
      setError("");
      alert(`Attached “${g.name}” to the selected item.`);
    } catch (e) { setError(errMsg(e)); }
  }

  async function saveTemplate() {
    if (!templateName.trim()) { setError("Give the template a name first."); return; }
    try {
      await authedApi().createCustomizationTemplate(restaurantId, { name: templateName.trim(), group_ids: groups.map((g) => g.id) });
      setTemplateName("");
      void load();
    } catch (e) { setError(errMsg(e)); }
  }

  async function attachTemplate(t: CustomizationTemplate) {
    if (!attachItemId) { setError("Pick a menu item to attach the template to."); return; }
    try {
      const res = await authedApi().attachCustomizationTemplate(restaurantId, t.id, [Number(attachItemId)]);
      setError("");
      alert(`Template “${t.name}” copied to the item (${res.attached.length} group(s)). Later edits are independent.`);
    } catch (e) { setError(errMsg(e)); }
  }

  if (loading) return <Spinner />;
  const preview = groups.find((g) => g.id === previewId);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold">Customisation Builder</h2>
          <p className="text-sm text-muted">Groups, options and conditional questions for your menu items — saved on the server, not on this device.</p>
        </div>
        <Button onClick={() => setDialog(true)}>+ New group</Button>
      </div>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}

      <Card className="p-4">
        <Label>Attach to menu item</Label>
        <div className="mt-2 flex flex-wrap gap-2">
          <Select value={attachItemId || "__none__"} onValueChange={(v) => setAttachItemId(v === "__none__" ? "" : v)} options={[{ value: "__none__", label: "Pick a menu item…" }, ...items.map((i) => ({ value: String(i.id), label: i.name }))]} />
          <Input value={templateName} onChange={(e) => setTemplateName(e.target.value)} placeholder="Template name (e.g. Combo template)" />
          <Button variant="outline" onClick={() => void saveTemplate()}>Save all groups as template</Button>
        </div>
        {templates.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {templates.map((t) => (
              <span key={t.id} className="flex items-center gap-2 rounded-full border border-line bg-lavender px-3 py-1 text-xs font-semibold">
                {t.name} ({t.group_ids.length} groups)
                <button className="font-bold text-royal underline cursor-pointer" onClick={() => void attachTemplate(t)}>Attach copy</button>
              </span>
            ))}
          </div>
        )}
      </Card>

      {groups.length === 0 ? (
        <Empty title="No customisation groups yet" hint="Create a group — e.g. “Choose a drink” (required, single) with Coke / Pepsi — then attach it to a menu item." />
      ) : (
        groups.map((g) => (
          <Card key={g.id} className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-extrabold">{g.name} {g.required ? <Badge status="READY">Required</Badge> : <Badge status="REFUND_PENDING">Optional</Badge>} {!g.is_active && <Badge status="CANCELLED">Disabled</Badge>}</p>
                <p className="text-sm text-muted">{g.selection_type} · min {g.min_selections}{g.max_selections ? ` · max ${g.max_selections}` : ""}{g.description ? ` · ${g.description}` : ""}</p>
                <p className="mt-1 text-sm">
                  {(g.options ?? []).map((o) => `${o.name}${o.extra_price_paise ? ` (+${inr(o.extra_price_paise)})` : ""}${o.is_available ? "" : " (unavailable)"}`).join(" · ") || "No options yet"}
                </p>
                {(g.conditions ?? []).length > 0 && (
                  <p className="mt-1 text-xs text-muted">
                    Shown only when: {(g.conditions ?? []).map((c) => `${c.operator === "not_selected" ? "NOT " : ""}option ${c.depends_on_option_id ?? c.depends_on_group_id} selected`).join(", ")}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" className="px-2 py-1 text-xs" onClick={() => moveGroup(g, -1)}>↑</Button>
                <Button variant="outline" className="px-2 py-1 text-xs" onClick={() => moveGroup(g, 1)}>↓</Button>
                <Button variant="outline" className="px-2 py-1 text-xs" onClick={() => void addOption(g)}>+ Option</Button>
                <Button variant="outline" className="px-2 py-1 text-xs" onClick={() => setPreviewId(g.id)}>Preview</Button>
                <Button variant="outline" className="px-2 py-1 text-xs" onClick={() => void attachGroup(g)}>Attach to item</Button>
                <Toggle checked={g.is_active} onChange={() => void toggleGroup(g)} label={`Enable ${g.name}`} />
              </div>
            </div>
          </Card>
        ))
      )}

      <Dialog open={dialog} onOpenChange={setDialog} title="New customisation group">
        <div className="space-y-3">
          <div><Label>Name</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Choose a drink" /></div>
          <div><Label>Description (optional)</Label><Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Selection type</Label><Select value={form.selection_type} onValueChange={(v) => setForm({ ...form, selection_type: v })} options={[{ value: "single", label: "Single choice" }, { value: "multi", label: "Multiple choice" }, { value: "text", label: "Free text" }]} /></div>
            <div><Label>Max selections</Label><Input type="number" min="1" value={form.max_selections} onChange={(e) => setForm({ ...form, max_selections: e.target.value })} disabled={form.selection_type === "single"} /></div>
          </div>
          <div><Label>Options (comma separated)</Label><Input value={form.options} onChange={(e) => setForm({ ...form, options: e.target.value })} placeholder="e.g. Coke, Pepsi, Sprite" /></div>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={form.required} onChange={(e) => setForm({ ...form, required: e.target.checked })} /> Required — the customer must answer before adding to cart</label>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setDialog(false)}>Cancel</Button><Button disabled={!form.name || busy} onClick={() => void createGroup()}>{busy ? "Saving…" : "Create group"}</Button></div>
        </div>
      </Dialog>

      <Dialog open={preview !== undefined && preview !== null} onOpenChange={(v) => { if (!v) setPreviewId(null); }} title={preview ? `Customer preview — ${preview.name}` : "Preview"}>
        {preview && (
          <div>
            <p className="text-sm text-muted">This is how the group appears in the mobile Customise sheet — required first, options with extra prices, and conditional groups hidden until their condition is met.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {(preview.options ?? []).map((o) => (
                <span key={o.id} className="rounded-xl border border-line bg-lavender px-3 py-2 text-sm font-semibold">
                  {o.name}{o.extra_price_paise ? ` (+${inr(o.extra_price_paise)})` : ""}
                </span>
              ))}
            </div>
            <p className="mt-3 text-sm">{preview.required ? "Required — the customer cannot add the item without choosing." : "Optional."} {preview.selection_type === "multi" ? `Up to ${preview.max_selections ?? "—"} selections.` : ""}</p>
          </div>
        )}
      </Dialog>
    </div>
  );
}
