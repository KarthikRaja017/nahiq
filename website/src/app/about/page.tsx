import type { Metadata } from "next";
import Image from "next/image";
import { Clock, Eye, HandHeart, Heart, Lightbulb, Rocket, Target, Users } from "lucide-react";
import NotifyForm from "@/components/ui/NotifyForm";
import Reveal from "@/components/ui/Reveal";
import { IMAGES } from "@/lib/data";

export const metadata: Metadata = {
  title: "About Us — NahiQ",
  description:
    "Why we are building NahiQ: your time is worth more than waiting. The story, mission and vision behind India's advance-ordering platform.",
};

const VALUES = [
  {
    Icon: Clock,
    title: "Time is the real luxury",
    text: "Money can be earned back. Minutes cannot. Every design decision at NahiQ starts from that truth.",
  },
  {
    Icon: Users,
    title: "Good for both sides",
    text: "A product that only helps customers — or only helps restaurants — will not last. NahiQ is built to be fair to both.",
  },
  {
    Icon: Heart,
    title: "Food is about people",
    text: "Meals are birthdays, reunions, late-night cravings and quiet dinners. We exist to protect the moment, not interrupt it.",
  },
  {
    Icon: Lightbulb,
    title: "Simple beats clever",
    text: "If a feature needs explaining, it is not finished. The best experience is the one you barely notice.",
  },
];

export default function AboutPage() {
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden bg-lavender">
        <div className="pointer-events-none absolute -left-24 top-10 h-80 w-80 rounded-full bg-lavender-light" aria-hidden />
        <div className="relative mx-auto max-w-7xl px-5 py-16 text-center lg:px-8 lg:py-24">
          <Reveal>
            <p className="inline-flex items-center gap-2 rounded-full border border-royal/25 bg-white px-4 py-1.5 text-[13px] font-bold text-primary">
              <Rocket className="h-4 w-4" aria-hidden />
              Our story
            </p>
            <h1 className="mx-auto mt-6 max-w-3xl text-4xl sm:text-6xl">Your Time Is Worth More Than Waiting.</h1>
            <p className="mx-auto mt-5 max-w-[62ch] text-lg leading-relaxed text-muted">
              NahiQ began with a simple frustration: watching people stand in line for food they
              had already decided to buy. We are building the alternative.
            </p>
          </Reveal>
          <Reveal delay={0.15}>
            <div className="mx-auto mt-12 max-w-4xl overflow-hidden rounded-[2rem] border-4 border-white shadow-[0_28px_56px_-20px_rgba(33,19,63,0.4)]">
              <Image src={IMAGES.cafe} alt="People enjoying a café without a queue" width={1200} height={520} className="aspect-[21/9] w-full object-cover" priority />
            </div>
          </Reveal>
        </div>
      </section>

      {/* Story */}
      <section className="bg-white py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <div className="grid gap-12 lg:grid-cols-2 lg:items-center">
            <Reveal>
              <p className="text-sm font-bold uppercase tracking-[0.2em] text-royal">The story behind NahiQ</p>
              <h2 className="mt-3 text-4xl sm:text-5xl">It started in a queue.</h2>
              <p className="mt-5 max-w-[56ch] text-lg leading-relaxed text-muted">
                Lunch hour, a popular restaurant, a line out the door. Everyone in it had somewhere
                to be — a meeting, a class, a child waiting at home. The food was worth it. The
                waiting was not.
              </p>
              <p className="mt-4 max-w-[56ch] text-lg leading-relaxed text-muted">
                We asked a simple question: if the restaurant already knows what you want, why do
                you have to stand there and wait for it? The answer became NahiQ — discover,
                order ahead, and collect when it is ready.
              </p>
            </Reveal>
            <Reveal delay={0.12}>
              <div className="grid grid-cols-2 gap-5">
                <div className="rounded-3xl border border-line bg-lavender p-6">
                  <p className="text-4xl font-extrabold text-primary">25<span className="text-2xl"> min</span></p>
                  <p className="mt-2 text-[15px] font-semibold text-ink">Average time lost queueing for a meal, per visit</p>
                </div>
                <div className="mt-8 rounded-3xl bg-primary p-6 text-white">
                  <p className="text-4xl font-extrabold">0<span className="text-2xl"> min</span></p>
                  <p className="mt-2 text-[15px] font-semibold text-white/85">Queueing with NahiQ — arrive, collect, go</p>
                </div>
                <div className="col-span-2 overflow-hidden rounded-3xl">
                  <Image src={IMAGES.fineDining} alt="A restaurant table set for dinner" width={900} height={300} className="h-48 w-full object-cover" />
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Problem */}
      <section className="bg-lavender py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <Reveal>
            <div className="max-w-2xl">
              <p className="text-sm font-bold uppercase tracking-[0.2em] text-royal">The problem we want to solve</p>
              <h2 className="mt-3 text-4xl sm:text-5xl">Queues are a design failure, not a fact of life.</h2>
              <p className="mt-5 text-lg leading-relaxed text-muted">
                Restaurants lose customers who walk away from long lines. Customers lose time they
                will never get back. Kitchens get slammed in waves instead of working to a steady,
                predictable flow. Nobody wins — so we are redesigning the flow itself.
              </p>
            </div>
          </Reveal>
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {[
              { title: "For customers", text: "Waiting to order, waiting to pay, waiting to be served — for food you chose before you arrived." },
              { title: "For restaurants", text: "Rush-hour chaos, a crowded counter, and regulars who stop coming because the queue is always there." },
              { title: "For everyone", text: "Peak-hour demand that arrives all at once, when it could have been spread calmly across the day." },
            ].map(({ title, text }, i) => (
              <Reveal key={title} delay={i * 0.08}>
                <article className="h-full rounded-3xl border border-line bg-white p-7">
                  <h3 className="text-xl font-bold">{title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-muted">{text}</p>
                </article>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Mission & vision */}
      <section className="bg-white py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <div className="grid gap-6 lg:grid-cols-2">
            <Reveal>
              <article className="h-full rounded-[2rem] bg-primary p-8 text-white sm:p-10">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15">
                  <Target className="h-7 w-7" aria-hidden />
                </span>
                <h2 className="mt-6 text-3xl text-white sm:text-4xl">Our mission</h2>
                <p className="mt-4 text-lg leading-relaxed text-white/85">
                  To remove unnecessary waiting from eating out — so that every restaurant visit
                  starts with the food, not the queue.
                </p>
              </article>
            </Reveal>
            <Reveal delay={0.1}>
              <article className="h-full rounded-[2rem] border border-line bg-lavender p-8 sm:p-10">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-royal shadow-[0_8px_20px_rgba(53,16,120,0.12)]">
                  <Eye className="h-7 w-7" aria-hidden />
                </span>
                <h2 className="mt-6 text-3xl sm:text-4xl">Our vision</h2>
                <p className="mt-4 text-lg leading-relaxed text-muted">
                  An India where advance ordering is the normal way to eat out — where restaurants
                  run calmer, customers arrive happier, and nobody&rsquo;s evening is spent in a line.
                </p>
              </article>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Why we're building + values */}
      <section className="bg-lavender py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <Reveal>
            <div className="max-w-2xl">
              <p className="text-sm font-bold uppercase tracking-[0.2em] text-royal">What we believe in</p>
              <h2 className="mt-3 text-4xl sm:text-5xl">Why we are building NahiQ.</h2>
              <p className="mt-5 text-lg leading-relaxed text-muted">
                Because technology should give people their time back. Our approach is simple:
                start with the customer&rsquo;s day, design the restaurant&rsquo;s flow around it,
                and keep everything else out of the way.
              </p>
            </div>
          </Reveal>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {VALUES.map(({ Icon, title, text }, i) => (
              <Reveal key={title} delay={i * 0.08}>
                <article className="h-full rounded-3xl border border-line bg-white p-7 transition duration-300 hover:-translate-y-1.5 hover:shadow-[0_20px_40px_-16px_rgba(53,16,120,0.25)]">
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

      {/* Approach */}
      <section className="bg-white py-16 lg:py-24">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <Reveal delay={0.1} className="order-2 lg:order-1">
              <div className="overflow-hidden rounded-[2rem] border-4 border-white shadow-[0_28px_56px_-20px_rgba(33,19,63,0.35)]">
                <Image src={IMAGES.bowl} alt="A freshly prepared meal ready for pickup" width={900} height={620} className="aspect-[4/3] w-full object-cover" />
              </div>
            </Reveal>
            <Reveal className="order-1 lg:order-2">
              <p className="text-sm font-bold uppercase tracking-[0.2em] text-royal">Our approach</p>
              <h2 className="mt-3 text-4xl sm:text-5xl">Better restaurant experiences, built patiently.</h2>
              <p className="mt-5 text-lg leading-relaxed text-muted">
                We are launching city by city, restaurant by restaurant — learning from real
                customers and real kitchens before we scale. No grand promises, no fake listings:
                when NahiQ arrives in your city, it will be ready.
              </p>
              <p className="mt-4 flex items-start gap-3 text-[15px] font-semibold text-ink">
                <HandHeart className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden />
                If you run a restaurant and this resonates, we would love to build it with you.
              </p>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="bg-white pb-16 lg:pb-24">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <Reveal>
            <div className="relative overflow-hidden rounded-[2rem] bg-primary px-6 py-12 text-center sm:px-12">
              <div className="pointer-events-none absolute -left-16 -top-20 h-64 w-64 rounded-full bg-royal" aria-hidden />
              <div className="relative mx-auto max-w-2xl">
                <h2 className="text-4xl text-white sm:text-5xl">Be first in line to skip the line.</h2>
                <p className="mx-auto mt-4 max-w-[52ch] text-lg text-white/80">
                  Join the launch list and we will email you the moment NahiQ goes live in your city.
                </p>
                <div className="mx-auto mt-8 flex justify-center">
                  <NotifyForm source="about" id="notify-email-about" dark />
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
