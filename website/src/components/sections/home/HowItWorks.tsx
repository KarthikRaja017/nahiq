import { CalendarClock, MapPin, ShoppingBag } from "lucide-react";
import Reveal from "@/components/ui/Reveal";

const STEPS = [
  {
    Icon: MapPin,
    step: "Step 1",
    title: "Discover restaurants nearby",
    text: "Open NahiQ, see what's around you, and pick a place you actually want to eat at.",
  },
  {
    Icon: ShoppingBag,
    step: "Step 2",
    title: "Choose your food and order ahead",
    text: "Build your order from the full menu and choose when you want it ready — now or later.",
  },
  {
    Icon: CalendarClock,
    step: "Step 3",
    title: "Arrive and collect your order",
    text: "Get notified the moment it's ready. Walk in, collect from the counter, and get on with your day.",
  },
];

export default function HowItWorks() {
  return (
    <section className="bg-white py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <Reveal>
          <div className="text-center">
            <p className="text-sm font-bold uppercase tracking-[0.2em] text-royal">How NahiQ works</p>
            <h2 className="mx-auto mt-3 max-w-xl text-4xl sm:text-5xl">How NahiQ Works?</h2>
            <p className="mx-auto mt-4 text-lg text-muted">Three Simple Steps. Zero Queue Hassle.</p>
          </div>
        </Reveal>
        <div className="relative mt-14 grid gap-10 md:grid-cols-3 md:gap-6">
          <div className="pointer-events-none absolute left-[16%] right-[16%] top-10 hidden border-t-2 border-dashed border-royal/30 md:block" aria-hidden />
          {STEPS.map(({ Icon, step, title, text }, i) => (
            <Reveal key={step} delay={i * 0.12}>
              <div className="relative flex flex-col items-center text-center">
                <span className="relative z-10 flex h-20 w-20 items-center justify-center rounded-full bg-primary text-white shadow-[0_16px_32px_-10px_rgba(53,16,120,0.5)]">
                  <Icon className="h-9 w-9" aria-hidden />
                  <span className="absolute -right-1 -top-1 flex h-7 w-7 items-center justify-center rounded-full bg-accent text-xs font-extrabold text-white ring-4 ring-white">
                    {i + 1}
                  </span>
                </span>
                <p className="mt-6 text-sm font-bold uppercase tracking-[0.18em] text-accent">{step}</p>
                <h3 className="mt-2 max-w-xs text-2xl font-bold">{title}</h3>
                <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-muted">{text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
