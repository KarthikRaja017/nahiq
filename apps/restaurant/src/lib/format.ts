export const inr = (paise: number | null | undefined) =>
  `₹${(((paise ?? 0) / 100)).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/** Backend timestamps are UTC; SQLite serialises them without an offset.
 *  A naive ISO string must therefore be read as UTC, not browser-local —
 *  otherwise every elapsed timer is off by the local UTC offset. */
export function parseApiDate(iso: string | null | undefined): Date {
  if (!iso) return new Date(NaN);
  const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso.trim());
  return new Date(hasTz ? iso : `${iso}Z`);
}
export const fmtTime = (iso: string) => {
  const d = parseApiDate(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
};
export const fmtDate = (iso: string) => {
  const d = parseApiDate(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};
export const minsAgo = (iso: string) => {
  const ms = Date.now() - parseApiDate(iso).getTime();
  if (Number.isNaN(ms)) return "";
  const m = Math.max(0, Math.floor(ms / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ${m % 60}m ago`;
};
/** Local (browser) calendar date, YYYY-MM-DD — "today" for the kitchen. */
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const localDateISO = (iso: string) => {
  const d = parseApiDate(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const isToday = (iso: string) => localDateISO(iso) === todayISO();

let _audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!_audioCtx || _audioCtx.state === "closed") {
    _audioCtx = new Ctx();
  }
  return _audioCtx;
}

/** Unlock WebAudio on a user gesture so background order alerts can play immediately. */
export async function unlockAudio(): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === "suspended") await ctx.resume();
    return ctx.state === "running";
  } catch {
    return false;
  }
}

export function isAudioSuspended(): boolean {
  try {
    const ctx = getAudioContext();
    return !ctx || ctx.state !== "running";
  } catch {
    return false;
  }
}

/** Loud, unique 4-note NahiQ kitchen chime for incoming pending orders. */
export async function beep(): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === "suspended") await ctx.resume();
    if (ctx.state !== "running") return false;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-6, ctx.currentTime);
    comp.knee.setValueAtTime(6, ctx.currentTime);
    comp.ratio.setValueAtTime(12, ctx.currentTime);
    comp.attack.setValueAtTime(0.002, ctx.currentTime);
    comp.release.setValueAtTime(0.15, ctx.currentTime);
    comp.connect(ctx.destination);

    // Distinct ascending 4-note kitchen POS motif, repeated twice for urgency
    const notes: [number, number, number][] = [
      [0.0, 659.25, 0.14],   // E5
      [0.14, 880.0, 0.14],   // A5
      [0.28, 1108.73, 0.14], // C#6
      [0.42, 1318.51, 0.26], // E6
      [0.78, 987.77, 0.14],  // B5
      [0.92, 1318.51, 0.32], // E6
    ];

    notes.forEach(([delay, freq, dur]) => {
      const start = ctx.currentTime + delay;
      const stop = start + dur;

      // Primary bright tone + octave harmonic for strong speaker cut-through
      const oscMain = ctx.createOscillator();
      const oscHarm = ctx.createOscillator();
      const gMain = ctx.createGain();
      const gHarm = ctx.createGain();

      oscMain.type = "triangle";
      oscMain.frequency.setValueAtTime(freq, start);

      oscHarm.type = "square";
      oscHarm.frequency.setValueAtTime(freq * 2, start);

      gMain.gain.setValueAtTime(0.001, start);
      gMain.gain.exponentialRampToValueAtTime(0.85, start + 0.012);
      gMain.gain.exponentialRampToValueAtTime(0.001, stop);

      gHarm.gain.setValueAtTime(0.001, start);
      gHarm.gain.exponentialRampToValueAtTime(0.28, start + 0.01);
      gHarm.gain.exponentialRampToValueAtTime(0.001, stop * 0.99);

      oscMain.connect(gMain).connect(comp);
      oscHarm.connect(gHarm).connect(comp);

      oscMain.start(start);
      oscMain.stop(stop + 0.02);
      oscHarm.start(start);
      oscHarm.stop(stop + 0.02);
    });
    return true;
  } catch {
    return false;
  }
}
