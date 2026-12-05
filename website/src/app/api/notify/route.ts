import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SOURCES = ["homepage", "restaurant", "about"] as const;

type Signup = { email: string; source: string; createdAt: string };

async function loadSignups(file: string): Promise<Signup[]> {
  try {
    const raw = await fs.readFile(file, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const email = typeof body === "object" && body !== null ? String((body as Record<string, unknown>).email ?? "").trim().toLowerCase() : "";
  const sourceRaw = typeof body === "object" && body !== null ? String((body as Record<string, unknown>).source ?? "homepage") : "homepage";
  const source = (SOURCES as readonly string[]).includes(sourceRaw) ? sourceRaw : "homepage";

  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  }

  // Phase 4 — signups live in Postgres (POST /api/v1/waitlist) when the
  // backend is configured; the local JSON file is only the dev fallback
  // for running the marketing site without a backend.
  const apiUrl = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");
  if (apiUrl) {
    try {
      const res = await fetch(`${apiUrl}/api/v1/waitlist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, source }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok) {
        return NextResponse.json(
          { ok: true, message: body?.message ?? "You're on the launch list. We'll email you when NahiQ goes live." },
          { status: res.status },
        );
      }
      // Backend rejected it (e.g. validation) — surface its message.
      return NextResponse.json({ error: body?.detail ?? "Could not join the launch list." }, { status: res.status });
    } catch {
      // Backend unreachable in dev: fall through to the local file below.
    }
  }

  const file = path.join(process.cwd(), "data", "signups.json");
  const signups = await loadSignups(file);
  const existing = signups.find((s) => s.email === email);
  if (existing) {
    return NextResponse.json(
      { ok: true, message: "You're already on the launch list — we'll email you when NahiQ goes live." },
      { status: 200 },
    );
  }

  signups.push({ email, source, createdAt: new Date().toISOString() });
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(signups, null, 2) + "\n", "utf-8");

  return NextResponse.json(
    { ok: true, message: "You're on the launch list. We'll email you when NahiQ goes live." },
    { status: 201 },
  );
}
