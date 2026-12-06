// Typed client: imports the shared contract client via relative path.
// The api-client has no createRestaurant / menu-item write helpers yet, so
// this file adds a small raw-fetch wrapper (apiFetch) using the same base
// URL + Bearer token for those contract endpoints.
import { createClient, ApiError } from "../../../../packages/api-client/index";
export * from "../../../../packages/api-client/index";
export { ApiError };

export const API_URL =
  (typeof process !== "undefined" && process.env.NEXT_PUBLIC_API_URL) ||
  "http://localhost:8000";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("nahiq_token");
}
export function getStoredUser(): { id: number | string; email: string; role: string; full_name?: string | null; city_id?: number | null } | null {
  if (typeof window === "undefined") return null;
  try { return JSON.parse(localStorage.getItem("nahiq_user") || "null"); } catch { return null; }
}
export function saveAuth(token: string, user: unknown) {
  const prev = getStoredUser();
  const nextId = (user as { id?: number | string } | null)?.id;
  if (!prev || prev.id !== nextId) {
    localStorage.removeItem("nahiq_restaurant_id");
    localStorage.removeItem("nahiq_restaurant_name");
  }
  localStorage.setItem("nahiq_token", token);
  localStorage.setItem("nahiq_user", JSON.stringify(user));
}
export function clearAuth() {
  localStorage.removeItem("nahiq_token");
  localStorage.removeItem("nahiq_user");
  localStorage.removeItem("nahiq_support_view");
  localStorage.removeItem("nahiq_restaurant_id");
  localStorage.removeItem("nahiq_restaurant_name");
}

/** True when a Super Admin is inside this portal in the read-only support
 * view (set by Shell). Write paths refuse while this is set. */
export function isSupportView(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem("nahiq_support_view") === "1";
}

export const api = createClient({ baseUrl: API_URL, getToken });
export function authedApi() {
  api.setToken(getToken());
  if (!isSupportView()) return api;
  // Support view is read-only: mutating client methods refuse client-side
  // (the banner in Shell says so); reads pass through unchanged.
  return new Proxy(api, {
    get(target, prop) {
      if (prop === "updateOrderStatus" || prop === "createOrder" || prop === "verifyPickup") {
        return () => { throw new ApiError(403, "Support view is read-only — order changes are made by the shop owner."); };
      }
      const v = (target as unknown as Record<string | symbol, unknown>)[prop];
      return typeof v === "function" ? (v as (...a: never[]) => unknown).bind(target) : v;
    },
  }) as typeof api;
}

/** Raw fetch for contract endpoints missing from @nahiq/api-client. */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (isSupportView() && init.method && init.method !== "GET") {
    throw new ApiError(403, "Support view is read-only — changes are made by the shop owner.");
  }
  const headers: Record<string, string> = { "Content-Type": "application/json", ...(init.headers as Record<string, string>) };
  const t = getToken();
  if (t) headers.Authorization = `Bearer ${t}`;
  const res = await fetch(`${API_URL.replace(/\/$/, "")}/api/v1${path}`, { ...init, headers });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body?.detail ?? body ?? `Request failed (${res.status})`);
  return body as T;
}
export async function checkBackend(): Promise<boolean> {
  try {
    const r = await fetch(`${API_URL.replace(/\/$/, "")}/health`, { cache: "no-store" });
    if (r.ok) return true;
    await authedApi().health();
    return true;
  } catch { return false; }
}
export function errMsg(e: unknown): string {
  if (e instanceof ApiError) {
    const detail = typeof e.detail === "string" ? e.detail : e.message;
    // Backend 403s are scope denials: say so plainly instead of surfacing a raw error.
    if (e.status === 403) return `Outside your scope — ${detail}`;
    return detail;
  }
  return e instanceof Error ? e.message : "Something went wrong";
}
