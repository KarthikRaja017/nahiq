"use client";
export const dynamic = "force-dynamic";
import { useEffect, useState } from "react";
import { Button, Card, Dialog, Empty, Input, Label, Select, Table } from "@/components/ui";
import { ApiError, apiFetch, authedApi, errMsg } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import type { RestaurantStaffMember } from "../../../../../packages/api-client/index";

const ROLES = [
  { value: "cashier", label: "Cashier" },
  { value: "kds", label: "Kitchen display (KDS)" },
  { value: "pickup-verifier", label: "Pickup verifier" },
  { value: "manager", label: "Manager" },
];

export default function StaffPage() {
  const [rid, setRid] = useState("");
  const [staff, setStaff] = useState<RestaurantStaffMember[]>([]);
  const [dialog, setDialog] = useState(false);
  const [name, setName] = useState(""); const [email, setEmail] = useState("");
  const [phone, setPhone] = useState(""); const [role, setRole] = useState("cashier");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [gated, setGated] = useState(false);

  async function load(id: string) {
    try {
      setStaff(await apiFetch<RestaurantStaffMember[]>(`/restaurants/${id}/staff`));
      setGated(false);
    } catch (e) {
      // Pro-gated endpoint: Starter/Growth see an upgrade prompt, not a crash.
      if (e instanceof ApiError && e.status === 403) setGated(true);
      else setErr(errMsg(e));
    }
    setLoading(false);
  }

  useEffect(() => {
    async function init() {
      let id = restaurantId();
      if (!id) {
        try { id = String((await authedApi().getMyScope()).my_restaurants?.[0]?.id ?? ""); } catch { /* ignore */ }
      }
      if (!id) { setLoading(false); setErr("No restaurant selected yet — open the dashboard first so your restaurant is picked."); return; }
      setRid(id);
      await load(id);
    }
    void init();
  }, []);

  async function invite() {
    if (!rid) return;
    try {
      const created = await apiFetch<RestaurantStaffMember>(`/restaurants/${rid}/staff/invite`, {
        method: "POST",
        body: JSON.stringify({ email, full_name: name, phone: phone || undefined, role }),
      });
      setStaff([...staff, created]);
      setName(""); setEmail(""); setPhone(""); setDialog(false);
    } catch (e) { setErr(errMsg(e)); }
  }

  async function changeRole(s: RestaurantStaffMember, nextRole: string) {
    try {
      const updated = await apiFetch<RestaurantStaffMember>(`/restaurants/${rid}/staff/${s.user_id}`, {
        method: "PATCH", body: JSON.stringify({ role: nextRole }),
      });
      setStaff(staff.map(x => x.user_id === s.user_id ? updated : x));
    } catch (e) { setErr(errMsg(e)); }
  }

  async function remove(s: RestaurantStaffMember) {
    try {
      await apiFetch(`/restaurants/${rid}/staff/${s.user_id}`, { method: "DELETE" });
      setStaff(staff.filter(x => x.user_id !== s.user_id));
    } catch (e) { setErr(errMsg(e)); }
  }

  if (loading) return <p className="text-sm text-muted">Loading staff…</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-extrabold">Staff</h1>{!gated && rid ? <Button onClick={() => setDialog(true)}>+ Invite staff</Button> : null}</div>
      {err && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">{err}</p>}
      {gated ? (
        <Card className="p-4">
          <h2 className="font-extrabold">Staff accounts need the Pro plan</h2>
          <p className="mt-2 text-sm text-muted">Invite cashiers, KDS operators and pickup verifiers once this restaurant is on Pro (or an active Founding trial). Staff accounts can work the counter and kitchen, but they can never change payouts or billing.</p>
          <div className="mt-3"><Button onClick={() => { window.location.href = "/subscription"; }}>See Pro plan</Button></div>
        </Card>
      ) : (
        <Card className="p-4">
          {staff.length ? (
            <Table head={["Name", "Email", "Role", "Status", ""]}>
              {staff.map(s => (
                <tr key={s.user_id} className="border-b border-line">
                  <td className="px-3 py-2 font-semibold">{s.full_name ?? "—"}</td>
                  <td className="px-3 py-2">{s.email ?? "—"}</td>
                  <td className="px-3 py-2">
                    {s.role === "owner" ? <span className="text-sm font-semibold">Owner</span> : (
                      <Select value={s.role} onValueChange={v => void changeRole(s, v)} options={ROLES} />
                    )}
                  </td>
                  <td className="px-3 py-2 text-sm">{s.is_active ? "Active" : "Removed"}</td>
                  <td className="px-3 py-2">{s.role !== "owner" && s.is_active ? <Button variant="danger" className="px-2 py-1 text-xs" onClick={() => void remove(s)}>Remove</Button> : null}</td>
                </tr>))}
            </Table>
          ) : <Empty title="No staff yet" hint="Invite the people who work the kitchen and counter." />}
        </Card>
      )}
      <Dialog open={dialog} onOpenChange={setDialog} title="Invite staff member">
        <div className="space-y-3">
          <p className="text-sm text-muted">The invitee signs in with OTP on their phone (or via password reset) — no password is set or shown here. Cashiers, KDS operators and pickup verifiers cannot change payouts or billing.</p>
          <div><Label>Name</Label><Input value={name} onChange={e => setName(e.target.value)} /></div>
          <div><Label>Email</Label><Input type="email" value={email} onChange={e => setEmail(e.target.value)} /></div>
          <div><Label>Phone (for OTP sign-in, optional)</Label><Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91…" /></div>
          <div><Label>Role</Label><Select value={role} onValueChange={setRole} options={ROLES} /></div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setDialog(false)}>Cancel</Button><Button disabled={!name || !email} onClick={() => void invite()}>Invite</Button></div>
        </div>
      </Dialog>
    </div>
  );
}
