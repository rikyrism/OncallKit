import { useSearchParams } from "react-router";
import { useCan, useMemberNames, useSchedules, useTeams } from "@/lib/queries";
import { Empty, ErrorNote, LinkButton, Page, PageHeader, RowLink, Rows, RowsSkeleton, Select, Tag, type Tone } from "@/components/ui";
import { Person } from "@/components/person";
import { formatDateTime, zoneLabel } from "@/lib/time";
import type { Schedule } from "@/lib/types";

export const STATE_LABEL: Record<Schedule["state"], { text: string; tone: Tone }> = {
  active: { text: "Active", tone: "ok" },
  not_started: { text: "Starts later", tone: "neutral" },
  ended: { text: "Ended", tone: "neutral" },
  paused: { text: "Notifications paused", tone: "warn" },
  archived: { text: "Archived", tone: "neutral" },
};

export function rotationText(s: { rotation: Schedule["rotation"] }): string {
  const r = s.rotation;
  if (!r) return "No rotation";
  const unit = r.interval === 1 ? r.unit.replace(/s$/, "") : r.unit;
  return r.interval === 1 ? `Every ${unit}` : `Every ${r.interval} ${unit}`;
}

export function SchedulesPage() {
  const { data, isLoading, error, refetch } = useSchedules();
  const { data: teams } = useTeams();
  const can = useCan();
  const name = useMemberNames();
  const [params, setParams] = useSearchParams();
  const team = params.get("team") ?? "";
  const list = (data ?? []).filter((s) => !team || s.team_id === team);
  const teamName = (id: string | null) => teams?.find((t) => t.id === id)?.name;

  return (
    <Page>
      <PageHeader
        title="Schedules"
        lead="Who is on call, worked out from the rotation itself."
        actions={
          can("manage_schedules") && (
            <LinkButton to="/schedules/new" variant="primary">
              Create schedule
            </LinkButton>
          )
        }
      />
      {/* Shown while teams load too, so the list below never moves when they arrive. */}
      {(!teams || teams.length > 0) && (
        <Select quiet disabled={!teams} aria-label="Team" className="sm:max-w-56" value={team} onChange={(e) => setParams(e.target.value ? { team: e.target.value } : {})}>
          <option value="">All teams</option>
          {teams?.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      )}
      {isLoading && <RowsSkeleton />}
      {error && <ErrorNote error={error} retry={() => refetch()} />}
      {data && list.length === 0 && (
        <Empty
          title={team ? "No schedules for this team" : "No schedules yet"}
          action={
            can("manage_schedules") ? (
              <LinkButton to="/schedules/new" variant="primary">
                Create schedule
              </LinkButton>
            ) : undefined
          }
        >
          {can("manage_schedules") ? "Create a schedule to start rotating on-call duty." : "Ask an administrator or scheduler to create one."}
        </Empty>
      )}
      {list.length > 0 && (
        <Rows>
          {list.map((s) => (
            <li key={s.id}>
              <RowLink to={`/schedules/${s.id}`} className="grid gap-x-6 gap-y-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.1fr)_minmax(0,1fr)] md:items-center">
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-medium wrap-anywhere">{s.name}</span>
                    {s.state !== "active" && <Tag tone={STATE_LABEL[s.state].tone}>{STATE_LABEL[s.state].text}</Tag>}
                  </span>
                  <span className="block text-sm text-ink-soft">
                    {teamName(s.team_id) ?? "No team"} · {rotationText(s)}
                  </span>
                </span>
                <Person
                  id={s.on_call.primary?.user_id}
                  name={s.on_call.primary ? name(s.on_call.primary.user_id) : "Nobody"}
                  detail={s.on_call.secondary ? `Backup: ${name(s.on_call.secondary.user_id)}` : undefined}
                />
                <span className="tabular text-sm text-ink-soft">
                  {s.on_call.next_rotation_at ? `Next rotation: ${formatDateTime(s.on_call.next_rotation_at, s.timezone)} ${zoneLabel(s.timezone, new Date(s.on_call.next_rotation_at))}` : "No further rotation"}
                </span>
              </RowLink>
            </li>
          ))}
        </Rows>
      )}
    </Page>
  );
}
