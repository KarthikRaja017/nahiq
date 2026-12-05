import React, { useEffect, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { WebView } from "react-native-webview";
import { getOrderInvoiceHtml, errorMessage } from "../../src/lib/api";
import { ErrorView, LoadingView } from "../../src/components/ui";

/** Printable GST invoice for an order, rendered from the backend's HTML
 * (no PDF dependency — the customer prints/shares from the WebView). */
export default function OrderInvoice() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (!id) return;
    setError("");
    getOrderInvoiceHtml(id)
      .then((h) => {
        if (!cancelled) setHtml(h);
      })
      .catch((e) => {
        if (!cancelled) setError(errorMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [id, attempt]);

  if (error) return <ErrorView message={error} onRetry={() => setAttempt((n) => n + 1)} />;
  if (!html) return <LoadingView />;
  return <WebView source={{ html }} style={{ flex: 1 }} />;
}
