"use client";
import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { authedApi, errMsg, saveAuth, isStaffRole } from "@/lib/api";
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
      if (!isStaffRole(r.user.role)) {
        setError(r.user.role === "shop_owner"
          ? "Signed in as a Shop Owner — shop owners use the Restaurant Portal (apps/restaurant, :3001 in local dev), not this admin app."
          : "Signed in as a Customer — customers use the NahiQ mobile app, not this admin app.");
      } else { saveAuth(r.access_token, r.user); router.replace(r.user.role === "key_account_manager" ? "/kam" : "/"); }
    } catch (e2) { setError(errMsg(e2)); } finally { setBusy(false); }
  }
  return (
    <div className="mx-auto flex min-h-[80vh] max-w-md flex-col justify-center">
      <BackendBanner />
      <div className="mb-6 text-center"><Image src="/brand_assets/nahiq-logo.png" alt="NahiQ" width={180} height={48} className="mx-auto h-12 w-auto" priority />
        <h1 className="mt-4 text-2xl font-extrabold">Staff sign in</h1>
        <p className="text-sm text-muted">Super Admin, City Manager or Key Account Manager only. Shop owners use the Restaurant Portal; customers use the mobile app.</p></div>
      <Card className="p-6">
        <form onSubmit={submit} className="space-y-4">
          <div><Label>Email</Label><Input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="dev@nahiq.demo" /></div>
          <div><Label>Password</Label><Input type="password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" /></div>
          {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <Button type="submit" disabled={busy} className="w-full">{busy ? "Signing in…" : "Sign in"}</Button>
        </form>
        <p className="mt-4 rounded-xl bg-lavender px-3 py-2 text-xs leading-relaxed text-muted">Demo logins (password <b>demo1234</b>, seeded by POST /api/v1/seed):<br />Super Admin — dev@nahiq.demo<br />City Manager (Chennai) — manager.chennai@nahiq.demo<br />Key Account Manager — kam.chennai@nahiq.demo</p>
      </Card>
    </div>
  );
}
