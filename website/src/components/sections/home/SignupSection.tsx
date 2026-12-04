import { BellRing, Mail, Rocket, Sparkles } from "lucide-react";
import NotifyForm from "@/components/ui/NotifyForm";
import Reveal from "@/components/ui/Reveal";

export default function SignupSection() {
  return (
    <section id="notify" className="scroll-mt-24 bg-white py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <Reveal>
          <div className="relative overflow-hidden rounded-[2rem] bg-primary px-6 py-12 sm:px-12 lg:px-16">
            <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-royal" aria-hidden />
            <div className="pointer-events-none absolute -bottom-28 -left-16 h-64 w-64 rounded-full bg-bright/60" aria-hidden />
            <div className="relative grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
              <div>
                <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-[13px] font-bold text-white">
                  <Sparkles className="h-4 w-4 text-accent-light" aria-hidden />
                  Launch list is open
                </p>
                <h2 className="mt-5 text-4xl text-white sm:text-5xl">Be the First to Skip the Queue.</h2>
                <p className="mt-4 max-w-[48ch] text-base leading-relaxed text-white/80">
                  Join the NahiQ launch list and receive an email when we go live in your city.
                </p>
                <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm font-bold text-white">
                  <li className="flex items-center gap-2">
                    <BellRing className="h-4 w-4 text-accent-light" aria-hidden /> Launch updates
                  </li>
                  <li className="flex items-center gap-2">
                    <Rocket className="h-4 w-4 text-accent-light" aria-hidden /> Early access
                  </li>
                  <li className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-accent-light" aria-hidden /> Special announcements
                  </li>
                </ul>
              </div>
              <div className="rounded-3xl bg-white p-6 sm:p-8">
                <NotifyForm source="homepage" id="notify-email-home" />
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
