"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { authedApi, errMsg, type AdminCustomer } from "@/lib/api";
import { inr } from "@/lib/format";
import { Card, Empty, ErrorBox, Spinner, Table } from "@/components/ui";

export default function CustomersPage() {
  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try { setCustomers(await authedApi().listAdminCustomers()); setError(""); }
    catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Customers</h1>
      <p className="text-sm text-muted">Real customer list from the backend — every customer who has ordered, with order count, spend and redemptions. Open a customer to see their orders, favourites, redemptions, reviews and complaints.</p>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {customers.length ? (
        <Card className="p-2"><Table head={["Customer", "Orders", "Total spend", "Redemptions", "Last order", ""]}>
          {customers.map(c => (
            <tr key={c.id} className="border-b border-line">
              <td className="px-3 py-2"><span className="font-bold">{c.full_name || c.email}</span><br /><span className="text-xs text-muted">{c.email}{c.phone ? ` · ${c.phone}` : ""}</span></td>
              <td className="px-3 py-2">{c.orders}</td>
              <td className="px-3 py-2 font-bold">{inr(c.total_spend_paise)}</td>
              <td className="px-3 py-2">{c.redemptions}</td>
              <td className="px-3 py-2">{c.last_order_at ? new Date(c.last_order_at).toLocaleString("en-IN") : "—"}</td>
              <td className="px-3 py-2"><Link className="font-bold text-primary underline" href={`/customers/${c.id}`}>View →</Link></td>
            </tr>
          ))}
        </Table></Card>
      ) : <Empty title="No customers yet" hint="Customers appear here once they place their first order." />}
    </div>
  );
}
