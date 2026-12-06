import Constants from "expo-constants";
import { Platform } from "react-native";
import { ApiError, createClient } from "@nahiq/api-client";
import type { ApiClient } from "@nahiq/api-client";

export { ApiError };

function resolveApiUrl(): string {
  const configured =
    process.env.EXPO_PUBLIC_API_URL ??
    (Constants.expoConfig?.extra?.apiUrl as string | undefined);
  const isLocalhost = !configured || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(configured);

  if (isLocalhost && Platform.OS !== "web") {
    // On a device or emulator, localhost refers to the phone itself.
    // Derive the dev machine's LAN IP from Expo's bundler host when available.
    const hostUri = Constants.expoConfig?.hostUri ?? Constants.expoGoConfig?.debuggerHost;
    const host = hostUri?.split(":")[0];
    if (host && /^\d{1,3}(\.\d{1,3}){3}$/.test(host) && host !== "127.0.0.1") {
      return `http://${host}:8000`;
    }
  }
  return configured ?? "http://localhost:8000";
}

/** Backend base URL. Uses EXPO_PUBLIC_API_URL or derives the dev machine LAN IP in Expo Go. */
export const API_URL = resolveApiUrl();

/** Token lives here so the client never imports the auth store (no cycles). */
let authToken: string | null = null;
export function setAuthToken(token: string | null) {
  authToken = token;
}

export const api: ApiClient = createClient({
  baseUrl: API_URL,
  getToken: () => authToken,
  timeoutMs: 8000,
});

/** True when the backend cannot be reached at all (network / connection refused). */
export function isNetworkError(err: unknown): boolean {
  if (err instanceof ApiError) return false;
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  return /network request failed|failed to fetch|fetch failed|failed to connect|ConnectException|ECONNREFUSED|Network Error|AbortError|aborted|timeout|timed out/i.test(msg);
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
    return `Cannot reach the NahiQ server at ${API_URL}. Make sure uvicorn is running with --host 0.0.0.0 --port 8000 on the same network.`;
  }
  return err instanceof Error ? err.message : "Something went wrong.";
}
