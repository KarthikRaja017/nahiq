import Image from "next/image";
import { Bell, CheckCircle2, Clock, MapPin, Minus, Plus, Search, Star } from "lucide-react";
import PhoneMockup, { AppHeader, AppTabs } from "@/components/ui/PhoneMockup";
import Reveal from "@/components/ui/Reveal";
import { IMAGES } from "@/lib/data";

export default function AppPreview() {
  return (
    <section className="overflow-hidden bg-lavender py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <Reveal>
          <div className="max-w-2xl">
            <p className="text-sm font-bold uppercase tracking-[0.2em] text-royal">The app</p>
            <h2 className="mt-3 text-4xl sm:text-5xl">A Smarter Way to Enjoy Restaurants.</h2>
            <p className="mt-4 text-lg text-muted">
              A first look at the NahiQ app — designed around one idea: you should never stand in a queue for food you already chose.
            </p>
          </div>
        </Reveal>

        <div className="mt-14 flex flex-col items-center gap-12 lg:flex-row lg:items-start lg:justify-center lg:gap-8">
          {/* Screen 1 — Discovery */}
          <Reveal delay={0}>
            <PhoneMockup label="Restaurant discovery">
              <AppHeader title="Discover" subtitle="Chennai · Nearby" />
              <div className="px-5">
                <div className="flex items-center gap-2 rounded-full border border-line bg-lavender px-4 py-2.5">
                  <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                  <span className="text-sm font-medium text-muted">Biryani, dosa, burgers…</span>
                </div>
                <div className="mt-4 flex gap-2">
                  {["Nearby", "Top rated", "Open now"].map((chip, i) => (
                    <span
                      key={chip}
                      className={`rounded-full px-3 py-1.5 text-xs font-bold ${i === 0 ? "bg-primary text-white" : "bg-lavender text-primary"}`}
                    >
                      {chip}
                    </span>
                  ))}
                </div>
                <div className="mt-4 space-y-3">
                  {[
                    { name: "Annam Mess", meta: "South Indian · 0.6 km", img: IMAGES.southIndian, rating: "4.9" },
                    { name: "The Burger Theory", meta: "Burgers · 1.2 km", img: IMAGES.burger, rating: "4.8" },
                    { name: "Dragon Wok", meta: "Chinese · 1.8 km", img: IMAGES.chinese, rating: "4.6" },
                  ].map((r) => (
                    <div key={r.name} className="flex items-center gap-3 rounded-2xl border border-line p-2.5">
                      <Image src={r.img} alt={r.name} width={56} height={56} className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-ink">{r.name}</p>
                        <p className="truncate text-xs text-muted">{r.meta}</p>
                        <p className="flex items-center gap-1 text-xs font-bold text-ink">
                          <Star className="h-3.5 w-3.5 fill-accent text-accent" aria-hidden /> {r.rating}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <AppTabs active="home" />
            </PhoneMockup>
          </Reveal>

          {/* Screen 2 — Menu & ordering */}
          <Reveal delay={0.12}>
            <PhoneMockup label="Menu & ordering" className="lg:mt-10">
              <AppHeader title="The Burger Theory" subtitle="Menu · Pickup 7:00 PM" />
              <div className="px-5">
                <div className="overflow-hidden rounded-2xl">
                  <Image src={IMAGES.burger} alt="Smash burger" width={280} height={140} className="h-32 w-full object-cover" />
                </div>
                <div className="mt-4 space-y-3">
                  {[
                    { name: "Smash Burger Meal", price: "₹249", qty: 1 },
                    { name: "Peri Peri Fries", price: "₹129", qty: 0 },
                    { name: "Cold Coffee", price: "₹99", qty: 0 },
                  ].map((item) => (
                    <div key={item.name} className="flex items-center justify-between rounded-2xl border border-line px-4 py-3">
                      <div>
                        <p className="text-sm font-bold text-ink">{item.name}</p>
                        <p className="text-xs font-bold text-accent">{item.price}</p>
                      </div>
                      <span className="flex items-center gap-2">
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-lavender text-primary" aria-hidden>
                          <Minus className="h-4 w-4" />
                        </span>
                        <span className="w-4 text-center text-sm font-bold">{item.qty}</span>
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-white" aria-hidden>
                          <Plus className="h-4 w-4" />
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex items-center justify-between rounded-2xl bg-primary px-4 py-3 text-white">
                  <span className="text-sm font-bold">Total · ₹249</span>
                  <span className="rounded-full bg-accent px-3 py-1 text-xs font-bold">Order ahead</span>
                </div>
              </div>
              <AppTabs active="home" />
            </PhoneMockup>
          </Reveal>

          {/* Screen 3 — Confirmation & pickup status */}
          <Reveal delay={0.24}>
            <PhoneMockup label="Confirmation & pickup status">
              <AppHeader title="Your order" subtitle="Order #NQ-2841" />
              <div className="flex flex-col items-center px-5 pt-2 text-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-lavender">
                  <CheckCircle2 className="h-9 w-9 text-royal" aria-hidden />
                </span>
                <p className="mt-3 text-lg font-extrabold text-ink">Order confirmed</p>
                <p className="text-sm text-muted">The Burger Theory · Pickup 7:00 PM</p>
                <div className="mt-5 w-full rounded-2xl border border-line p-4 text-left">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lavender text-royal">
                      <Clock className="h-4 w-4" aria-hidden />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-ink">Being prepared</p>
                      <p className="text-xs text-muted">Ready in about 12 minutes</p>
                    </div>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-lavender">
                    <div className="h-full w-2/3 rounded-full bg-accent" />
                  </div>
                  <div className="mt-4 flex items-center gap-3 border-t border-line pt-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lavender text-royal">
                      <MapPin className="h-4 w-4" aria-hidden />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-ink">Collect at counter 2</p>
                      <p className="text-xs text-muted">Show order #NQ-2841</p>
                    </div>
                  </div>
                </div>
                <p className="mt-4 flex items-center gap-2 rounded-full bg-lavender px-4 py-2 text-xs font-bold text-primary">
                  <Bell className="h-3.5 w-3.5" aria-hidden />
                  We&rsquo;ll notify you the moment it&rsquo;s ready
                </p>
              </div>
              <AppTabs active="orders" />
            </PhoneMockup>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
