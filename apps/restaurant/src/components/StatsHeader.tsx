"use client";
import { Clock, IndianRupee, ShoppingBag } from "lucide-react";
import type { PartnerOrder } from "@/lib/orderTiming";
import { inr, isToday } from "@/lib/format";
import { Card, cn } from "./ui";

/** Today's numbers, computed only from real orders returned by the API.
 *  Revenue counts paid/authorised/collected orders (same rule the
 *  dashboard always used); avg prep is the menu's average prep time,
 *  labelled as such — the API exposes no per-order prep duration. */
export function todayStats(orders: PartnerOrder[]) {
  const today = orders.filter((o) => isToday(o.created_at));
  const revenuePaise = today
    .filter((o) => ["PAID", "AUTHORIZED"].includes(o.payment_status) || o.status === "COLLECTED")
    .reduce((s, o) => s + o.total_paise, 0);
  return { today, ordersToday: today.length, revenuePaise };
}

export default function StatsHeader({
  orders,
  avgPrepMinutes,
  className,
}: {
  orders: PartnerOrder[];
  avgPrepMinutes: number | null;
  className?: string;
}) {
  const { ordersToday, revenuePaise } = todayStats(orders);
  const cells = [
    {
      label: "Orders today",
      value: String(ordersToday),
      sub: ordersToday ? `${orders.filter((o) => o.status === "COLLECTED" && isToday(o.created_at)).length} collected` : "No orders yet today",
      icon: <ShoppingBag size={16} />,
      tone: "bg-lavender text-primary",
    },
    {
      label: "Revenue today",
      value: inr(revenuePaise),
      sub: ordersToday ? `Avg ${inr(Math.round(revenuePaise / Math.max(1, ordersToday)))} / order` : "Paid orders only",
      icon: <IndianRupee size={16} />,
      tone: "bg-orange-50 text-accent",
    },
    {
      label: "Avg prep time",
      value: avgPrepMinutes != null ? `${avgPrepMinutes} min` : "—",
      sub: avgPrepMinutes != null ? "Across your menu" : "Add prep times to menu items",
      icon: <Clock size={16} />,
      tone: "bg-emerald-50 text-emerald-700",
    },
  ];
  return (
    <div className={cn("grid grid-cols-3 gap-2.5 sm:gap-3.5", className)}>
      {cells.map((c) => (
        <Card key={c.label} className="p-3.5 sm:p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-muted sm:text-[11px]">
              {c.label}
            </p>
            <div className={cn("hidden h-8 w-8 shrink-0 items-center justify-center rounded-xl sm:flex", c.tone)}>
              {c.icon}
            </div>
          </div>
          <p className="mt-1.5 truncate text-[17px] font-extrabold leading-none min-[420px]:text-xl tracking-tight text-ink tabular-nums sm:text-[26px]">
            {c.value}
          </p>
          <p className="mt-1 truncate text-[11px] text-muted sm:text-xs">{c.sub}</p>
        </Card>
      ))}
    </div>
  );
}
