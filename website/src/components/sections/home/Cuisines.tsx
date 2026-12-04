import Image from "next/image";
import { ArrowUpRight } from "lucide-react";
import Reveal from "@/components/ui/Reveal";
import { CUISINES } from "@/lib/data";

export default function Cuisines() {
  return (
    <section className="bg-white py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <Reveal>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <p className="text-sm font-bold uppercase tracking-[0.2em] text-royal">Cuisine discovery</p>
              <h2 className="mt-3 text-4xl sm:text-5xl">Your Next Favourite Restaurant Is Closer Than You Think.</h2>
            </div>
            <p className="max-w-sm text-[15px] text-muted">
              Category previews of what you will be able to explore at launch — not live restaurant listings.
            </p>
          </div>
        </Reveal>
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {CUISINES.map((c, i) => (
            <Reveal key={c.name} delay={(i % 3) * 0.08}>
              <article className="group cursor-pointer overflow-hidden rounded-3xl border border-line bg-white transition duration-300 hover:-translate-y-1.5 hover:shadow-[0_24px_48px_-20px_rgba(53,16,120,0.35)] focus-within:-translate-y-1.5">
                <div className="relative aspect-[4/3] overflow-hidden">
                  <Image
                    src={c.img}
                    alt={`${c.name} food`}
                    fill
                    sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />
                  <span className="absolute left-4 top-4 rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-primary">
                    {c.count}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-3 p-5">
                  <div>
                    <h3 className="text-xl font-bold">{c.name}</h3>
                    <p className="mt-1 text-sm text-muted">{c.note}</p>
                  </div>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-lavender text-primary transition duration-300 group-hover:bg-accent group-hover:text-white">
                    <ArrowUpRight className="h-5 w-5" aria-hidden />
                  </span>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
