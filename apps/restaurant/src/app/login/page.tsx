"use client";
import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { authedApi, errMsg, saveAuth } from "@/lib/api";
import { Button, Card, Input, Label } from "@/components/ui";
import BackendBanner from "@/components/BackendBanner";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      const r = await authedApi().login(email.trim(), password);
      if (r.user.role === "shop_owner") {
        localStorage.removeItem("nahiq_support_view");
        saveAuth(r.access_token, r.user);
        router.replace("/");
      } else if (r.user.role === "super_admin") {
        // Read-only support view (banner in Shell; writes refuse client-side).
        localStorage.setItem("nahiq_support_view", "1");
        saveAuth(r.access_token, r.user);
        router.replace("/");
      } else {
        setError(r.user.role === "customer"
          ? "Signed in as a Customer — customers use the NahiQ mobile app, not the Restaurant Portal."
          : `Signed in as ${r.user.role.replace(/_/g, " ")} — City Managers and Key Account Managers use the admin app (apps/admin, :3002 in local dev), not the Restaurant Portal.`);
      }
    } catch (e2) { setError(errMsg(e2)); } finally { setBusy(false); }
  }
  return (
    <div className="mx-auto flex min-h-[80vh] max-w-md flex-col justify-center">
      <BackendBanner />
      <div className="mb-6 text-center"><Image src="/brand_assets/nahiq-logo.png" alt="NahiQ" width={180} height={48} className="mx-auto h-12 w-auto" priority />
        <h1 className="mt-4 text-2xl font-extrabold">Restaurant sign in</h1>
        <p className="text-sm text-muted">Shop owners only. A Super Admin may sign in for a read-only support view.</p></div>
      <Card className="p-6">
        <form onSubmit={submit} className="space-y-4">
          <div><Label>Email</Label><Input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="owner@yourrestaurant.in" /></div>
          <div><Label>Password</Label><Input type="password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" /></div>
          {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <Button type="submit" disabled={busy} className="w-full">{busy ? "Signing in…" : "Sign in"}</Button>
        </form>
        <p className="mt-4 rounded-xl bg-lavender px-3 py-2 text-xs leading-relaxed text-muted">Demo shop-owner logins (password <b>demo1234</b>, seeded by POST /api/v1/seed):<br />owner@nahiq.demo — Annam Veg + Buhari Biryani<br />owner.dosa@nahiq.demo — Dosa Junction<br />owner.anbu@nahiq.demo — Anbu Tiffin, Coimbatore</p>
        <p className="mt-3 text-center text-sm"><a href="/onboarding" className="font-bold text-royal underline">New restaurant? Start onboarding →</a></p>
      </Card>
    </div>
  );
}
