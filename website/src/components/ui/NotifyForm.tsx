"use client";

import { useState } from "react";
import { Bell, CheckCircle2, Loader2, Mail } from "lucide-react";

type Props = {
  source: "homepage" | "restaurant" | "about";
  id?: string;
  compact?: boolean;
  placeholder?: string;
  buttonLabel?: string;
  /** Set when the form sits directly on a dark background. */
  dark?: boolean;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function NotifyForm({
  source,
  id = "notify-email",
  compact = false,
  placeholder = "Enter your email address",
  buttonLabel = "Notify Me",
  dark = false,
}: Props) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = email.trim();
    if (!EMAIL_RE.test(value)) {
      setState("error");
      setMessage("Please enter a valid email address.");
      return;
    }
    setState("loading");
    setMessage("");
    try {
      const endpoint = process.env.NEXT_PUBLIC_NOTIFY_ENDPOINT || "/api/notify";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: value, source }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
      setState("success");
      setMessage(data.message || "You're on the launch list. We'll email you when NahiQ goes live.");
    } catch (err) {
      setState("error");
      setMessage(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    }
  }

  if (state === "success") {
    return (
      <div
        className={`flex items-start gap-3 rounded-2xl border px-5 py-4 ${
          dark ? "border-white/25 bg-white/10" : "border-royal/20 bg-lavender"
        }`}
        role="status"
      >
        <CheckCircle2 className={`mt-0.5 h-6 w-6 shrink-0 ${dark ? "text-accent-light" : "text-royal"}`} aria-hidden />
        <div>
          <p className={`font-bold ${dark ? "text-white" : "text-ink"}`}>You&rsquo;re on the list.</p>
          <p className={`text-sm ${dark ? "text-white/80" : "text-muted"}`}>{message}</p>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className={compact ? "w-full" : "w-full max-w-xl"}>
      <div
        className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-2 sm:rounded-full sm:border sm:border-line sm:bg-white sm:p-2 sm:shadow-[0_10px_30px_rgba(53,16,120,0.08)] ${
          compact ? "" : ""
        }`}
      >
        <label htmlFor={id} className="sr-only">
          Email address
        </label>
        <div className="flex flex-1 items-center gap-2 rounded-full border border-line bg-white px-4 py-3 sm:border-0 sm:py-1">
          <Mail className="h-5 w-5 shrink-0 text-muted" aria-hidden />
          <input
            id={id}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (state === "error") setState("idle");
            }}
            placeholder={placeholder}
            disabled={state === "loading"}
            className="w-full bg-transparent text-[15px] font-medium text-ink placeholder:text-muted/70 focus:outline-none disabled:opacity-60"
          />
        </div>
        <button
          type="submit"
          disabled={state === "loading"}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-accent px-6 py-3 text-[15px] font-bold text-white transition hover:bg-[#e55e00] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98] disabled:cursor-wait disabled:opacity-70"
        >
          {state === "loading" ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          ) : (
            <Bell className="h-5 w-5" aria-hidden />
          )}
          {state === "loading" ? "Joining…" : buttonLabel}
        </button>
      </div>
      {state === "error" && (
        <p className="mt-3 text-sm font-semibold text-[#c81e1e]" role="alert">
          {message}
        </p>
      )}
      <p className={`mt-3 text-xs ${dark ? "text-white/70" : "text-muted"}`}>
        One email when we launch, plus early-access updates. No spam, no sharing your email.
      </p>
    </form>
  );
}
