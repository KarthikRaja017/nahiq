"use client";
export const dynamic = "force-dynamic";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { RefreshCw, Volume2 } from "lucide-react";
import { authedApi, errMsg } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { selectedOutletId } from "@/app/outlets/page";
import { unlockAudio } from "@/lib/format";
import { buildPrepMap, orderTiming, type PartnerOrder, type PrepMap } from "@/lib/orderTiming";
import OrderCard from "@/components/OrderCard";
import StatsHeader from "@/components/StatsHeader";
import { useNow } from "@/components/ElapsedTimer";
import { isOrderSoundEnabled } from "@/components/PendingOrderAlert";
import { Button, Empty, ErrorBox, Spinner, Toggle, cn } from "@/components/ui";

type TabKey = "new" | "preparing" | "ready" | "completed";
const TABS: { key: TabKey; label: string; statuses: string[]; emptyTitle: string; emptyHint: string }[] = [
  {
    key: "new",
    label: "New",
    statuses: ["PENDING_ACCEPTANCE"],
    emptyTitle: "No new orders",
    emptyHint: "Orders waiting for acceptance land here the moment a customer places them.",
  },
  {
    key: "preparing",
    label: "Preparing",
    statuses: ["ACCEPTED", "PREPARING"],
    emptyTitle: "Nothing in the kitchen",
    emptyHint: "Accepted orders move here with a live preparation timer.",
  },
  {
    key: "ready",
    label: "Ready",
    statuses: ["READY"],
    emptyTitle: "Nothing waiting for pickup",
    emptyHint: "Orders you mark ready wait here until the customer collects them.",
  },
  {
    key: "completed",
    label: "Completed",
    statuses: ["COLLECTED", "REJECTED", "CANCELLED", "REFUND_PENDING", "REFUNDED"],
    emptyTitle: "No completed orders yet",
    emptyHint: "Collected, rejected and cancelled orders are kept here for reference.",
  },
];

function OrdersBoard() {
  const searchParams = useSearchParams();
  const initialTab = (TABS.find((t) => t.key === searchParams.get("tab"))?.key ?? "new") as TabKey;
  const [orders, setOrders] = useState<PartnerOrder[]>([]);
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sound, setSound] = useState(true);
  const [prepMap, setPrepMap] = useState<PrepMap>(new Map());
  const [avgPrep, setAvgPrep] = useState<number | null>(null);
  const rid = restaurantId();
  const now = useNow(true);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const params: Record<string, string> = rid ? { restaurant_id: rid } : {};
        const outlet = selectedOutletId();
        if (outlet) params.outlet_id = outlet;
        const list = await authedApi().listOrders(params);
        setOrders(list as PartnerOrder[]);
        setError("");
      } catch (e) {
        if (!silent) setError(errMsg(e));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [rid]
  );

  useEffect(() => {
    setSound(isOrderSoundEnabled());
    void load();
    if (rid) {
      authedApi()
        .getRestaurantMenu(rid)
        .then((menu) => {
          const built = buildPrepMap(menu as never);
          setPrepMap(built.prepMap);
          setAvgPrep(built.avgPrepMinutes);
        })
        .catch(() => undefined); // timers still show elapsed time without prep estimates
    }
    const onSound = () => setSound(isOrderSoundEnabled());
    window.addEventListener("nahiq:sound-changed", onSound);
    return () => window.removeEventListener("nahiq:sound-changed", onSound);
  }, [load, rid]);
  useEffect(() => {
    const t = setInterval(() => void load(true), 5000);
    return () => clearInterval(t);
  }, [load]);

  const counts = useMemo(() => {
    const c = {} as Record<TabKey, number>;
    for (const t of TABS) c[t.key] = orders.filter((o) => t.statuses.includes(o.status)).length;
    return c;
  }, [orders]);

  const delayedCount = useMemo(
    () => orders.filter((o) => orderTiming(o, now, prepMap, avgPrep).delayed).length,
    [orders, now, prepMap, avgPrep]
  );

  const shown = useMemo(() => {
    const active = TABS.find((t) => t.key === tab)!;
    const list = orders.filter((o) => active.statuses.includes(o.status));
    if (tab === "completed") {
      return list.sort((a, b) => b.created_at.localeCompare(a.created_at));
    }
    // Delayed first, then oldest first — the order the kitchen should work.
    return list.sort((a, b) => {
      const da = orderTiming(a, now, prepMap, avgPrep).delayed ? 0 : 1;
      const db = orderTiming(b, now, prepMap, avgPrep).delayed ? 0 : 1;
      return da - db || a.created_at.localeCompare(b.created_at);
    });
  }, [orders, tab, now, prepMap, avgPrep]);

  const activeTab = TABS.find((t) => t.key === tab)!;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Orders</h1>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-muted">
            <span className="animate-live-dot h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            Live · refreshes every 5s
            {delayedCount > 0 && (
              <span className="font-extrabold text-red-600">
                · {delayedCount} delayed order{delayedCount === 1 ? " needs" : "s need"} attention
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <label className="flex items-center gap-2 rounded-full border border-line bg-white py-1.5 pl-3 pr-1.5 text-xs font-bold text-muted">
            <Volume2 size={14} className="text-primary" />
            <span className="hidden sm:inline">New-order alert</span>
            <Toggle
              checked={sound}
              onChange={(v) => {
                setSound(v);
                localStorage.setItem("nahiq_order_sound", v ? "1" : "0");
                window.dispatchEvent(new Event("nahiq:sound-changed"));
                if (v) void unlockAudio();
              }}
              label="Audible new-order alert"
            />
          </label>
          <Button variant="outline" onClick={() => void load()} className="rounded-full">
            <RefreshCw size={14} /> Refresh
          </Button>
        </div>
      </div>

      <StatsHeader orders={orders} avgPrepMinutes={avgPrep} />

      {/* Status tabs */}
      <div className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="tablist" aria-label="Order status">
        <div className="flex min-w-max gap-2">
          {TABS.map((t) => {
            const active = tab === t.key;
            const urgent = t.key === "new" && counts.new > 0;
            return (
              <button
                key={t.key}
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.key)}
                className={cn(
                  "cursor-pointer rounded-full border px-4 py-2 text-sm font-extrabold transition-[background-color,color,border-color,box-shadow] duration-150",
                  active
                    ? "border-primary bg-primary text-white shadow-[0_6px_16px_-8px_rgba(53,16,120,0.7)]"
                    : "border-line bg-white text-muted hover:border-royal/40 hover:text-ink"
                )}
              >
                {t.label}{" "}
                <span
                  className={cn(
                    "ml-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-extrabold tabular-nums",
                    active
                      ? "bg-white/20 text-white"
                      : urgent
                        ? "bg-red-600 text-white"
                        : "bg-lavender text-primary"
                  )}
                >
                  {counts[t.key]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {loading ? (
        <Spinner />
      ) : shown.length ? (
        <div className="grid items-start gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((o) => (
            <OrderCard
              key={o.id}
              order={o}
              prepMap={prepMap}
              avgPrepMinutes={avgPrep}
              onChanged={() => void load(true)}
            />
          ))}
        </div>
      ) : (
        <Empty title={activeTab.emptyTitle} hint={activeTab.emptyHint} />
      )}
    </div>
  );
}

export default function OrdersPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <OrdersBoard />
    </Suspense>
  );
}
