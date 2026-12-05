import Constants from "expo-constants";
import { ApiError, createClient } from "@nahiq/api-client";
import type { ApiClient } from "@nahiq/api-client";

export { ApiError };

/** Backend base URL. Default matches the local FastAPI dev server. */
export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ??
  (Constants.expoConfig?.extra?.apiUrl as string | undefined) ??
  "http://localhost:8000";

/** Token lives here so the client never imports the auth store (no cycles). */
let authToken: string | null = null;
export function setAuthToken(token: string | null) {
  authToken = token;
}

export const api: ApiClient = createClient({
  baseUrl: API_URL,
  getToken: () => authToken,
});

/** True when the backend cannot be reached at all (network / connection refused). */
export function isNetworkError(err: unknown): boolean {
  if (err instanceof ApiError) return false;
  const msg = err instanceof Error ? err.message : String(err);
  return /network request failed|failed to fetch|ECONNREFUSED|Network Error/i.test(msg);
}

/** Printable order-invoice HTML (fetched as text, not JSON). */
export async function getOrderInvoiceHtml(orderId: string | number): Promise<string> {
  const headers: Record<string, string> = {};
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const res = await fetch(`${API_URL}/api/v1/orders/${orderId}/invoice/html`, { headers });
  if (!res.ok) throw new Error(`Invoice unavailable (${res.status})`);
  return res.text();
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const d = err.detail;
    if (typeof d === "string") return d;
    if (d && typeof d === "object") {
      const rec = d as Record<string, unknown>;
      if (typeof rec.msg === "string") return rec.msg;
      if (Array.isArray(rec.detail) && rec.detail[0]) {
        const first = rec.detail[0] as Record<string, unknown>;
        if (typeof first.msg === "string") return first.msg;
      }
    }
    return `Request failed (${err.status})`;
  }
  if (isNetworkError(err)) {
    return "Cannot reach the NahiQ server. Check that the backend is running and EXPO_PUBLIC_API_URL is correct.";
  }
  return err instanceof Error ? err.message : "Something went wrong.";
}
