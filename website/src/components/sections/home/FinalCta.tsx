import { Rocket } from "lucide-react";
import NotifyForm from "@/components/ui/NotifyForm";
import Reveal from "@/components/ui/Reveal";

export default function FinalCta() {
  return (
    <section className="bg-white py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <Reveal>
          <div className="relative overflow-hidden rounded-[2rem] border border-line bg-lavender px-6 py-14 text-center sm:px-12">
            <div className="pointer-events-none absolute -left-16 -top-16 h-56 w-56 rounded-full bg-lavender-light" aria-hidden />
            <div className="pointer-events-none absolute -bottom-20 -right-10 h-56 w-56 rounded-full bg-lavender-light" aria-hidden />
            <div className="relative mx-auto max-w-2xl">
              <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-accent text-white shadow-[0_14px_30px_rgba(255,106,0,0.4)]">
                <Rocket className="h-8 w-8" aria-hidden />
              </span>
              <h2 className="mt-6 text-4xl sm:text-5xl">Your Time Deserves Better.</h2>
              <p className="mx-auto mt-4 max-w-[52ch] text-lg text-muted">
                NahiQ is coming soon. Join the launch list and be among the first to experience a
                better way to enjoy restaurants.
              </p>
              <div className="mx-auto mt-8 flex justify-center">
                <NotifyForm source="homepage" id="notify-email-final" />
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
