import { Clock, Compass, ListOrdered, UtensilsCrossed } from "lucide-react";
import Reveal from "@/components/ui/Reveal";

const BENEFITS = [
  {
    Icon: Clock,
    title: "No More Waiting",
    text: "Order before you arrive and walk straight to the counter. Your food is ready when you are.",
    accent: "Save 20–30 minutes per visit",
  },
  {
    Icon: UtensilsCrossed,
    title: "Order Your Way",
    text: "Browse full menus, customise your order and pick a pickup time that fits your day.",
    accent: "Your food, your schedule",
  },
  {
    Icon: ListOrdered,
    title: "Stay Updated",
    text: "Live preparation updates and a clear “ready to collect” notification — no guessing, no hovering.",
    accent: "Know exactly when it's ready",
  },
  {
    Icon: Compass,
    title: "Discover Nearby",
    text: "Find restaurants around you, from neighbourhood favourites to new places worth trying.",
    accent: "Your next favourite, closer",
  },
];

export default function Benefits() {
  return (
    <section className="bg-lavender py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <Reveal>
          <div className="max-w-2xl">
            <p className="text-sm font-bold uppercase tracking-[0.2em] text-royal">Why NahiQ</p>
            <h2 className="mt-3 text-4xl sm:text-5xl">Your Time Is Too Valuable to Wait.</h2>
            <p className="mt-4 text-lg text-muted">
              Queues steal the best part of eating out. NahiQ gives that time back — one advance order at a time.
            </p>
          </div>
        </Reveal>
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {BENEFITS.map(({ Icon, title, text, accent }, i) => (
            <Reveal key={title} delay={i * 0.08}>
              <article className="group h-full rounded-3xl border border-line bg-white p-7 transition duration-300 hover:-translate-y-1.5 hover:border-royal/40 hover:shadow-[0_20px_40px_-16px_rgba(53,16,120,0.25)] focus-within:-translate-y-1.5">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-white transition duration-300 group-hover:bg-accent">
                  <Icon className="h-7 w-7" aria-hidden />
                </span>
                <h3 className="mt-5 text-xl font-bold">{title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-muted">{text}</p>
                <p className="mt-4 text-sm font-bold text-accent">{accent}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
