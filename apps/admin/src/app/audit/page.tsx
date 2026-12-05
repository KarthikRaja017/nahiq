"use client";
export const dynamic = "force-dynamic";
import { useEffect, useState } from "react";
import { authedApi, errMsg } from "@/lib/api";
import { Card, Empty, ErrorBox, Spinner, Table } from "@/components/ui";

type Log = Record<string, unknown>;
const pick = (l: Log, ...keys: string[]) => { for (const k of keys) { const v = l[k]; if (v !== undefined && v !== null) return String(v); } return "—"; };

export default function AuditPage() {
  const [logs, setLogs] = useState<Log[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  useEffect(() => { authedApi().adminAuditLogs().then(setLogs).catch(e => setError(errMsg(e))).finally(() => setLoading(false)); }, []);
  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Audit log</h1>
      {error && <ErrorBox message={error} />}
      {logs.length ? (
        <Card className="p-2"><Table head={["Actor", "Action", "Timestamp", "Details"]}>
          {logs.map((l, i) => (
            <tr key={i} className="border-b border-line align-top">
              <td className="px-3 py-2">{pick(l, "actor", "actor_email", "user_email", "user")}</td>
              <td className="px-3 py-2 font-semibold">{pick(l, "action", "event")}</td>
              <td className="px-3 py-2">{pick(l, "timestamp", "created_at", "time")}</td>
              <td className="px-3 py-2 text-xs text-muted">{pick(l, "details", "detail", "description", "metadata")}</td>
            </tr>))}
        </Table></Card>
      ) : <Empty title="No audit entries" hint="GET /admin/audit-logs returned an empty list." />}
    </div>
  );
}
