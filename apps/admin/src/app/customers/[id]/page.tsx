"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { authedApi, errMsg, type AdminCustomerDetail } from "@/lib/api";
import { inr } from "@/lib/format";
import { Badge, Card, Empty, ErrorBox, Spinner, Table } from "@/components/ui";

export default function CustomerDetailPage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";
  const [customer, setCustomer] = useState<AdminCustomerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try { setCustomer(await authedApi().getAdminCustomer(id)); setError(""); }
    catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  if (loading) return <Spinner />;
  if (error || !customer) return <ErrorBox message={error || "Customer not found"} onRetry={() => void load()} />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">{customer.full_name || customer.email}</h1>
      <p className="text-sm text-muted">{customer.email}{customer.phone ? ` · ${customer.phone}` : ""} · {customer.orders.length} orders · {inr(customer.total_spend_paise)} spent</p>

      <Card className="p-4">
        <h2 className="mb-3 font-extrabold">Orders</h2>
        {customer.orders.length ? (
          <Table head={["Order", "Restaurant", "Status", "Payment", "Total"]}>
            {customer.orders.map(o => (
              <tr key={o.id} className="border-b border-line">
                <td className="px-3 py-2 font-bold">#{o.id}</td>
                <td className="px-3 py-2">#{o.restaurant_id}</td>
                <td className="px-3 py-2"><Badge status={o.status} /></td>
                <td className="px-3 py-2">{o.payment_status}</td>
                <td className="px-3 py-2 font-bold">{inr(o.total_paise)}</td>
              </tr>
            ))}
          </Table>
        ) : <Empty title="No orders" />}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-3 font-extrabold">Favourite restaurants &amp; items</h2>
          {customer.favourite_restaurants.length || customer.favourite_items.length ? (
            <ul className="space-y-1 text-sm">
              {customer.favourite_restaurants.map(f => <li key={`r-${f.restaurant_id}`}>🏠 {f.name}</li>)}
              {customer.favourite_items.map(f => <li key={`i-${f.menu_item_id}`}>🍽 {f.name} — {inr(f.price_paise)}{f.is_available ? "" : " (unavailable)"}</li>)}
            </ul>
          ) : <Empty title="No favourites yet" />}
        </Card>
        <Card className="p-4">
          <h2 className="mb-3 font-extrabold">Coupon / offer redemptions</h2>
          {customer.redemptions.length ? (
            <Table head={["Order", "Discount", "Funded by", "Status"]}>
              {customer.redemptions.map((r) => {
                const row = r as Record<string, unknown>;
                return (
                  <tr key={String(row.id)} className="border-b border-line">
                    <td className="px-3 py-2">#{String(row.order_id)}</td>
                    <td className="px-3 py-2 font-bold">{inr(Number(row.discount_paise))}</td>
                    <td className="px-3 py-2">{row.funding_source === "nahiq_funded" ? "NahiQ" : "Restaurant"}</td>
                    <td className="px-3 py-2">{String(row.status)}</td>
                  </tr>
                );
              })}
            </Table>
          ) : <Empty title="No redemptions" />}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-3 font-extrabold">Reviews</h2>
          {customer.reviews.length ? (
            <ul className="space-y-2 text-sm">
              {customer.reviews.map(r => (
                <li key={r.id} className="border-b border-line pb-2">
                  {"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)} — restaurant #{r.restaurant_id}
                  {r.comment ? <><br /><span className="text-muted">{r.comment}</span></> : null}
                  {r.is_hidden ? <><br /><span className="text-xs font-bold text-red-600">Hidden by moderation</span></> : null}
                </li>
              ))}
            </ul>
          ) : <Empty title="No reviews yet" />}
        </Card>
        <Card className="p-4">
          <h2 className="mb-3 font-extrabold">Complaints (support tickets)</h2>
          {customer.complaints.length ? (
            <ul className="space-y-2 text-sm">
              {customer.complaints.map((t) => {
                const row = t as Record<string, unknown>;
                return (
                  <li key={String(row.id)} className="border-b border-line pb-2">
                    <span className="font-bold">{String(row.subject)}</span> — {String(row.status)}
                    <br /><span className="text-muted">{String(row.message)}</span>
                  </li>
                );
              })}
            </ul>
          ) : <Empty title="No complaints" />}
        </Card>
      </div>
    </div>
  );
}
