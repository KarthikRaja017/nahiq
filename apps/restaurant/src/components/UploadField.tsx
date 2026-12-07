"use client";
import { useRef, useState } from "react";
import { ApiError, authedApi, errMsg } from "@/lib/api";
import { Input, Label } from "@/components/ui";

type Kind = "menu" | "category" | "logo" | "cover" | "fssai" | "gallery" | "product" | "variant" | "addon" | "banner" | "offer" | "ad" | "cuisine" | "zone";

/**
 * Drag-and-drop upload (Supabase Storage, Option A): asks the backend for a
 * signed upload URL (POST /uploads/sign), PUTs the file straight to
 * Supabase, then reports the public URL. When storage is not configured
 * the backend answers 503 — the component says so plainly and falls back
 * to a manual URL input instead of failing.
 */
export default function UploadField({ restaurantId, kind, label, value, onChange, accept }: {
  restaurantId: string | number; kind: Kind; label: string;
  value: string; onChange: (url: string) => void;
  accept?: string;
}) {
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const isPdf = kind === "fssai";
  const acceptAttr = accept ?? (isPdf ? "application/pdf" : "image/jpeg,image/png,image/webp");
  const noRestaurant = !restaurantId || restaurantId === "0";

  if (noRestaurant) {
    // Onboarding a brand-new restaurant: there is no restaurant id to sign
    // an upload against yet. Paste a URL for now; upload from the dashboard
    // once the restaurant exists.
    return (
      <div>
        <Label>{label}</Label>
        <Input value={value} onChange={e => onChange(e.target.value)} placeholder="https://… (uploads unlock once the restaurant is created)" />
        <p className="mt-1 text-xs font-semibold text-muted">File upload unlocks after the restaurant is created — paste a URL for now.</p>
      </div>
    );
  }

  async function upload(file: File) {
    if (file.size > 5 * 1024 * 1024) { setMsg("File is too large — maximum 5 MB."); return; }
    if (isPdf && file.type !== "application/pdf") { setMsg("FSSAI certificates must be a PDF."); return; }
    if (!isPdf && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setMsg("Only JPEG, PNG or WebP images are accepted."); return;
    }
    setBusy(true); setMsg("");
    try {
      const signed = await authedApi().signUpload({
        restaurant_id: Number(restaurantId), kind, filename: file.name,
        content_type: file.type, size_bytes: file.size,
      });
      const put = await fetch(signed.signed_url, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
      if (!put.ok) throw new Error(`Upload failed (${put.status})`);
      onChange(signed.public_url);
      setMsg("Uploaded.");
    } catch (e) {
      if (e instanceof ApiError && e.status === 503) {
        setMsg("Storage is not configured on this server yet — paste a file URL below instead.");
      } else setMsg(errMsg(e));
    } finally { setBusy(false); }
  }

  return (
    <div>
      <Label>{label}</Label>
      <div
        onDragOver={e => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) void upload(f); }}
        onClick={() => inputRef.current?.click()}
        className={`cursor-pointer rounded-xl border-2 border-dashed px-3 py-4 text-center text-sm ${drag ? "border-royal bg-lavender" : "border-line bg-lavender/40"}`}
      >
        <input ref={inputRef} type="file" accept={acceptAttr} className="hidden"
          onChange={e => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
        {busy ? "Uploading…" : value
          ? (isPdf ? "Certificate uploaded — drop a new PDF or click to replace." : "Image uploaded — drop a new image or click to replace.")
          : "Drop a file here or click to choose"}
      </div>
      {value && !isPdf && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt="Upload preview" className="mt-2 h-20 w-auto rounded-xl border border-line object-cover" />
      )}
      {value && isPdf && <p className="mt-1 truncate text-xs text-muted">{value}</p>}
      <div className="mt-2"><Input value={value} onChange={e => onChange(e.target.value)} placeholder="https://… (or upload above)" onClick={e => e.stopPropagation()} /></div>
      {msg && <p className="mt-1 text-xs font-semibold text-muted">{msg}</p>}
    </div>
  );
}
