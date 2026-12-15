"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BellRing, Volume2, VolumeX } from "lucide-react";
import { authedApi, getStoredUser } from "@/lib/api";
import { restaurantId } from "@/lib/orders";
import { beep, unlockAudio } from "@/lib/format";

export function isOrderSoundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  return localStorage.getItem("nahiq_order_sound") !== "0";
}

export default function PendingOrderAlert() {
  const pathname = usePathname();
  const [pendingCount, setPendingCount] = useState(0);
  const [soundOn, setSoundOn] = useState(true);
  const [audioBlocked, setAudioBlocked] = useState(false);

  const checkPending = useCallback(async () => {
    const u = getStoredUser();
    if (!u || u.role !== "shop_owner") {
      setPendingCount(0);
      return;
    }
    const rid = restaurantId();
    try {
      const orders = await authedApi().listOrders(rid ? { restaurant_id: rid } : {});
      setPendingCount(orders.filter((o) => o.status === "PENDING_ACCEPTANCE").length);
    } catch {
      /* ignore transient poll errors */
    }
  }, []);

  useEffect(() => {
    setSoundOn(isOrderSoundEnabled());
    void checkPending();
    const poll = setInterval(() => void checkPending(), 5000);
    const onOrdersChanged = () => void checkPending();
    const onSoundChanged = () => setSoundOn(isOrderSoundEnabled());
    window.addEventListener("nahiq:orders-changed", onOrdersChanged);
    window.addEventListener("nahiq:sound-changed", onSoundChanged);
    return () => {
      clearInterval(poll);
      window.removeEventListener("nahiq:orders-changed", onOrdersChanged);
      window.removeEventListener("nahiq:sound-changed", onSoundChanged);
    };
  }, [checkPending, pathname]);

  // Unlock browser AudioContext on the first interaction anywhere in the portal.
  useEffect(() => {
    const unlock = () => {
      void unlockAudio().then((ok) => {
        if (ok) setAudioBlocked(false);
      });
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // Repeat alert beep every 3s for as long as there are pending orders awaiting acceptance.
  useEffect(() => {
    if (pendingCount <= 0 || !soundOn) return;
    let active = true;
    const play = () => {
      void beep().then((ok) => {
        if (active) setAudioBlocked(!ok);
      });
    };
    play();
    const timer = setInterval(play, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [pendingCount, soundOn]);

  if (pendingCount <= 0) return null;

  const toggleSound = () => {
    const next = !soundOn;
    localStorage.setItem("nahiq_order_sound", next ? "1" : "0");
    setSoundOn(next);
    window.dispatchEvent(new Event("nahiq:sound-changed"));
    if (next) void unlockAudio().then((ok) => setAudioBlocked(!ok));
  };

  return (
    <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-accent to-amber-500 px-3 py-2 text-[13px] font-extrabold text-white sm:px-4 sm:text-sm">
      <div className="flex items-center gap-2">
        <BellRing size={16} className="animate-bounce" />
        <span>
          {pendingCount} new order{pendingCount === 1 ? "" : "s"} waiting<span className="hidden sm:inline"> for acceptance</span>!
        </span>
        {soundOn && audioBlocked && (
          <button
            type="button"
            onClick={() => void unlockAudio().then((ok) => { if (ok) { setAudioBlocked(false); void beep(); } })}
            className="ml-2 rounded-lg bg-white/20 px-2.5 py-1 text-xs underline hover:bg-white/30 cursor-pointer"
          >
            Click to enable sound
          </button>
        )}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={toggleSound}
          className="inline-flex items-center gap-1 rounded-lg bg-white/20 px-2.5 py-1 text-xs hover:bg-white/30 cursor-pointer"
        >
          {soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
          <span className="hidden min-[420px]:inline">{soundOn ? "Sound on" : "Muted"}</span>
        </button>
        <Link
          href="/orders?tab=new"
          className="rounded-lg bg-white px-3 py-1 text-xs font-extrabold text-amber-700 hover:bg-amber-50"
        >
          Review<span className="hidden sm:inline"> &amp; Accept</span> →
        </Link>
      </div>
    </div>
  );
}
