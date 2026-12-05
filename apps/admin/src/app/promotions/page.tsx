"use client";
export const dynamic = "force-dynamic";
import { useEffect, useState } from "react";
import { Button, Card, Dialog, Empty, Input, Label, Table } from "@/components/ui";

type Promo = { id: string; code: string; title: string; discount: string; validFrom: string; validTo: string; active: boolean };
const KEY = "nahiq_promos";

export default function PromotionsPage() {
  const [promos, setPromos] = useState<Promo[]>([]);
  const [dialog, setDialog] = useState(false);
  const [code, setCode] = useState(""); const [title, setTitle] = useState(""); const [discount, setDiscount] = useState("");
  useEffect(() => { try { setPromos(JSON.parse(localStorage.getItem(KEY) || "[]")); } catch { /* ignore */ } }, []);
  function persist(next: Promo[]) { setPromos(next); localStorage.setItem(KEY, JSON.stringify(next)); }
  function add() {
    persist([...promos, { id: crypto.randomUUID(), code, title, discount, validFrom: new Date().toISOString().slice(0, 10), validTo: "", active: true }]);
    setCode(""); setTitle(""); setDiscount(""); setDialog(false);
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-extrabold">Promotions</h1><Button onClick={() => setDialog(true)}>+ New promotion</Button></div>
      <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-900">Local-only stub — no promotions endpoint exists in the backend contract. Promotions created here are stored in this browser only and do not affect real orders or pricing.</p>
      <Card className="p-2">
        {promos.length ? (
          <Table head={["Code", "Title", "Discount", "Active", ""]}>
            {promos.map(p => (
              <tr key={p.id} className="border-b border-line">
                <td className="px-3 py-2 font-mono font-bold">{p.code}</td><td className="px-3 py-2">{p.title}</td><td className="px-3 py-2">{p.discount}</td>
                <td className="px-3 py-2">{p.active ? "Yes" : "No"}</td>
                <td className="px-3 py-2"><Button variant="danger" className="px-2 py-1 text-xs" onClick={() => persist(promos.filter(x => x.id !== p.id))}>Delete</Button></td>
              </tr>))}
          </Table>
        ) : <Empty title="No promotions yet" hint="Create one — it stays in this browser until a backend endpoint exists." />}
      </Card>
      <Dialog open={dialog} onOpenChange={setDialog} title="New promotion (local only)">
        <div className="space-y-3">
          <div><Label>Code</Label><Input value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="WELCOME20" /></div>
          <div><Label>Title</Label><Input value={title} onChange={e => setTitle(e.target.value)} /></div>
          <div><Label>Discount</Label><Input value={discount} onChange={e => setDiscount(e.target.value)} placeholder="20% off" /></div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setDialog(false)}>Cancel</Button><Button disabled={!code || !title} onClick={add}>Create locally</Button></div>
        </div>
      </Dialog>
    </div>
  );
}
