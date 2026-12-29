import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, query } from "@/lib/api";
import { useCan } from "@/lib/queries";
import type { AuditEntry, Page as PageOf } from "@/lib/types";
import { Empty, ErrorNote, Page, PageHeader, Pager, Rows, RowsSkeleton, Select } from "@/components/ui";
import { browserTimezone, formatDateTime } from "@/lib/time";

const GROUPS = ["schedule", "override", "swap", "team", "member", "invitation", "integration", "organization", "delivery", "calendar_feed"];

function describe(e: AuditEntry): string {
  const words = e.action.replace(/[._]/g, " ");
  const meta = e.metadata as Record<string, string | undefined>;
  const detail = meta.name ?? meta.email ?? (meta.from && meta.to ? `${meta.from} → ${meta.to}` : undefined);
  return detail ? `${words}: ${detail}` : words;
}

export function AuditPage() {
  const can = useCan();
  const [action, setAction] = useState("");
  const [offset, setOffset] = useState(0);
  const tz = browserTimezone();
  const q = useQuery({
    queryKey: ["audit", action, offset],
    queryFn: () => api.get<PageOf<AuditEntry>>(`/audit-logs${query({ action: action ? `${action}.` : "", limit: 50, offset })}`),
    enabled: can("view_audit_logs"),
  });
  if (!can("view_audit_logs")) return <ErrorNote error={new Error("Only administrators can see the audit log.")} />;
  return (
    <Page>
      <PageHeader title="Audit logs" lead="Who changed what, and when. Entries cannot be edited." />
      <Select quiet aria-label="Kind of change" className="sm:max-w-56" value={action} onChange={(e) => (setAction(e.target.value), setOffset(0))}>
        <option value="">Every kind of change</option>
        {GROUPS.map((g) => (
          <option key={g} value={g}>
            {(g.charAt(0).toUpperCase() + g.slice(1)).replace("_", " ")}
          </option>
        ))}
      </Select>
      {q.isLoading && <RowsSkeleton rows={6} />}
      {q.error && <ErrorNote error={q.error} />}
      {q.data?.items.length === 0 && <Empty title="No entries" />}
      {q.data && q.data.items.length > 0 && (
        <Rows label="Audit log">
          {q.data.items.map((e) => (
            <li key={e.id} className="grid gap-x-6 px-5 py-3.5 md:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)_auto] md:px-6">
              <span className="font-medium wrap-anywhere first-letter:uppercase">{describe(e)}</span>
              <span className="text-sm text-ink-soft md:leading-6">{e.actor_name ?? "System"}</span>
              <time dateTime={e.created_at} className="text-sm text-ink-soft md:min-w-36 md:text-right md:leading-6">
                {formatDateTime(e.created_at, tz)}
              </time>
            </li>
          ))}
        </Rows>
      )}
      {q.data && <Pager offset={offset} hasMore={q.data.has_more} onChange={setOffset} />}
    </Page>
  );
}
