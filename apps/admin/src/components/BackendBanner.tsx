"use client";
import { useEffect, useState } from "react";
import { API_URL, checkBackend } from "@/lib/api";

export default function BackendBanner() {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => { checkBackend().then(setOk); }, []);
  if (ok !== false) return null;
  return (
    <div className="bg-amber-100 px-4 py-2 text-center text-sm font-semibold text-amber-900">
      Backend not reachable at {API_URL} — start it with <code>npm run dev:backend</code> from the repo root (uvicorn on port 8000). Pages below will show empty/error states until it responds.
    </div>
  );
}
