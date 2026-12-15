import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as SelectPrimitive from "@radix-ui/react-select";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { X, Check, ChevronDown, AlertCircle, Inbox } from "lucide-react";

export function cn(...xs: (string | false | null | undefined)[]) {
  return xs.filter(Boolean).join(" ");
}

export function Button({
  className,
  variant = "primary",
  size = "md",
  ...p
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "outline" | "ghost" | "danger" | "orange";
  size?: "sm" | "md";
}) {
  const v = {
    primary:
      "bg-primary text-white shadow-[0_1px_2px_rgba(53,16,120,0.28)] hover:bg-royal focus-visible:ring-2 focus-visible:ring-royal/40",
    outline:
      "border border-line bg-white text-ink shadow-[0_1px_2px_rgba(33,19,63,0.04)] hover:border-royal/40 hover:bg-lavender/50 focus-visible:ring-2 focus-visible:ring-lavender-light",
    ghost: "text-muted hover:bg-lavender/70 hover:text-ink",
    danger: "bg-red-600 text-white shadow-sm hover:bg-red-700 focus-visible:ring-2 focus-visible:ring-red-300",
    orange:
      "bg-accent text-white shadow-[0_1px_2px_rgba(255,106,0,0.28)] hover:bg-accent-light focus-visible:ring-2 focus-visible:ring-accent/40",
  }[variant];
  const s = size === "sm" ? "rounded-[10px] px-3 py-1.5 text-xs" : "rounded-xl px-4 py-2.5 text-sm";
  return (
    <button
      {...p}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-2 font-bold transition-[background-color,border-color,color,transform,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 outline-none",
        s,
        v,
        className
      )}
    />
  );
}

export function Card({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...p}
      className={cn(
        "rounded-[18px] border border-line/80 bg-white shadow-[0_1px_2px_rgba(33,19,63,0.05),0_10px_28px_-18px_rgba(53,16,120,0.18)]",
        className
      )}
    />
  );
}

export function Input(p: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...p}
      className={cn(
        "w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/60 outline-none transition-[border-color,box-shadow] duration-150 focus:border-royal focus:ring-4 focus:ring-lavender",
        p.className
      )}
    />
  );
}

export function Textarea(p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...p}
      className={cn(
        "w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/60 outline-none transition-[border-color,box-shadow] duration-150 focus:border-royal focus:ring-4 focus:ring-lavender",
        p.className
      )}
    />
  );
}

export function Label({ children }: { children: React.ReactNode }) {
  return (
    <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-muted">
      {children}
    </label>
  );
}

const badgeColors: Record<string, string> = {
  PENDING_ACCEPTANCE: "bg-amber-50 text-amber-800 ring-amber-200/80",
  ACCEPTED: "bg-sky-50 text-sky-800 ring-sky-200/80",
  PREPARING: "bg-violet-50 text-violet-800 ring-violet-200/80",
  READY: "bg-emerald-50 text-emerald-800 ring-emerald-200/80",
  COLLECTED: "bg-green-50 text-green-800 ring-green-200/80",
  REJECTED: "bg-red-50 text-red-800 ring-red-200/80",
  CANCELLED: "bg-red-50 text-red-800 ring-red-200/80",
  REFUND_PENDING: "bg-orange-50 text-orange-800 ring-orange-200/80",
  REFUNDED: "bg-slate-100 text-slate-700 ring-slate-200",
  PAID: "bg-emerald-50 text-emerald-800 ring-emerald-200/80",
  PENDING: "bg-amber-50 text-amber-800 ring-amber-200/80",
  FAILED: "bg-red-50 text-red-800 ring-red-200/80",
  REVERSED: "bg-slate-100 text-slate-700 ring-slate-200",
  AUTHORIZED: "bg-sky-50 text-sky-800 ring-sky-200/80",
  PARTIALLY_REFUNDED: "bg-orange-50 text-orange-800 ring-orange-200/80",
  OPEN: "bg-emerald-50 text-emerald-800 ring-emerald-200/80",
  CLOSED: "bg-slate-100 text-slate-700 ring-slate-200",
  pending: "bg-amber-50 text-amber-800 ring-amber-200/80",
  approved: "bg-emerald-50 text-emerald-800 ring-emerald-200/80",
  verified: "bg-emerald-50 text-emerald-800 ring-emerald-200/80",
  unverified: "bg-amber-50 text-amber-800 ring-amber-200/80",
};

export function Badge({ status, children }: { status?: string; children?: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wider ring-1 ring-inset",
        badgeColors[status ?? ""] ?? "bg-lavender text-primary ring-lavender-light"
      )}
    >
      {children ?? (status ?? "").replace(/_/g, " ")}
    </span>
  );
}

export function Spinner() {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12">
      <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-lavender-light border-t-royal" />
    </div>
  );
}

export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line bg-white/70 px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-lavender text-primary">
        <Inbox size={20} />
      </div>
      <p className="text-sm font-extrabold text-ink">{title}</p>
      {hint && <p className="mt-1 max-w-md text-xs leading-relaxed text-muted">{hint}</p>}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-2xl border border-red-200 bg-red-50/90 px-4 py-3 text-sm text-red-800">
      <div className="flex items-start gap-2.5">
        <AlertCircle size={17} className="mt-0.5 shrink-0 text-red-600" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="shrink-0 cursor-pointer rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-red-700 ring-1 ring-red-200 hover:bg-red-100"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  icon,
  tone = "default",
}: {
  label: string;
  value: string;
  sub?: string;
  icon?: React.ReactNode;
  tone?: "default" | "accent" | "success" | "warning";
}) {
  const accentBar = {
    default: "bg-lavender text-primary",
    accent: "bg-orange-50 text-accent",
    success: "bg-emerald-50 text-emerald-700",
    warning: "bg-amber-50 text-amber-700",
  }[tone];
  return (
    <Card className="p-4 transition-[border-color,box-shadow] duration-150 hover:border-royal/30">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{label}</p>
        {icon && <div className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-xl", accentBar)}>{icon}</div>}
      </div>
      <p className="mt-1.5 text-[26px] font-extrabold leading-none tracking-tight text-ink tabular-nums">{value}</p>
      {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
    </Card>
  );
}

// --- Dialog (Radix) ---
export function Dialog({
  open,
  onOpenChange,
  title,
  children,
  wide,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-ink/45 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          className={cn(
            "fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-line bg-white p-6 shadow-2xl",
            wide ? "max-w-2xl" : "max-w-md"
          )}
        >
          <div className="mb-4 flex items-center justify-between border-b border-line/70 pb-3">
            <DialogPrimitive.Title className="text-lg font-extrabold text-ink">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Close className="cursor-pointer rounded-lg p-1.5 text-muted transition-colors hover:bg-lavender hover:text-ink">
              <X size={18} />
            </DialogPrimitive.Close>
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

// --- Select (Radix) ---
export function Select({
  value,
  onValueChange,
  options,
  placeholder,
}: {
  value: string;
  onValueChange: (v: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
}) {
  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange}>
      <SelectPrimitive.Trigger className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm font-semibold text-ink shadow-[0_1px_2px_rgba(33,19,63,0.03)] outline-none transition-[border-color,box-shadow] duration-150 focus:border-royal focus:ring-4 focus:ring-lavender">
        <SelectPrimitive.Value placeholder={placeholder ?? "Select"} />
        <SelectPrimitive.Icon className="text-muted">
          <ChevronDown size={15} />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content className="z-50 overflow-hidden rounded-xl border border-line bg-white shadow-xl">
          <SelectPrimitive.Viewport className="p-1.5">
            {options.map((o) => (
              <SelectPrimitive.Item
                key={o.value}
                value={o.value}
                className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-ink outline-none data-[highlighted]:bg-lavender data-[highlighted]:text-primary"
              >
                <SelectPrimitive.ItemText>{o.label}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator>
                  <Check size={14} className="text-primary" />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

export const Tabs = TabsPrimitive.Root;
export const TabsList = ({ className, ...p }: React.ComponentProps<typeof TabsPrimitive.List>) => (
  <TabsPrimitive.List {...p} className={cn("inline-flex flex-wrap gap-1.5", className)} />
);
export const TabsTrigger = ({ className, ...p }: React.ComponentProps<typeof TabsPrimitive.Trigger>) => (
  <TabsPrimitive.Trigger
    {...p}
    className={cn(
      "cursor-pointer rounded-full border border-line bg-white px-4 py-2 text-sm font-bold text-muted transition-[background-color,color,border-color,box-shadow] duration-150 hover:border-royal/40 hover:text-ink data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-white data-[state=active]:shadow-[0_4px_14px_-6px_rgba(53,16,120,0.55)]",
      className
    )}
  />
);
export const TabsContent = TabsPrimitive.Content;

export function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line/80 bg-white">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-line bg-lavender/45 text-[11px] uppercase tracking-wider text-muted">
            {head.map((h) => (
              <th key={h} className="px-4 py-3 font-bold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&_tr]:border-b [&_tr]:border-line/60 [&_tr:last-child]:border-0 [&_tr:hover]:bg-lavender/25 [&_td]:px-4 [&_td]:py-3">
          {children}
        </tbody>
      </table>
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
        checked ? "bg-emerald-600" : "bg-slate-300"
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
          checked ? "left-[22px]" : "left-0.5"
        )}
      />
    </button>
  );
}
