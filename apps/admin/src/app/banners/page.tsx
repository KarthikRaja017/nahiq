"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { Cloud, Upload } from "lucide-react";
import { ApiError, authedApi, errMsg, type ImageAsset } from "@/lib/api";
import { Button, Card, Empty, ErrorBox, Input, Label, Select, Spinner, Table } from "@/components/ui";

const CUISINE_PRESETS = ["South Indian", "North Indian", "Chinese", "Biryani", "Continental", "Fast Food", "Desserts"];

export default function BannersPage() {
  const [banners, setBanners] = useState<ImageAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState("");
  const [storageInfo, setStorageInfo] = useState<{ configured: boolean; bucket: string } | null>(null);
  const [form, setForm] = useState({ kind: "banner", owner_id: "home", url: "", alt_text: "", sort_order: "0" });
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, st] = await Promise.all([
        authedApi().listBanners(),
        authedApi().uploadStatus().catch(() => null),
      ]);
      setBanners(list);
      if (st) setStorageInfo({ configured: st.configured, bucket: st.bucket });
      setError("");
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function uploadToSupabase(file: File) {
    if (file.size > 5 * 1024 * 1024) {
      setUploadMsg("File is too large — maximum 5 MB.");
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setUploadMsg("Only JPEG, PNG or WebP images are accepted.");
      return;
    }
    setUploading(true);
    setUploadMsg("");
    try {
      const kind = (form.kind === "cuisine" || form.kind === "zone" ? form.kind : "banner") as "banner" | "cuisine" | "zone";
      const signed = await authedApi().signUpload({
        restaurant_id: 0,
        kind,
        filename: file.name,
        content_type: file.type,
        size_bytes: file.size,
      });
      const put = await fetch(signed.signed_url, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!put.ok) throw new Error(`Upload failed (${put.status})`);
      setForm((prev) => ({ ...prev, url: signed.public_url }));
      setUploadMsg("Uploaded to Supabase Storage.");
    } catch (e) {
      if (e instanceof ApiError && e.status === 503) {
        setUploadMsg("Supabase service key not configured yet — add SUPABASE_SERVICE_ROLE_KEY in backend/.env or paste an image URL.");
      } else {
        setUploadMsg(errMsg(e));
      }
    } finally {
      setUploading(false);
    }
  }

  async function create() {
    if (!form.url) return;
    setBusy(true);
    try {
      await authedApi().createBanner({
        owner_type: "platform",
        owner_id: form.owner_id,
        kind: form.kind,
        storage_path: form.url,
        url: form.url,
        alt_text: form.alt_text || undefined,
        sort_order: parseInt(form.sort_order || "0", 10),
      });
      setForm({ kind: form.kind, owner_id: form.kind === "cuisine" ? "" : "home", url: "", alt_text: "", sort_order: "0" });
      setUploadMsg("");
      void load();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await authedApi().deleteImage(id);
      void load();
    } catch (e) {
      setError(errMsg(e));
    }
  }

  if (loading) return <Spinner />;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-ink">Banners &amp; Category Images</h1>
          <p className="text-sm text-muted">
            Upload Home banners, Cuisine category photos, and Zone banners to Supabase Storage — the customer mobile app reads this live.
          </p>
        </div>
        {storageInfo && (
          <div
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold ring-1 ring-inset ${
              storageInfo.configured
                ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                : "bg-amber-50 text-amber-800 ring-amber-200"
            }`}
          >
            <Cloud size={14} />
            {storageInfo.configured
              ? `Supabase Bucket: ${storageInfo.bucket} (Ready)`
              : `Bucket ${storageInfo.bucket}: Add SUPABASE_SERVICE_ROLE_KEY in backend/.env`}
          </div>
        )}
      </div>

      {error && <ErrorBox message={error} onRetry={() => void load()} />}

      <Card className="p-5">
        <h2 className="text-base font-extrabold text-ink">Add Home Banner or Cuisine Image</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <Label>Kind</Label>
            <Select
              value={form.kind}
              onValueChange={(v) => setForm({ ...form, kind: v, owner_id: v === "cuisine" ? "South Indian" : "home" })}
              options={[
                { value: "banner", label: "Home banner" },
                { value: "cuisine", label: "Cuisine category image" },
                { value: "zone", label: "Zone banner" },
              ]}
            />
          </div>
          <div>
            <Label>Owner id {form.kind === "cuisine" ? "(exact cuisine name)" : ""}</Label>
            <Input
              value={form.owner_id}
              onChange={(e) => setForm({ ...form, owner_id: e.target.value })}
              placeholder={form.kind === "cuisine" ? "South Indian" : "home or zone id"}
            />
          </div>
          <div>
            <Label>Sort order</Label>
            <Input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: e.target.value })} />
          </div>
        </div>

        {form.kind === "cuisine" && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-muted">Quick cuisine pick:</span>
            {CUISINE_PRESETS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, owner_id: c, alt_text: c }))}
                className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                  form.owner_id === c ? "border-royal bg-lavender text-primary" : "border-line bg-white text-muted hover:bg-lavender/50"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        )}

        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <div>
            <Label>Upload file to Supabase bucket</Label>
            <div
              onClick={() => fileRef.current?.click()}
              className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line bg-lavender/40 px-4 py-4 text-sm font-semibold text-primary hover:border-royal"
            >
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadToSupabase(f);
                }}
              />
              <Upload size={16} />
              {uploading ? "Uploading to Supabase…" : "Choose image to upload to Supabase"}
            </div>
            {uploadMsg && <p className="mt-1.5 text-xs font-semibold text-muted">{uploadMsg}</p>}
          </div>
          <div className="space-y-3">
            <div>
              <Label>Image URL</Label>
              <Input
                value={form.url}
                onChange={(e) => setForm({ ...form, url: e.target.value })}
                placeholder="https://… (filled automatically after upload)"
              />
            </div>
            <div>
              <Label>Alt text</Label>
              <Input
                value={form.alt_text}
                onChange={(e) => setForm({ ...form, alt_text: e.target.value })}
                placeholder="Describe the image"
              />
            </div>
          </div>
        </div>

        {form.url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={form.url} alt="Preview" className="mt-3 h-32 w-auto rounded-xl border border-line object-cover" />
        )}
        <Button className="mt-4" disabled={!form.url || busy} onClick={() => void create()}>
          {busy ? "Saving…" : "Save platform image"}
        </Button>
      </Card>

      {banners.length ? (
        <Card className="p-4">
          <Table head={["Preview", "Kind", "Owner", "Alt text", "Order", ""]}>
            {banners.map((b) => (
              <tr key={b.id}>
                <td>
                  {b.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={b.url} alt={b.alt_text ?? ""} className="h-12 w-20 rounded-lg object-cover" />
                  ) : (
                    "—"
                  )}
                </td>
                <td className="font-bold">{b.kind}</td>
                <td className="font-mono text-xs">{b.owner_id}</td>
                <td>{b.alt_text ?? "—"}</td>
                <td>{b.sort_order}</td>
                <td>
                  <Button size="sm" variant="danger" onClick={() => void remove(b.id)}>
                    Remove
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      ) : (
        <Empty
          title="No platform images yet"
          hint="Upload a home banner or cuisine category image above — the mobile Home screen picks it up automatically."
        />
      )}
    </div>
  );
}
