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
