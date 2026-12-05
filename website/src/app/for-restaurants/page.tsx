import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChefHat,
  Clock,
  HandPlatter,
  IndianRupee,
  Megaphone,
  PackageCheck,
  SlidersHorizontal,
  TrendingUp,
  Users,
} from "lucide-react";
import NotifyForm from "@/components/ui/NotifyForm";
import Faq from "@/components/ui/Faq";
import Reveal from "@/components/ui/Reveal";
import PricingSection from "@/components/sections/PricingSection";
import { IMAGES, RESTAURANT_FAQS } from "@/lib/data";

export const metadata: Metadata = {
  title: "For Restaurants — Partner with NahiQ",
  description:
    "Give your customers a smarter way to order ahead and collect their favourite food. Join NahiQ as a restaurant partner before launch.",
};

const WHY = [
  {
    Icon: TrendingUp,
    title: "More orders, less chaos",
    text: "Advance orders spread demand across the day, so your kitchen plans instead of firefighting a sudden rush.",
  },
  {
    Icon: Clock,
    title: "Shorter queues at the counter",
    text: "Pickup customers arrive, collect and leave. Your counter stays free for dine-in guests.",
  },
  {
    Icon: Users,
    title: "Customers who come back",
    text: "A smooth pickup experience is a reason to return — and to tell friends about your restaurant.",
  },
  {
    Icon: BarChart3,
    title: "Know your demand",
    text: "See what's ordered, when, and how often — and plan menus, staffing and stock around real demand.",
  },
];

const WORKFLOW = [
  { step: "1", title: "Order arrives", text: "A customer orders ahead and picks a pickup slot. The order appears on your dashboard instantly." },
  { step: "2", title: "Kitchen prepares", text: "Your team sees a clear prep timeline. Mark items as preparing, then ready." },
  { step: "3", title: "Customer notified", text: "NahiQ notifies the customer the moment the order is ready — no phone calls, no waiting." },
  { step: "4", title: "Counter pickup", text: "The customer shows their order number, collects from the counter, and you're done." },
];

const ORDERS = [
  { id: "#NQ-2841", items: "2× Smash Burger Meal", time: "7:00 PM", status: "Preparing", tone: "bg-accent/10 text-accent" },
  { id: "#NQ-2842", items: "1× Butter Chicken + Naan", time: "7:15 PM", status: "New", tone: "bg-royal/10 text-royal" },
  { id: "#NQ-2843", items: "3× Veg Hakka Noodles", time: "7:30 PM", status: "Ready", tone: "bg-emerald-600/10 text-emerald-700" },
  { id: "#NQ-2844", items: "1× Margherita Pizza", time: "7:45 PM", status: "Scheduled", tone: "bg-lavender text-primary" },
];

export default function ForRestaurantsPage() {
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden bg-lavender">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-lavender-light" aria-hidden />
        <div className="relative mx-auto grid max-w-7xl gap-12 px-5 py-16 lg:grid-cols-2 lg:items-center lg:px-8 lg:py-24">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-royal/25 bg-white px-4 py-1.5 text-[13px] font-bold text-primary">
              <ChefHat className="h-4 w-4" aria-hidden />
              For restaurant partners
            </p>
            <h1 className="mt-6 text-4xl sm:text-5xl lg:text-[56px]">More Orders. Less Waiting. Better Customer Experiences.</h1>
            <p className="mt-5 max-w-[54ch] text-lg leading-relaxed text-muted">
              Give your customers a smarter way to order ahead and collect their favourite food
              while making restaurant operations more convenient.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link
                href="#partner"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-accent px-7 py-3.5 text-base font-bold text-white shadow-[0_12px_28px_rgba(255,106,0,0.35)] transition hover:bg-[#e55e00] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98]"
              >
                Become a Partner
                <ArrowRight className="h-5 w-5" aria-hidden />
              </Link>
              <Link
                href="#how"
                className="inline-flex items-center justify-center gap-2 rounded-full border-2 border-primary bg-white px-7 py-3.5 text-base font-bold text-primary transition hover:bg-lavender focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98]"
              >
                See how it works
              </Link>
            </div>
          </div>
          <div className="relative">
            <div className="overflow-hidden rounded-[2rem] border-4 border-white shadow-[0_28px_56px_-20px_rgba(33,19,63,0.4)]">
              <Image src={IMAGES.restaurantAlt} alt="A busy restaurant dining room" width={900} height={620} className="aspect-[4/3] w-full object-cover" priority />
            </div>
            <div className="absolute -bottom-6 left-5 flex items-center gap-3 rounded-2xl bg-white px-5 py-4 shadow-[0_16px_32px_rgba(33,19,63,0.2)]">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-lavender text-royal">
                <PackageCheck className="h-6 w-6" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-extrabold text-ink">42 advance orders today</p>
                <p className="text-xs text-muted">Zero queue at the counter</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Why partner */}
      <section className="bg-white py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <Reveal>
            <div className="max-w-2xl">
              <p className="text-sm font-bold uppercase tracking-[0.2em] text-royal">Why partner with NahiQ</p>
              <h2 className="mt-3 text-4xl sm:text-5xl">Built to help your restaurant, not add to its workload.</h2>
            </div>
          </Reveal>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {WHY.map(({ Icon, title, text }, i) => (
              <Reveal key={title} delay={i * 0.08}>
                <article className="h-full rounded-3xl border border-line bg-white p-7 transition duration-300 hover:-translate-y-1.5 hover:border-royal/40 hover:shadow-[0_20px_40px_-16px_rgba(53,16,120,0.25)]">
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-white">
                    <Icon className="h-7 w-7" aria-hidden />
                  </span>
                  <h3 className="mt-5 text-xl font-bold">{title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-muted">{text}</p>
                </article>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Dashboard preview */}
      <section id="how" className="scroll-mt-24 bg-lavender py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <Reveal>
              <p className="text-sm font-bold uppercase tracking-[0.2em] text-royal">Order management preview</p>
              <h2 className="mt-3 text-4xl sm:text-5xl">One dashboard. Every advance order, in order.</h2>
              <p className="mt-5 max-w-[54ch] text-lg leading-relaxed text-muted">
                Orders arrive with a pickup time attached, so your kitchen works to a plan.
                Accept, prepare, mark ready — and NahiQ handles the customer notification.
              </p>
              <ul className="mt-7 space-y-3">
                {[
                  "Live order queue with pickup times",
                  "Prep status your whole team can see",
                  "Pause ordering instantly during a rush",
                  "Menu, prices and availability in your control",
                ].map((t) => (
                  <li key={t} className="flex items-start gap-3 text-[15px] font-semibold text-ink">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-royal" aria-hidden />
                    {t}
                  </li>
                ))}
              </ul>
            </Reveal>
            <Reveal delay={0.12}>
              {/* Tablet dashboard mockup */}
              <div className="rounded-[1.8rem] border-[10px] border-ink bg-white p-5 shadow-[0_30px_60px_-18px_rgba(33,19,63,0.45)] sm:p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-royal">NahiQ Partner</p>
                    <p className="text-lg font-extrabold text-ink">Today&rsquo;s orders</p>
                  </div>
                  <span className="rounded-full bg-lavender px-3 py-1.5 text-xs font-bold text-primary">Open · 12:00–10:00 PM</span>
                </div>
                <div className="mt-5 grid grid-cols-3 gap-3 text-center">
                  {[
                    { label: "Advance orders", value: "42" },
                    { label: "Ready to collect", value: "9" },
                    { label: "Avg. prep time", value: "14 min" },
                  ].map((s) => (
                    <div key={s.label} className="rounded-2xl bg-lavender px-2 py-3">
                      <p className="text-xl font-extrabold text-primary">{s.value}</p>
                      <p className="text-[11px] font-semibold text-muted">{s.label}</p>
                    </div>
                  ))}
                </div>
                <ul className="mt-5 space-y-3">
                  {ORDERS.map((o) => (
                    <li key={o.id} className="flex items-center justify-between gap-3 rounded-2xl border border-line px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-ink">{o.id} · {o.items}</p>
                        <p className="text-xs text-muted">Pickup {o.time}</p>
                      </div>
                      <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${o.tone}`}>{o.status}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Pickup workflow */}
      <section className="bg-white py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <Reveal>
            <div className="max-w-2xl">
              <p className="text-sm font-bold uppercase tracking-[0.2em] text-royal">Pickup order workflow</p>
              <h2 className="mt-3 text-4xl sm:text-5xl">From order to counter in four calm steps.</h2>
            </div>
          </Reveal>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW.map(({ step, title, text }, i) => (
              <Reveal key={step} delay={i * 0.08}>
                <article className="h-full rounded-3xl border border-line bg-lavender p-7">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-accent text-lg font-extrabold text-white">{step}</span>
                  <h3 className="mt-5 text-xl font-bold">{title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-muted">{text}</p>
                </article>
              </Reveal>
            ))}
          </div>
          <Reveal delay={0.1}>
            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {[
                { Icon: SlidersHorizontal, title: "You stay in control", text: "Menu, prices, prep times, pickup slots and availability — change them any time, instantly." },
                { Icon: Megaphone, title: "Get discovered", text: "Your restaurant appears to people nearby who are already looking for food like yours." },
                { Icon: IndianRupee, title: "Clear payouts", text: "Customers pay in the app when they order. Settlement terms are shared during partner onboarding." },
              ].map(({ Icon, title, text }) => (
                <article key={title} className="flex gap-4 rounded-3xl border border-line bg-white p-6">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-lavender text-royal">
                    <Icon className="h-6 w-6" aria-hidden />
                  </span>
                  <div>
                    <h3 className="text-lg font-bold">{title}</h3>
                    <p className="mt-1 text-[15px] text-muted">{text}</p>
                  </div>
                </article>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      {/* Pricing — real launch pricing from the backend plan catalogue */}
      <section className="bg-lavender py-16 lg:py-20">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <Reveal>
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-bold uppercase tracking-[0.2em] text-royal">Subscription &amp; partnership</p>
              <h2 className="mt-3 text-4xl sm:text-5xl">Simple monthly pricing. No commission on orders.</h2>
              <p className="mx-auto mt-4 max-w-[56ch] text-lg text-muted">
                One flat subscription per outlet — customers order free, and you keep every
                rupee of every order. Prices are read live from our plan catalogue.
              </p>
            </div>
          </Reveal>
          <div className="mt-10">
            <PricingSection />
          </div>
          <p className="mt-8 text-center text-sm text-muted">
            Register your interest below and we will confirm onboarding and launch timing for your city.
          </p>
        </div>
      </section>

      {/* FAQ */}
      <section className="bg-white py-16 lg:py-24">
        <div className="mx-auto max-w-4xl px-5 lg:px-8">
          <Reveal>
            <h2 className="text-center text-4xl sm:text-5xl">Frequently Asked Questions</h2>
            <p className="mx-auto mt-4 max-w-xl text-center text-lg text-muted">
              Straight answers for restaurant owners considering NahiQ.
            </p>
          </Reveal>
          <div className="mt-10">
            <Faq items={RESTAURANT_FAQS} />
          </div>
        </div>
      </section>

      {/* Partner registration CTA */}
      <section id="partner" className="scroll-mt-24 bg-white pb-16 lg:pb-24">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <Reveal>
            <div className="relative overflow-hidden rounded-[2rem] bg-primary px-6 py-12 sm:px-12">
              <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-royal" aria-hidden />
              <div className="relative grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
                <div>
                  <h2 className="text-4xl text-white sm:text-5xl">Join NahiQ before we launch in your city.</h2>
                  <p className="mt-4 max-w-[48ch] text-base leading-relaxed text-white/80">
                    Early partners help shape the dashboard and are featured first at launch.
                    Leave your email and we will be in touch about onboarding.
                  </p>
                  <p className="mt-4 flex items-center gap-2 text-sm font-bold text-white">
                    <HandPlatter className="h-5 w-5 text-accent-light" aria-hidden />
                    Restaurants, cafés, cloud kitchens and food courts welcome.
                  </p>
                </div>
                <div className="rounded-3xl bg-white p-6 sm:p-8">
                  <NotifyForm source="restaurant" id="notify-email-restaurant" buttonLabel="Register Interest" placeholder="Your restaurant email" />
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
