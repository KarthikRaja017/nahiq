import Image from "next/image";
import { ArrowRight, Clock, ShoppingBag } from "lucide-react";
import Reveal from "@/components/ui/Reveal";
import { IMAGES } from "@/lib/data";

export default function Story() {
  return (
    <section className="bg-lavender py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <Reveal>
            <p className="text-sm font-bold uppercase tracking-[0.2em] text-royal">Brand story</p>
            <h2 className="mt-3 text-4xl sm:text-5xl">We Believe Your Time Matters.</h2>
            <p className="mt-5 max-w-[56ch] text-lg leading-relaxed text-muted">
              Every day, people stand in restaurant queues for food they already know they want.
              They wait to order, wait to pay, wait to be served — minutes that add up to hours
              of a life spent standing still.
            </p>
            <p className="mt-4 max-w-[56ch] text-lg leading-relaxed text-muted">
              NahiQ exists to give those minutes back. Order ahead, arrive when your food is
              ready, and spend the time you saved on the people and moments that matter.
            </p>
            <a
              href="/about"
              className="mt-8 inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-[15px] font-bold text-white transition hover:bg-royal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98]"
            >
              Read our story
              <ArrowRight className="h-5 w-5" aria-hidden />
            </a>
          </Reveal>

          <Reveal delay={0.12}>
            <div className="grid grid-cols-2 gap-5">
              {/* Before: waiting */}
              <div className="rounded-3xl border border-line bg-white p-6">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-lavender text-primary">
                  <Clock className="h-6 w-6" aria-hidden />
                </span>
                <p className="mt-4 text-sm font-bold uppercase tracking-[0.16em] text-muted">Before</p>
                <p className="mt-1 text-xl font-bold">Waiting in line</p>
                <div className="mt-4 flex items-end gap-1.5" aria-hidden>
                  {[34, 48, 40, 56, 44].map((h, i) => (
                    <div key={i} className="w-6 rounded-t-md bg-primary/20" style={{ height: `${h}px` }} />
                  ))}
                </div>
                <p className="mt-3 text-sm text-muted">25 minutes, on average, spent queueing for a meal.</p>
              </div>
              {/* After: collecting */}
              <div className="mt-8 rounded-3xl bg-primary p-6 text-white">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 text-white">
                  <ShoppingBag className="h-6 w-6" aria-hidden />
                </span>
                <p className="mt-4 text-sm font-bold uppercase tracking-[0.16em] text-white/70">With NahiQ</p>
                <p className="mt-1 text-xl font-bold">Walk in, collect, go</p>
                <div className="mt-4 flex items-end gap-1.5" aria-hidden>
                  {[12, 16, 14, 18, 13].map((h, i) => (
                    <div key={i} className="w-6 rounded-t-md bg-accent" style={{ height: `${h}px` }} />
                  ))}
                </div>
                <p className="mt-3 text-sm text-white/80">Your order, ready at the time you chose.</p>
              </div>
              <div className="col-span-2 overflow-hidden rounded-3xl">
                <Image
                  src={IMAGES.restaurant}
                  alt="A welcoming restaurant interior"
                  width={900}
                  height={320}
                  className="h-52 w-full object-cover"
                />
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
