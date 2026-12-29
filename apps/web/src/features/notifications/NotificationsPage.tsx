import { useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage, query } from "@/lib/api";
import { useCan, useIntegrations } from "@/lib/queries";
import type { Attempt, Delivery, DeliveryStatus, Page as PageOf } from "@/lib/types";
import { Button, Empty, ErrorNote, Page, PageHeader, Pager, Rows, RowsSkeleton, Select, Tag, useToast, type Tone } from "@/components/ui";
import { browserTimezone, formatDateTime, relative } from "@/lib/time";
import { EVENT_LABELS } from "@/features/integrations/IntegrationsPage";

export const STATUS: Record<DeliveryStatus, { label: string; tone: Tone }> = {
  succeeded: { label: "Delivered", tone: "ok" },
  failed: { label: "Failed", tone: "danger" },
  pending: { label: "Waiting", tone: "warn" },
  sending: { label: "Sending", tone: "accent" },
  canceled: { label: "Canceled", tone: "neutral" },
};

export function statusText(d: Pick<Delivery, "status" | "attempts" | "next_attempt_at">): string {
  if (d.status === "pending" && d.attempts > 0) return `Retry ${relative(d.next_attempt_at)}`;
  if (d.status === "pending") return "Queued";
  return STATUS[d.status].label;
}

function Attempts({ id }: { id: string }) {
  const q = useQuery({ queryKey: ["attempts", id], queryFn: () => api.get<Attempt[]>(`/notifications/deliveries/${id}/attempts`) });
  const tz = browserTimezone();
  if (q.isLoading) return <p className="text-sm text-ink-soft">Loading…</p>;
  if (!q.data?.length) return <p className="text-ink-soft">No attempts recorded yet.</p>;
  return (
    <ol className="flex flex-col gap-1 text-sm text-ink-soft">
      {q.data.map((a) => (
        <li key={a.attempt} className="wrap-anywhere">
          Attempt {a.attempt}, {formatDateTime(a.started_at, tz)}: {a.success ? "accepted by Discord" : (a.error ?? "failed")}
          {a.status_code ? ` (HTTP ${a.status_code})` : ""}
        </li>
      ))}
    </ol>
  );
}

export function NotificationsPage() {
  const can = useCan();
  const integrations = useIntegrations(can("view_integrations"));
  const [status, setStatus] = useState("all");
  const [integration, setIntegration] = useState("");
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const tz = browserTimezone();
  const q = useQuery({
    queryKey: ["deliveries", status, integration, offset],
    queryFn: () => api.get<PageOf<Delivery>>(`/notifications/deliveries${query({ status, integration_id: integration, limit: 50, offset })}`),
    refetchInterval: 15_000,
  });
  const retry = useMutation({
    mutationFn: (id: string) => api.post(`/notifications/deliveries/${id}/retry`),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["deliveries"] });
      toast("Queued for another attempt");
    },
    onError: (e) => toast(errorMessage(e), "danger"),
  });

  return (
    <Page>
      <PageHeader title="Notification history" lead="Every message sent, and exactly what Discord answered." />
      <div className="grid max-w-lg grid-cols-2 gap-2">
        <Select quiet aria-label="Status" value={status} onChange={(e) => (setStatus(e.target.value), setOffset(0))}>
          <option value="all">Any status</option>
          <option value="succeeded">Delivered</option>
          <option value="failed">Failed</option>
          <option value="pending">Waiting or retrying</option>
        </Select>
        <Select quiet aria-label="Channel" value={integration} onChange={(e) => (setIntegration(e.target.value), setOffset(0))}>
          <option value="">All channels</option>
          {(integrations.data ?? []).map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </Select>
      </div>
      {q.isLoading && <RowsSkeleton rows={6} />}
      {q.error && <ErrorNote error={q.error} retry={() => q.refetch()} />}
      {q.data?.items.length === 0 && (status !== "all" || integration || offset > 0) && (
        <Empty title="Nothing matches">No delivery fits these filters.</Empty>
      )}
      {q.data?.items.length === 0 && status === "all" && !integration && offset === 0 && (
        <Empty title="Nothing sent yet">
          Deliveries appear here once a schedule hands over or a reminder is due. Use{" "}
          <Link to="/integrations" className="link font-medium text-accent-text">
            Send test
          </Link>{" "}
          to check a channel now.
        </Empty>
      )}
      {q.data && q.data.items.length > 0 && (
        <Rows label="Deliveries">
          {q.data.items.map((d) => (
            <li key={d.id}>
              <div className="grid gap-x-6 gap-y-2 px-5 py-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_9.5rem] md:items-center md:px-6">
                <div className="min-w-0">
                  <p className="font-medium">{EVENT_LABELS[d.event_type] ?? (d.event_type === "test" ? "Test message" : d.event_type)}</p>
                  <p className="text-sm text-ink-soft wrap-anywhere">
                    {d.schedule_name && d.schedule_id && (
                      <>
                        <Link to={`/schedules/${d.schedule_id}`} className="link">
                          {d.schedule_name}
                        </Link>
                        {" · "}
                      </>
                    )}
                    {d.integration_name} · <time dateTime={d.created_at}>{formatDateTime(d.created_at, tz)}</time>
                  </p>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                  <Tag tone={STATUS[d.status].tone}>{statusText(d)}</Tag>
                  <span className="tabular text-sm text-ink-soft">
                    {d.attempts} of {d.max_attempts} attempts
                  </span>
                  {d.last_error && d.status !== "succeeded" && <span className="w-full text-sm text-ink-soft wrap-anywhere">{d.last_error}</span>}
                </div>
                <div className="flex gap-1 max-md:-ml-3 md:-mr-3 md:justify-end">
                  {d.status === "failed" && can("manage_integrations") && (
                    <Button size="sm" className="max-md:order-last" disabled={retry.isPending} onClick={() => retry.mutate(d.id)}>
                      Retry
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" aria-expanded={open === d.id} onClick={() => setOpen(open === d.id ? null : d.id)}>
                    Details
                  </Button>
                </div>
              </div>
              {open === d.id && (
                <div className="bg-surface-2/60 px-5 py-4 md:px-6">
                  <Attempts id={d.id} />
                </div>
              )}
            </li>
          ))}
        </Rows>
      )}
      {q.data && <Pager offset={offset} hasMore={q.data.has_more} onChange={setOffset} />}
    </Page>
  );
}
