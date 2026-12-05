"use client";
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2 } from "lucide-react";

const API_URL =
  (typeof process !== "undefined" && process.env.NEXT_PUBLIC_API_URL) ||
  "http://localhost:8000";

type Plan = {
  id: string | number;
  name: string;
  code?: string;
  monthly_price_paise: number;
  annual_price_paise: number;
  is_recommended?: boolean;
  features: string[];
};

type Founding = { claimed: number; remaining: number; is_available: boolean; limit: number };

const inr = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

/** Multi-outlet discount shown on the marketing page (display only — the
 * server recomputes it at billing time): 2–4 outlets 10% off, 5–9 15% off,
 * 10+ custom quote. */
function discountFor(outlets: number): number | null {
  if (outlets <= 1) return 0;
  if (outlets <= 4) return 10;
  if (outlets <= 9) return 15;
  return null;
}

export default function PricingSection() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [founding, setFounding] = useState<Founding | null>(null);
  const [error, setError] = useState("");
  const [cycle, setCycle] = useState<"monthly" | "annual">("monthly");
  const [outlets, setOutlets] = useState(1);
  const [selected, setSelected] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_URL}/api/v1/subscriptions/plans`, { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error(`Plans unavailable (${r.status})`);
        return r.json();
      })
      .then((data: Plan[]) => {
        if (cancelled) return;
        setPlans(data);
        setSelected((data.find((p) => p.is_recommended) ?? data[0])?.code ?? data[0]?.name ?? "");
      })
      .catch(() => {
        if (!cancelled) setError("Live pricing is unavailable right now — please refresh or register your interest below and we will share the details.");
      });
    fetch(`${API_URL}/api/v1/subscriptions/founding-status`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: Founding | null) => {
        if (!cancelled && data) setFounding(data);
      })
      .catch(() => { /* founding counter is best-effort — see fallback below */ });
    return () => {
      cancelled = true;
    };
  }, []);

  const plan = useMemo(
    () => plans.find((p) => (p.code ?? p.name) === selected) ?? plans[0],
    [plans, selected],
  );
  const discount = discountFor(outlets);
  const unit = plan ? (cycle === "annual" ? plan.annual_price_paise : plan.monthly_price_paise) : 0;
  const discountedUnit = discount === null ? null : Math.round((unit * (100 - discount)) / 100);
  const total = discountedUnit === null ? null : discountedUnit * outlets;

  return (
    <div>
      {/* Founding 50 counter */}
      <div className="mx-auto mb-10 max-w-xl rounded-3xl border border-royal/25 bg-white px-6 py-5 text-center shadow-sm">
        <p className="text-sm font-bold uppercase tracking-[0.18em] text-royal">Founding 50 — launch offer</p>
        {founding ? (
          <>
            <p className="mt-2 text-3xl font-extrabold text-ink">
              {founding.claimed} / {founding.limit} claimed
            </p>
            <p className="mt-1 text-sm text-muted">
              {founding.is_available
                ? `${founding.remaining} founding places left — approved early partners get 60 days free on Growth, then their price locked for a year.`
                : "All 50 founding places are claimed."}
            </p>
            <div className="mx-auto mt-3 h-2.5 max-w-sm overflow-hidden rounded-full bg-lavender">
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${Math.min(100, (founding.claimed / founding.limit) * 100)}%` }}
              />
            </div>
          </>
        ) : (
          <p className="mt-2 text-sm text-muted">
            Founding 50 counter is unavailable right now — the first 50 approved partners still
            get 60 days free on Growth, then their price locked for a year.
          </p>
        )}
      </div>

      {/* Monthly / annual toggle */}
      <div className="flex items-center justify-center gap-3">
        {(["monthly", "annual"] as const).map((c) => (
          <button
            key={c}
            onClick={() => setCycle(c)}
            className={`rounded-full px-5 py-2 text-sm font-bold capitalize transition ${
              cycle === c ? "bg-primary text-white" : "border border-line bg-white text-ink hover:bg-lavender"
            }`}
            aria-pressed={cycle === c}
          >
            {c === "monthly" ? "Monthly" : "Annual · save 2 months"}
          </button>
        ))}
      </div>

      {error ? (
        <p className="mx-auto mt-8 max-w-xl rounded-2xl bg-amber-100 px-4 py-3 text-sm font-semibold text-amber-900">{error}</p>
      ) : plans.length ? (
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {plans.map((p) => {
            const price = cycle === "annual" ? p.annual_price_paise : p.monthly_price_paise;
            const active = (p.code ?? p.name) === (plan?.code ?? plan?.name);
            return (
              <article
                key={p.id}
                className={`relative rounded-3xl border bg-white p-7 text-left ${
                  p.is_recommended ? "border-royal shadow-[0_20px_40px_-16px_rgba(53,16,120,0.35)] ring-2 ring-royal/40" : "border-line"
                }`}
              >
                {p.is_recommended ? (
                  <span className="absolute -top-3 left-6 rounded-full bg-accent px-3 py-1 text-xs font-extrabold text-white">Most popular</span>
                ) : null}
                <h3 className="text-xl font-extrabold text-ink">{p.name}</h3>
                <p className="mt-2 text-4xl font-extrabold text-primary">
                  {inr(price)}
                  <span className="text-base font-semibold text-muted"> / {cycle === "annual" ? "year" : "month"} per outlet</span>
                </p>
                <p className="mt-1 text-xs text-muted">+ 18% GST. No per-order commission.</p>
                <ul className="mt-5 space-y-2">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm font-semibold text-ink">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-royal" aria-hidden />
                      {f}
                    </li>
                  ))}
                </ul>
                <button
                  onClick={() => setSelected(p.code ?? p.name)}
                  className={`mt-6 w-full rounded-full px-5 py-2.5 text-sm font-bold transition ${
                    active ? "bg-primary text-white" : "border-2 border-primary bg-white text-primary hover:bg-lavender"
                  }`}
                >
                  {active ? "Selected for calculator" : "Select plan"}
                </button>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="mt-8 text-center text-muted">Loading live pricing…</p>
      )}

      {/* Multi-outlet discount calculator */}
      {plan ? (
        <div className="mx-auto mt-10 max-w-2xl rounded-3xl border border-line bg-white p-6 text-left sm:p-8">
          <h3 className="text-xl font-extrabold text-ink">Multi-outlet calculator</h3>
          <p className="mt-1 text-sm text-muted">
            {plan.name} · {cycle === "annual" ? "annual" : "monthly"} billing. Discounts are applied per outlet at billing time.
          </p>
          <label className="mt-5 block text-sm font-bold text-ink" htmlFor="outlet-count">
            How many outlets?
          </label>
          <input
            id="outlet-count"
            type="number"
            min={1}
            max={20}
            value={outlets}
            onChange={(e) => setOutlets(Math.max(1, Math.min(20, parseInt(e.target.value || "1", 10))))}
            className="mt-2 w-32 rounded-xl border border-line px-3 py-2 text-lg font-bold"
          />
          {discount === null ? (
            <p className="mt-4 rounded-2xl bg-lavender px-4 py-3 text-sm font-semibold text-primary">
              10 or more outlets need custom pricing — register your interest below and we will
              prepare a manual quote.
            </p>
          ) : (
            <div className="mt-4 space-y-1 text-[15px]">
              <p className="flex justify-between"><span className="text-muted">Price per outlet</span><span className="font-bold">{inr(unit)}{discount > 0 ? ` → ${inr(discountedUnit ?? 0)} (${discount}% off)` : ""}</span></p>
              <p className="flex justify-between"><span className="text-muted">Outlets</span><span className="font-bold">× {outlets}</span></p>
              <p className="flex justify-between border-t border-line pt-2 text-lg"><span className="font-extrabold">Total</span><span className="font-extrabold text-primary">{inr(total ?? 0)} / {cycle === "annual" ? "year" : "month"}</span></p>
              <p className="text-xs text-muted">Excluding 18% GST. Prices come from the live plan catalogue.</p>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
