import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as SelectPrimitive from "@radix-ui/react-select";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { X, Check } from "lucide-react";

export function cn(...xs: (string | false | null | undefined)[]) { return xs.filter(Boolean).join(" "); }

export function Button({ className, variant = "primary", ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "outline" | "ghost" | "danger" | "orange" }) {
  const v = { primary: "bg-primary text-white hover:bg-royal", outline: "border border-line bg-white text-ink hover:bg-lavender", ghost: "text-muted hover:bg-lavender hover:text-ink", danger: "bg-red-600 text-white hover:bg-red-700", orange: "bg-accent text-white hover:bg-accent-light" }[variant];
  return <button {...p} className={cn("inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer", v, className)} />;
}
export function Card({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div {...p} className={cn("rounded-2xl border border-line bg-white shadow-sm", className)} />;
}
export function Input(p: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cn("w-full rounded-xl border border-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-royal focus:ring-2 focus:ring-lavender-light", p.className)} />;
}
export function Textarea(p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cn("w-full rounded-xl border border-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-royal focus:ring-2 focus:ring-lavender-light", p.className)} />;
}
export function Label({ children }: { children: React.ReactNode }) {
  return <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">{children}</label>;
}
const badgeColors: Record<string, string> = {
  PENDING_ACCEPTANCE: "bg-amber-100 text-amber-800", ACCEPTED: "bg-sky-100 text-sky-800",
  PREPARING: "bg-violet-100 text-violet-800", READY: "bg-emerald-100 text-emerald-800",
  COLLECTED: "bg-green-100 text-green-800", REJECTED: "bg-red-100 text-red-800",
  CANCELLED: "bg-red-100 text-red-800", REFUND_PENDING: "bg-orange-100 text-orange-800",
  REFUNDED: "bg-slate-100 text-slate-700", PAID: "bg-emerald-100 text-emerald-800",
  PENDING: "bg-amber-100 text-amber-800", FAILED: "bg-red-100 text-red-800",
  AUTHORIZED: "bg-sky-100 text-sky-800", PARTIALLY_REFUNDED: "bg-orange-100 text-orange-800",
  OPEN: "bg-emerald-100 text-emerald-800", CLOSED: "bg-slate-100 text-slate-700",
  pending: "bg-amber-100 text-amber-800", approved: "bg-emerald-100 text-emerald-800",
  verified: "bg-emerald-100 text-emerald-800", unverified: "bg-amber-100 text-amber-800",
};
export function Badge({ status, children }: { status?: string; children?: React.ReactNode }) {
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold", badgeColors[status ?? ""] ?? "bg-lavender text-primary")}>{children ?? status}</span>;
}
export function Spinner() { return <div className="flex items-center justify-center py-10"><div className="h-8 w-8 animate-spin rounded-full border-4 border-lavender-light border-t-royal" /></div>; }
export function Empty({ title, hint }: { title: string; hint?: string }) {
  return <div className="rounded-2xl border border-dashed border-line bg-lavender/40 px-4 py-10 text-center"><p className="font-bold text-ink">{title}</p>{hint && <p className="mt-1 text-sm text-muted">{hint}</p>}</div>;
}
export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{message}{onRetry && <button onClick={onRetry} className="ml-3 font-bold underline cursor-pointer">Retry</button>}</div>;
}
export function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p><p className="mt-1 text-2xl font-extrabold text-ink">{value}</p>{sub && <p className="text-xs text-muted">{sub}</p>}</Card>;
}

// --- Dialog (Radix) ---
export function Dialog({ open, onOpenChange, title, children, wide }: { open: boolean; onOpenChange: (v: boolean) => void; title: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-ink/40" />
        <DialogPrimitive.Content className={cn("fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-white p-5 shadow-xl", wide ? "max-w-2xl" : "max-w-md")}>
          <div className="mb-3 flex items-center justify-between"><DialogPrimitive.Title className="text-lg font-extrabold text-ink">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Close className="rounded-lg p-1 text-muted hover:bg-lavender cursor-pointer"><X size={18} /></DialogPrimitive.Close></div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
// --- Select (Radix) ---
export function Select({ value, onValueChange, options, placeholder }: { value: string; onValueChange: (v: string) => void; options: { value: string; label: string }[]; placeholder?: string }) {
  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange}>
      <SelectPrimitive.Trigger className="flex w-full items-center justify-between rounded-xl border border-line bg-white px-3 py-2 text-sm font-medium text-ink outline-none focus:border-royal cursor-pointer">
        <SelectPrimitive.Value placeholder={placeholder ?? "Select"} />
        <SelectPrimitive.Icon className="text-muted">▾</SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal><SelectPrimitive.Content className="z-50 overflow-hidden rounded-xl border border-line bg-white shadow-lg">
        <SelectPrimitive.Viewport className="p-1">
          {options.map(o => (
            <SelectPrimitive.Item key={o.value} value={o.value} className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-sm text-ink outline-none data-[highlighted]:bg-lavender">
              <SelectPrimitive.ItemText>{o.label}</SelectPrimitive.ItemText>
              <SelectPrimitive.ItemIndicator><Check size={14} /></SelectPrimitive.ItemIndicator>
            </SelectPrimitive.Item>
          ))}
        </SelectPrimitive.Viewport>
      </SelectPrimitive.Content></SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
export const Tabs = TabsPrimitive.Root;
export const TabsList = ({ className, ...p }: React.ComponentProps<typeof TabsPrimitive.List>) => <TabsPrimitive.List {...p} className={cn("inline-flex gap-1 rounded-xl bg-lavender p-1", className)} />;
export const TabsTrigger = ({ className, ...p }: React.ComponentProps<typeof TabsPrimitive.Trigger>) => <TabsPrimitive.Trigger {...p} className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold text-muted data-[state=active]:bg-white data-[state=active]:text-primary data-[state=active]:shadow-sm cursor-pointer", className)} />;
export const TabsContent = TabsPrimitive.Content;

export function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return <div className="overflow-x-auto"><table className="w-full text-left text-sm">
    <thead><tr className="border-b border-line text-xs uppercase tracking-wide text-muted">{head.map(h => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
    <tbody>{children}</tbody></table></div>;
}
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={cn("relative h-6 w-11 shrink-0 rounded-full transition cursor-pointer", checked ? "bg-royal" : "bg-slate-300")}>
    <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", checked ? "left-[22px]" : "left-0.5")} /></button>;
}
