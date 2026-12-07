"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { Camera, CheckCircle2, Cloud, Image as ImageIcon, Trash2 } from "lucide-react";
import { authedApi, errMsg, type ImageAsset, type ScopedRestaurant } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { Badge, Button, Card, Empty, ErrorBox, Input, Label, Spinner, Textarea } from "@/components/ui";
import UploadField from "@/components/UploadField";
import FssaiRenewalForm from "@/components/FssaiRenewalForm";

export default function SettingsPage() {
  const [rid, setRid] = useState("");
  const [restaurant, setRestaurant] = useState<(ScopedRestaurant & { logo_url?: string | null; cover_url?: string | null }) | null>(null);
  const [coverUrl, setCoverUrl] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [logoAssetId, setLogoAssetId] = useState<string | null>(null);
  const [gallery, setGallery] = useState<ImageAsset[]>([]);
  const [newGalleryUrl, setNewGalleryUrl] = useState("");
  const [description, setDescription] = useState("");
  const [cuisineType, setCuisineType] = useState("");
  const [avgPrep, setAvgPrep] = useState("20");
  const [storageInfo, setStorageInfo] = useState<{ configured: boolean; bucket: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadMedia = useCallback(async (id: string) => {
    try {
      const [imgs, st] = await Promise.all([
        authedApi().listImages("restaurant", id),
        authedApi().uploadStatus().catch(() => null),
      ]);
      const logo = imgs.find((i) => i.kind === "logo");
      setLogoUrl(logo?.url ?? "");
      setLogoAssetId(logo?.id ?? null);
      setGallery(imgs.filter((i) => i.kind === "gallery"));
      if (st) setStorageInfo({ configured: st.configured, bucket: st.bucket });
    } catch {
      /* optional media metadata */
    }
  }, []);

  useEffect(() => {
    async function load() {
      let id = restaurantId();
      if (!id) {
        try {
          id = String((await authedApi().getMyScope()).my_restaurants?.[0]?.id ?? "");
        } catch {
          /* ignore */
        }
      }
      if (!id) {
        setLoading(false);
        setError("No restaurant selected yet — open the dashboard first.");
        return;
      }
      setRid(id);
      try {
        const r = (await authedApi().getRestaurant(id)) as unknown as ScopedRestaurant & {
          logo_url?: string | null;
          cover_url?: string | null;
        };
        setRestaurant(r);
        setCoverUrl(r.image_url ?? r.cover_url ?? "");
        setDescription(r.description ?? "");
        setCuisineType(r.cuisine_type ?? "");
        setAvgPrep(String(r.avg_prep_time_minutes ?? 20));
        await loadMedia(id);
      } catch (e) {
        setError(errMsg(e));
      }
      setLoading(false);
    }
    void load();
  }, [loadMedia]);

  async function saveProfileAndCover() {
    if (!rid) return;
    setSaving(true);
    setSavedMsg("");
    setError("");
    try {
      const updated = await authedApi().updateRestaurant(rid, {
        image_url: coverUrl.trim() || null,
        description: description.trim() || null,
        cuisine_type: cuisineType.trim() || null,
        avg_prep_time_minutes: parseInt(avgPrep || "20", 10),
      });
      setRestaurant((prev) => (prev ? { ...prev, ...updated } : updated));
      if (logoUrl.trim()) {
        if (logoAssetId) {
          await authedApi().deleteImage(logoAssetId).catch(() => {});
        }
        const created = await authedApi().createImage({
          owner_type: "restaurant",
          owner_id: rid,
          kind: "logo",
          storage_path: logoUrl.trim(),
          url: logoUrl.trim(),
          alt_text: `${restaurant?.name ?? "Restaurant"} logo`,
        });
        setLogoAssetId(created.id);
      }
      setSavedMsg("Storefront media & profile saved.");
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setSaving(false);
    }
  }

  async function addGalleryImage(url: string) {
    if (!rid || !url.trim()) return;
    setError("");
    try {
      await authedApi().createImage({
        owner_type: "restaurant",
        owner_id: rid,
        kind: "gallery",
        storage_path: url.trim(),
        url: url.trim(),
        alt_text: `${restaurant?.name ?? "Restaurant"} food photo`,
      });
      setNewGalleryUrl("");
      await loadMedia(rid);
    } catch (e) {
      setError(errMsg(e));
    }
  }

  async function removeGalleryImage(id: string) {
    try {
      await authedApi().deleteImage(id);
      await loadMedia(rid);
    } catch (e) {
      setError(errMsg(e));
    }
  }

  if (loading) return <Spinner />;
  if (!restaurant) return <Empty title="No restaurant selected" hint="Open the dashboard first so your restaurant is picked." />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-ink">Storefront &amp; Settings</h1>
          <p className="text-sm text-muted">Upload your restaurant cover photo, logo, and gallery images for the customer app.</p>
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
              : `Supabase Bucket (${storageInfo.bucket}): Add SUPABASE_SERVICE_ROLE_KEY in backend/.env`}
          </div>
        )}
      </div>

      {error && <ErrorBox message={error} onRetry={() => location.reload()} />}
      {savedMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          <CheckCircle2 size={16} /> {savedMsg}
        </div>
      )}

      {/* Storefront Media & Home Card Photo */}
      <Card className="p-5">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-lavender text-primary">
            <Camera size={16} />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-ink">Home Card Cover, Logo &amp; Profile</h2>
            <p className="text-xs text-muted">
              Your Cover Photo appears on all Customer Home, Explore, and Restaurant Detail cards (stored in Supabase Storage).
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          <UploadField
            restaurantId={rid}
            kind="cover"
            label="Restaurant Cover / Home Card Image"
            value={coverUrl}
            onChange={setCoverUrl}
          />
          <UploadField
            restaurantId={rid}
            kind="logo"
            label="Restaurant Logo"
            value={logoUrl}
            onChange={setLogoUrl}
          />
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Label>Cuisines (comma-separated)</Label>
            <Input
              value={cuisineType}
              onChange={(e) => setCuisineType(e.target.value)}
              placeholder="South Indian, Biryani, Fast Food"
            />
          </div>
          <div>
            <Label>Avg prep time (minutes)</Label>
            <Input type="number" min="1" max="240" value={avgPrep} onChange={(e) => setAvgPrep(e.target.value)} />
          </div>
          <div className="sm:col-span-3">
            <Label>Short description</Label>
            <Textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Freshly prepared South Indian tiffins and meals for quick pickup."
            />
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <Button disabled={saving} onClick={() => void saveProfileAndCover()}>
            {saving ? "Saving…" : "Save storefront media & profile"}
          </Button>
        </div>
      </Card>

      {/* Food & Kitchen Gallery */}
      <Card className="p-5">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-50 text-accent">
            <ImageIcon size={16} />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-ink">Food &amp; Kitchen Gallery</h2>
            <p className="text-xs text-muted">Upload extra food photos to showcase dishes on your storefront.</p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <UploadField
            restaurantId={rid}
            kind="gallery"
            label="Add gallery photo"
            value={newGalleryUrl}
            onChange={(url) => setNewGalleryUrl(url)}
          />
          <Button
            variant="orange"
            disabled={!newGalleryUrl.trim()}
            onClick={() => void addGalleryImage(newGalleryUrl)}
          >
            Add to gallery
          </Button>
        </div>

        {gallery.length > 0 && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
            {gallery.map((g) => (
              <div key={g.id} className="group relative overflow-hidden rounded-xl border border-line bg-lavender/30">
                {g.url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={g.url} alt={g.alt_text ?? "Food gallery"} className="h-28 w-full object-cover" />
                )}
                <button
                  type="button"
                  onClick={() => void removeGalleryImage(g.id)}
                  aria-label="Remove photo"
                  className="absolute right-1.5 top-1.5 cursor-pointer rounded-lg bg-white/90 p-1.5 text-red-600 shadow hover:bg-red-50"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Compliance details */}
      <Card className="p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-ink">Compliance &amp; Account Details</h2>
          <Badge status={restaurant.verification_status} />
        </div>
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div className="flex justify-between rounded-xl bg-[var(--color-surface)] px-3 py-2">
            <dt className="text-muted">Name</dt>
            <dd className="font-bold text-ink">{restaurant.name}</dd>
          </div>
          <div className="flex justify-between rounded-xl bg-[var(--color-surface)] px-3 py-2">
            <dt className="text-muted">City / Area</dt>
            <dd className="font-semibold text-ink">{[restaurant.city, restaurant.area].filter(Boolean).join(" · ") || "—"}</dd>
          </div>
          <div className="flex justify-between rounded-xl bg-[var(--color-surface)] px-3 py-2">
            <dt className="text-muted">Phone</dt>
            <dd className="font-semibold text-ink">{restaurant.phone ?? "—"}</dd>
          </div>
          <div className="flex justify-between rounded-xl bg-[var(--color-surface)] px-3 py-2">
            <dt className="text-muted">Email</dt>
            <dd className="font-semibold text-ink">{restaurant.email ?? "—"}</dd>
          </div>
          <div className="flex justify-between rounded-xl bg-[var(--color-surface)] px-3 py-2">
            <dt className="text-muted">FSSAI licence</dt>
            <dd className="font-mono text-xs font-bold text-ink">{restaurant.fssai_license_number ?? "—"}</dd>
          </div>
          <div className="flex justify-between rounded-xl bg-[var(--color-surface)] px-3 py-2">
            <dt className="text-muted">GSTIN</dt>
            <dd className="font-mono text-xs font-bold text-ink">{restaurant.gstin ?? "—"}</dd>
          </div>
        </dl>
      </Card>

      <FssaiRenewalForm restaurantId={rid} currentExpiry={restaurant.fssai_valid_until ?? undefined} />

      <Card className="p-5">
        <h2 className="text-base font-extrabold text-ink">Quick links</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => window.location.assign("/menu")}>
            Menu &amp; Category Photos
          </Button>
          <Button variant="outline" onClick={() => window.location.assign("/availability")}>
            Availability &amp; hours
          </Button>
          <Button variant="outline" onClick={() => window.location.assign("/kitchen")}>
            Kitchen &amp; Pickup
          </Button>
          <Button variant="outline" onClick={() => window.location.assign("/staff")}>
            Staff
          </Button>
          <Button variant="outline" onClick={() => window.location.assign("/subscription")}>
            Subscription
          </Button>
        </div>
      </Card>
    </div>
  );
}
