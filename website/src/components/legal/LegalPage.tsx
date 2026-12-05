import type { ReactNode } from "react";

const DRAFT_NOTE =
  "Draft — have reviewed by Indian legal counsel before public launch.";

/** Shared shell for the NahiQ legal pages (Phase 3). Every legal page
 *  carries the draft-review notice at the top until counsel signs off. */
export default function LegalPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: ReactNode;
}) {
  return (
    <article className="bg-white">
      <section className="bg-lavender">
        <div className="mx-auto max-w-3xl px-5 py-14 lg:px-8 lg:py-20">
          <p className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-900">
            {DRAFT_NOTE}
          </p>
          <h1 className="mt-6 text-4xl sm:text-5xl">{title}</h1>
          <p className="mt-4 text-lg leading-relaxed text-muted">{intro}</p>
          <p className="mt-4 text-sm font-semibold text-muted">
            Effective date: at public launch · Version 1.0 · Governing law:
            India
          </p>
        </div>
      </section>
      <section className="mx-auto max-w-3xl px-5 py-12 lg:px-8 lg:py-16">
        <div className="legal-body space-y-5 text-[16px] leading-relaxed text-muted [&_h2]:mt-10 [&_h2]:text-2xl [&_h2]:font-extrabold [&_h2]:text-ink [&_h3]:mt-8 [&_h3]:text-lg [&_h3]:font-bold [&_h3]:text-ink [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-6 [&_p]:text-muted [&_strong]:text-ink">
          {children}
        </div>
      </section>
    </article>
  );
}
