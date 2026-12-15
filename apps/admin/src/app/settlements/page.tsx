"use client";
export const dynamic = "force-dynamic";
import { useCallback, useEffect, useState } from "react";
import { IndianRupee, Landmark, Wallet } from "lucide-react";
import {
  authedApi, errMsg,
  type RestaurantSettlementTotals, type Settlement, type SettlementSummary,
  type SettlementWeek, type SettlementWeekTotals,
} from "@/lib/api";
import { fmtDate, inr } from "@/lib/format";
import { Badge, Button, Card, Empty, ErrorBox, Input, Spinner, Table, cn } from "@/components/ui";

const FILTERS = [
  { key: "", label: "All" },
  { key: "PENDING", label: "Pending payout" },
  { key: "PAID", label: "Paid" },
  { key: "REVERSED", label: "Reversed" },
] as const;

export default function SettlementsPage() {
  const [restaurants, setRestaurants] = useState<RestaurantSettlementTotals[]>([]);
  const [summary, setSummary] = useState<SettlementSummary | null>(null);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [filter, setFilter] = useState<string>("");
  const [cycle, setCycle] = useState<string>("weekly");
  const [currentWeek, setCurrentWeek] = useState<SettlementWeek | null>(null);
  const [weeks, setWeeks] = useState<SettlementWeekTotals[]>([]);
  const [weekFilter, setWeekFilter] = useState<string>("");
  const [refs, setRefs] = useState<Record<number, string>>({});
  const [payingId, setPayingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (status: string, weekStart: string) => {
    try {
      const [sum, list] = await Promise.all([
        authedApi().adminSettlementsSummary(),
        authedApi().adminListSettlements({
          ...(status ? { status } : {}),
          ...(weekStart ? { week_start: weekStart } : {}),
        }),
      ]);
      setRestaurants(sum.restaurants);
      setSummary(sum.summary);
      setCycle(sum.settlement_cycle);
      setCurrentWeek(sum.current_week);
      setWeeks(sum.weeks);
      setSettlements(list.settlements);
      setError("");
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(filter, weekFilter);
  }, [load, filter, weekFilter]);

  async function markPaid(st: Settlement) {
    const reference = (refs[st.id] ?? "").trim();
    if (!reference) {
      setError(`Enter the bank/UPI payout reference for order #${st.order_id} first — it is the restaurant's proof of payment.`);
      return;
    }
    setPayingId(st.id);
    setNotice("");
    try {
      await authedApi().adminMarkSettlementPaid(st.id, reference);
      setNotice(`Order #${st.order_id} settlement marked paid (${inr(st.net_paise)} to ${st.restaurant_name ?? "restaurant"}, ref ${reference}).`);
      await load(filter, weekFilter);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setPayingId(null);
    }
  }

  if (loading) return <Spinner />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight">
          <Landmark size={22} className="text-royal" /> Settlements
        </h1>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted">
          Customer online payments land in your Razorpay account. Settlements run{" "}
          <strong>{cycle}</strong>: each row below is what a restaurant is owed after the
          gateway fee and GST on the fee are deducted from its payout. On your payout day,
          transfer each restaurant its due-this-week net amount (bank / NEFT / UPI), then
          mark the rows paid with the payout reference (UTR).
        </p>
      </div>

      {error && <ErrorBox message={error} onRetry={() => void load(filter, weekFilter)} />}
      {notice && (
        <p className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          {notice}
        </p>
      )}

      {summary && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: `Due this week${currentWeek ? ` · ${currentWeek.label}` : ""}`, value: inr(summary.due_this_week_paise), sub: `${summary.due_this_week_count} settlement${summary.due_this_week_count === 1 ? "" : "s"} due at this week's payout (incl. earlier unpaid)`, icon: Wallet, accent: true },
            { label: "Collected online", value: inr(summary.collected_paise), sub: `${summary.count} captured payments`, icon: IndianRupee, accent: false },
            { label: "Gateway fees + GST", value: `−${inr(summary.fees_paise)}`, sub: "Deducted before payout", icon: IndianRupee, accent: false },
            { label: "Paid out", value: inr(summary.paid_paise), sub: `${summary.paid_count} settlement${summary.paid_count === 1 ? "" : "s"} completed`, icon: Landmark, accent: false },
          ].map((c) => (
            <Card key={c.label} className={cn("p-4", c.accent && "border-royal/30 bg-lavender/50")}>
              <p className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-widest text-muted">
                <c.icon size={13} className="text-royal" /> {c.label}
              </p>
              <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-ink">{c.value}</p>
              <p className="mt-0.5 text-xs font-semibold text-muted">{c.sub}</p>
            </Card>
          ))}
        </div>
      )}

      <h2 className="pt-1 text-base font-extrabold">Payable by restaurant</h2>
      {restaurants.length ? (
        <Card className="p-2">
          <Table head={["Restaurant", "Collected", "Fees + GST", "Net payable", "Due this week", "Pending", "Paid out"]}>
            {restaurants.map((r) => (
              <tr key={r.restaurant_id} className="border-b border-line last:border-0">
                <td className="px-4 py-2.5 font-bold text-ink">{r.restaurant_name}</td>
                <td className="px-4 py-2.5 tabular-nums">{inr(r.collected_paise)}</td>
                <td className="px-4 py-2.5 tabular-nums text-muted">−{inr(r.fees_paise)}</td>
                <td className="px-4 py-2.5 font-bold tabular-nums">{inr(r.net_paise)}</td>
                <td className="px-4 py-2.5 font-extrabold tabular-nums text-royal">
                  {inr(r.due_this_week_paise)}
                  <span className="ml-1.5 text-xs font-semibold text-muted">({r.due_this_week_count})</span>
                </td>
                <td className="px-4 py-2.5 tabular-nums">
                  {inr(r.pending_paise)}
                  <span className="ml-1.5 text-xs font-semibold text-muted">({r.pending_count})</span>
                </td>
                <td className="px-4 py-2.5 tabular-nums">{inr(r.paid_paise)}</td>
              </tr>
            ))}
          </Table>
        </Card>
      ) : (
        <Empty
          title="No settlements yet"
          hint="Settlements appear here when a customer pays online. Until Razorpay keys are configured, only clearly-labelled demo payments create rows."
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <h2 className="text-base font-extrabold">Settlement ledger</h2>
        <div className="flex gap-2" role="tablist" aria-label="Settlement status filter">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              role="tab"
              aria-selected={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                "cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-extrabold transition-colors",
                filter === f.key
                  ? "border-primary bg-primary text-white"
                  : "border-line bg-white text-muted hover:border-royal/40 hover:text-ink"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Settlement week filter">
        <span className="text-xs font-extrabold uppercase tracking-widest text-muted">
          Settlement week
        </span>
        {[
          { key: "", label: "All weeks" },
          ...(currentWeek ? [{ key: currentWeek.week_start, label: `This week · ${currentWeek.label}` }] : []),
          ...weeks
            .filter((w) => w.week_start !== currentWeek?.week_start)
            .map((w) => ({ key: w.week_start, label: `${w.label} · ${inr(w.pending_paise)} pending` })),
        ].map((f) => (
          <button
            key={f.key || "all"}
            role="tab"
            aria-selected={weekFilter === f.key}
            onClick={() => setWeekFilter(f.key)}
            className={cn(
              "cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-extrabold transition-colors",
              weekFilter === f.key
                ? "border-primary bg-primary text-white"
                : "border-line bg-white text-muted hover:border-royal/40 hover:text-ink"
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {settlements.length ? (
        <Card className="p-2">
          <Table head={["Order", "Restaurant", "Collected", "Fee + GST", "Net to restaurant", "Status", "Payout"]}>
            {settlements.map((st) => (
              <tr key={st.id} className="border-b border-line align-top last:border-0">
                <td className="px-4 py-3">
                  <p className="font-bold text-ink">#{st.order_id}</p>
                  <p className="text-xs text-muted">{st.created_at ? fmtDate(st.created_at) : ""}</p>
                  {st.settlement_label && (
                    <p className="text-[11px] font-semibold text-muted">Week of {st.settlement_label}</p>
                  )}
                  {st.demo && (
                    <span className="mt-1 inline-block rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-800 ring-1 ring-inset ring-amber-200">
                      Demo
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 font-semibold text-ink">{st.restaurant_name ?? `#${st.restaurant_id}`}</td>
                <td className="px-4 py-3 tabular-nums">{inr(st.gross_paise)}</td>
                <td className="px-4 py-3 tabular-nums text-muted">
                  −{inr(st.total_fee_paise)}
                  <span className="block text-[11px]">
                    fee {inr(st.fee_paise)} + GST {inr(st.fee_gst_paise)}
                  </span>
                </td>
                <td className="px-4 py-3 font-extrabold tabular-nums text-ink">{inr(st.net_paise)}</td>
                <td className="px-4 py-3"><Badge status={st.status}>{st.status}</Badge></td>
                <td className="min-w-56 px-4 py-3">
                  {st.status === "PENDING" ? (
                    <div className="flex items-center gap-2">
                      <Input
                        value={refs[st.id] ?? ""}
                        onChange={(e) => setRefs({ ...refs, [st.id]: e.target.value })}
                        placeholder="NEFT UTR / UPI ref"
                        aria-label={`Payout reference for order ${st.order_id}`}
                        className="py-1.5 text-xs"
                      />
                      <Button
                        variant="orange"
                        size="sm"
                        disabled={payingId === st.id}
                        onClick={() => void markPaid(st)}
                      >
                        {payingId === st.id ? "Saving…" : "Mark paid"}
                      </Button>
                    </div>
                  ) : st.status === "PAID" ? (
                    <p className="text-xs font-semibold text-muted">
                      {st.paid_at ? fmtDate(st.paid_at) : ""} · Ref {st.payout_reference ?? "—"}
                    </p>
                  ) : (
                    <p className="text-xs font-semibold text-muted">Refunded before payout</p>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      ) : (
        <Empty
          title={filter ? `No ${filter.toLowerCase()} settlements` : "No settlements yet"}
          hint="Captured online payments create settlement rows here automatically."
        />
      )}
    </div>
  );
}
