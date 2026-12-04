"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Bell, Clock, MapPin, Search, ShoppingBag, Star } from "lucide-react";
import { motion } from "framer-motion";
import PhoneMockup, { AppHeader, AppTabs } from "@/components/ui/PhoneMockup";
import { IMAGES } from "@/lib/data";

/** Faceless queue silhouettes — the "before" NahiQ removes. */
function QueueSilhouettes() {
  const figures = [0, 1, 2, 3, 4];
  return (
    <div className="flex items-end gap-2" aria-hidden>
      {figures.map((i) => (
        <div key={i} className="animate-queue" style={{ animationDelay: `${i * 0.35}s` }}>
          <div className={`mx-auto rounded-full bg-primary/25 ${i % 2 === 0 ? "h-5 w-5" : "h-4 w-4"}`} />
          <div className={`mt-1 rounded-t-full bg-primary/25 ${i % 2 === 0 ? "h-9 w-7" : "h-7 w-6"}`} />
        </div>
      ))}
    </div>
  );
}

export default function Hero() {
  return (
    <section className="relative overflow-hidden bg-lavender">
      {/* decorative purple wash */}
      <div className="pointer-events-none absolute -right-32 -top-32 h-[480px] w-[480px] rounded-full bg-lavender-light" aria-hidden />
      <div className="pointer-events-none absolute -bottom-40 -left-32 h-[420px] w-[420px] rounded-full bg-[#e2d4ff]" aria-hidden />

      <div className="relative mx-auto grid max-w-7xl gap-14 px-5 pb-20 pt-14 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:px-8 lg:pb-28 lg:pt-20">
        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>
          <p className="inline-flex items-center gap-2 rounded-full border border-royal/25 bg-white px-4 py-1.5 text-[13px] font-bold text-primary">
            <span className="h-2 w-2 rounded-full bg-accent" aria-hidden />
            Launching soon in India
          </p>
          <h1 className="mt-6 text-[44px] leading-[1.04] sm:text-6xl lg:text-[68px]">
            Skip the <span className="text-accent">Queue.</span>
            <br />
            Order Ahead.
            <br />
            Live More.
          </h1>
          <p className="mt-6 max-w-[52ch] text-lg leading-relaxed text-muted">
            Discover restaurants, place your order in advance, and enjoy your favourite food
            without wasting time waiting.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link
              href="#notify"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-accent px-7 py-3.5 text-base font-bold text-white shadow-[0_12px_28px_rgba(255,106,0,0.35)] transition hover:bg-[#e55e00] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98]"
            >
              <Bell className="h-5 w-5" aria-hidden />
              Get Launch Updates
            </Link>
            <Link
              href="/for-restaurants"
              className="inline-flex items-center justify-center gap-2 rounded-full border-2 border-primary bg-white px-7 py-3.5 text-base font-bold text-primary transition hover:bg-lavender focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98]"
            >
              For Restaurant Owners
              <ArrowRight className="h-5 w-5" aria-hidden />
            </Link>
          </div>
          <ul className="mt-10 flex flex-wrap gap-x-8 gap-y-3">
            {[
              { Icon: Clock, label: "No More Waiting" },
              { Icon: ShoppingBag, label: "Order Ahead" },
              { Icon: MapPin, label: "Pick Up or Dine In" },
            ].map(({ Icon, label }) => (
              <li key={label} className="flex items-center gap-2 text-[15px] font-bold text-ink">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-royal shadow-[0_4px_12px_rgba(53,16,120,0.12)]">
                  <Icon className="h-4.5 w-4.5" aria-hidden />
                </span>
                {label}
              </li>
            ))}
          </ul>
        </motion.div>

        {/* Visual: phone + food + queue-crossing line */}
        <motion.div
          initial={{ opacity: 0, y: 32 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
          className="relative mx-auto flex flex-col items-center lg:mx-0"
        >
          <div className="relative">
            {/* orange diagonal queue-crossing element — runs behind the phone
                so it never strikes through the app text */}
            <div
              className="absolute -left-[18%] top-[58%] z-0 h-1.5 w-[136%] -translate-y-1/2 -rotate-[20deg] rounded-full bg-accent shadow-[0_6px_18px_rgba(255,106,0,0.5)]"
              aria-hidden
            />
            <div className="animate-float relative z-10">
              <PhoneMockup>
                <AppHeader title="Good evening" subtitle="Chennai · 6:30 PM" />
                <div className="px-5">
                  <div className="flex items-center gap-2 rounded-full border border-line bg-lavender px-4 py-2.5">
                    <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                    <span className="text-sm font-medium text-muted">Search restaurants, dishes…</span>
                  </div>
                  <p className="mt-5 text-sm font-bold text-ink">Popular near you</p>
                  <div className="mt-3 space-y-3">
                    {[
                      { name: "The Burger Theory", meta: "Burgers · 1.2 km · 25 min", img: IMAGES.burger, rating: "4.8" },
                      { name: "Slice & Dice Pizzeria", meta: "Pizza · 0.8 km · 20 min", img: IMAGES.pizza, rating: "4.7" },
                    ].map((r) => (
                      <div key={r.name} className="flex items-center gap-3 rounded-2xl border border-line bg-white p-2.5">
                        <Image src={r.img} alt={r.name} width={64} height={64} className="h-16 w-16 shrink-0 rounded-xl object-cover" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-ink">{r.name}</p>
                          <p className="truncate text-xs text-muted">{r.meta}</p>
                          <p className="mt-0.5 flex items-center gap-1 text-xs font-bold text-ink">
                            <Star className="h-3.5 w-3.5 fill-accent text-accent" aria-hidden /> {r.rating}
                            <span className="ml-1 rounded-full bg-lavender px-2 py-0.5 text-[10px] font-bold text-royal">No queue</span>
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 rounded-2xl bg-primary p-4 text-white">
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-white/70">Your pickup · 7:00 PM</p>
                    <p className="mt-1 text-sm font-bold">Smash Burger Meal — ready in 12 min</p>
                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/25">
                      <div className="h-full w-2/3 rounded-full bg-accent" />
                    </div>
                    <p className="mt-2 text-xs font-medium text-white/80">Being prepared · collect at counter 2</p>
                  </div>
                </div>
                <AppTabs active="home" />
              </PhoneMockup>
            </div>

            {/* floating food photos */}
            <div className="animate-float-slow absolute -right-8 top-6 hidden w-32 rotate-6 overflow-hidden rounded-3xl border-4 border-white shadow-[0_18px_36px_rgba(33,19,63,0.3)] sm:block lg:-right-14">
              <Image src={IMAGES.fries} alt="Golden fries" width={160} height={120} className="h-24 w-full object-cover" />
            </div>
            <div className="animate-float absolute -left-10 bottom-16 hidden w-36 -rotate-6 overflow-hidden rounded-3xl border-4 border-white shadow-[0_18px_36px_rgba(33,19,63,0.3)] sm:block lg:-left-16">
              <Image src={IMAGES.burgerAlt} alt="Gourmet burger" width={180} height={130} className="h-28 w-full object-cover" />
            </div>
          </div>

          <div className="mt-8 flex items-center gap-4 rounded-2xl border border-line bg-white/80 px-5 py-3 shadow-[0_10px_24px_rgba(53,16,120,0.08)]">
            <QueueSilhouettes />
            <p className="max-w-[26ch] text-sm font-bold leading-snug text-ink">
              The queue ends here. <span className="text-accent">Your time comes back.</span>
            </p>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
