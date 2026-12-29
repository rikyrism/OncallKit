import { Link } from "react-router";
import { ArrowRight, Plug, UserPlus, UsersRound } from "lucide-react";
import { useCan, useMe, useMemberNames, useNotificationHealth, useOverview, useSwaps, useTeams } from "@/lib/queries";
import { cx, Empty, ErrorNote, LinkButton, MoreMenu, Page, PageHeader, Panel, RowLink, Rows, Tag } from "@/components/ui";
import { Avatar } from "@/components/person";
import { ShiftRing } from "@/components/ShiftRing";
import { formatDay, formatTime, relative, zoneLabel } from "@/lib/time";
import type { Overview } from "@/lib/types";

/** The answer people open this page for: who holds the pager, and for how much longer. */
function OnCallNow({ schedules }: { schedules: Overview["schedules"] }) {
  const name = useMemberNames();
  const live = schedules.filter((s) => s.on_call.primary);
  const idle = schedules.filter((s) => !s.on_call.primary);
  const single = live.length === 1;
  return (
    <section aria-label="On call now" className="flex flex-col gap-3">
      {live.length === 0 && <Empty title="Nobody is on call right now" />}
      {live.length > 0 && (
        <ul className={cx("grid gap-3 md:gap-4", !single && "md:grid-cols-2", live.length > 4 && "2xl:grid-cols-3")}>
          {live.map((s) => {
            const p = s.on_call.primary!;
            const sec = s.on_call.secondary;
            return (
              <li key={s.id}>
                <Link
                  to={`/schedules/${s.id}`}
                  className={cx("card press flex h-full items-center gap-5 p-5 hover:bg-surface-2/50 active:scale-[0.99]! md:p-6", single && "md:gap-8 md:p-8")}
                >
                  <ShiftRing start={p.start} end={p.end} className={single ? "size-24 md:size-32" : "size-24"} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-soft">
                      <span className="wrap-anywhere">{s.name}</span>
                      {p.source.kind === "override" && <Tag tone="accent">Override</Tag>}
                    </p>
                    <p className={cx("mt-0.5 line-clamp-2 font-semibold wrap-anywhere", single ? "text-display pb-[0.08em]" : "text-2xl leading-tight tracking-[-0.02em]")}>{name(p.user_id)}</p>
                    <p className="mt-1.5 text-sm text-ink-soft">
                      {s.on_call.next_rotation_at ? (
                        <>
                          Hands over{" "}
                          <time dateTime={s.on_call.next_rotation_at}>
                            {formatDay(s.on_call.next_rotation_at, s.timezone)}, {formatTime(s.on_call.next_rotation_at, s.timezone)} {zoneLabel(s.timezone)}
                          </time>
                        </>
                      ) : (
                        "Last shift of this schedule"
                      )}
                      {sec && <span className="block">Backup: {name(sec.user_id)}</span>}
                    </p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {idle.length > 0 && <p className="px-1 text-sm text-ink-soft">Not covering right now: {idle.map((s) => `${s.name} (${s.state.replace("_", " ")})`).join(", ")}</p>}
    </section>
  );
}

function Upcoming({ items }: { items: Overview["upcoming"] }) {
  const name = useMemberNames();
  return (
    <Panel title="Next hand-overs">
      {items.length === 0 ? (
        <p className="text-ink-soft">No hand-overs in the next 30 days.</p>
      ) : (
        <ol className="flex flex-col gap-4">
          {items.slice(0, 6).map((u) => (
            <li key={`${u.schedule_id}-${u.layer}-${u.at}`} className="flex items-start gap-3">
              <Avatar id={u.user_id} name={u.user_id ? name(u.user_id) : "–"} />
              <div className="min-w-0 flex-1">
                <p className="font-medium wrap-anywhere">{u.user_id ? name(u.user_id) : "Coverage ends"}</p>
                <p className="text-sm text-ink-soft">
                  {u.schedule_name}
                  {u.layer === "secondary" && ", backup"}
                </p>
              </div>
              <time dateTime={u.at} title={relative(u.at)} className="shrink-0 text-right">
                <span className="block">{formatDay(u.at, u.timezone)}</span>
                <span className="block text-sm text-ink-soft">
                  {formatTime(u.at, u.timezone)} {zoneLabel(u.timezone)}
                </span>
              </time>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function Health() {
  const { data } = useNotificationHealth();
  const can = useCan();
  const stats = [
    { label: "Delivered", value: data?.succeeded_24h },
    { label: "Failed", value: data?.failed_24h, bad: (data?.failed_24h ?? 0) > 0 },
    { label: "Retrying", value: data?.retrying },
  ];
  return (
    <Panel
      title="Discord, last 24 hours"
      actions={
        can("view_integrations") && (
          <Link to="/notifications" className="link inline-flex items-center gap-1 text-sm font-medium text-accent-text">
            History <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        )
      }
    >
      {data?.integrations === 0 ? (
        <p className="text-ink-soft">
          No channel is connected, so hand-overs are not announced.
          {can("manage_integrations") && (
            <>
              {" "}
              <Link to="/integrations" className="link font-medium text-accent-text">
                Connect one
              </Link>
            </>
          )}
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-4">
            {stats.map((s) => (
              <div key={s.label} className="flex flex-col-reverse">
                <dt className="text-sm text-ink-soft">{s.label}</dt>
                <dd className={cx("tabular text-3xl font-semibold tracking-[-0.03em]", s.bad && "text-danger")}>{s.value ?? "–"}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-sm text-ink-soft">
            {data ? (
              <>
                {data.integrations_enabled} of {data.integrations} channels on.
                {data.last_success_at && <> Last delivered {relative(data.last_success_at)}.</>}
              </>
            ) : (
              "\u00a0"
            )}
          </p>
        </>
      )}
    </Panel>
  );
}

function Teams() {
  const { data: teams } = useTeams();
  const { data: overview } = useOverview();
  const name = useMemberNames();
  if (!teams?.length) return null;
  return (
    <section>
      <h2 className="mb-3 px-1 text-lg font-semibold tracking-[-0.01em]">Teams</h2>
      <Rows>
        {teams.map((t) => {
          const onCall = (overview?.schedules ?? []).filter((s) => s.team_id === t.id && s.on_call.primary).map((s) => name(s.on_call.primary!.user_id));
          return (
            <li key={t.id}>
              <RowLink to={`/teams/${t.id}`} className="grid gap-x-6 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] sm:items-center">
                <span className="font-medium wrap-anywhere">{t.name}</span>
                <span className="text-sm text-ink-soft wrap-anywhere">{onCall.length ? `On call: ${Array.from(new Set(onCall)).join(", ")}` : "Nobody on call"}</span>
              </RowLink>
            </li>
          );
        })}
      </Rows>
    </section>
  );
}

/** Same shape as the page it stands in for: one card on top, two below. */
function DashboardSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-6 md:gap-8">
      <span className="sr-only">Loading…</span>
      <div className="card flex items-center gap-5 p-5 md:gap-8 md:p-8">
        <span className="skeleton size-24 rounded-full! md:size-32" />
        <span className="flex flex-1 flex-col gap-3">
          <span className="skeleton h-3 w-24" />
          <span className="skeleton h-9 w-3/5" />
          <span className="skeleton h-3 w-2/5" />
        </span>
      </div>
      <div className="grid gap-3 md:gap-4 xl:grid-cols-[1.4fr_1fr]">
        <div className="card h-80" />
        <div className="card h-48" />
      </div>
    </div>
  );
}

/** Swap requests waiting for the signed-in person's answer. */
function SwapsWaiting() {
  const { data: me } = useMe();
  const { data } = useSwaps();
  const name = useMemberNames();
  const waiting = (data ?? []).filter((s) => s.status === "pending" && s.target_user_id === me?.user.user_id);
  const first = waiting[0];
  if (!first) return null;
  return (
    <Link to="/swaps" className="press flex items-center gap-4 rounded-card bg-accent-soft px-5 py-4 active:scale-[0.99]!">
      <span className="min-w-0 flex-1">
        <strong className="font-semibold">{name(first.requester_id)}</strong> asked you to cover a shift on {first.schedule_name}
        {waiting.length > 1 && ` (and ${waiting.length - 1} more request${waiting.length > 2 ? "s" : ""})`}.
      </span>
      <span className="inline-flex shrink-0 items-center gap-1 font-medium text-accent-text">
        Answer <ArrowRight className="size-4" aria-hidden />
      </span>
    </Link>
  );
}

export function DashboardPage() {
  const { data: me } = useMe();
  const { data, isLoading, error, refetch } = useOverview();
  const can = useCan();
  const org = me?.memberships.find((m) => m.organization_id === me.active_organization_id);

  return (
    <Page>
      <PageHeader
        title={org?.name ?? "Overview"}
        actions={
          <>
            {can("manage_schedules") && (
              <LinkButton to="/schedules/new" variant="primary">
                Create schedule
              </LinkButton>
            )}
            <MoreMenu
              label="More actions"
              items={[
                can("manage_members") && { label: "Invite member", icon: <UserPlus />, to: "/users" },
                can("manage_teams") && { label: "Add team", icon: <UsersRound />, to: "/teams" },
                can("manage_integrations") && { label: "Connect Discord", icon: <Plug />, to: "/integrations" },
              ]}
            />
          </>
        }
      />
      <SwapsWaiting />
      {isLoading && <DashboardSkeleton />}
      {error && <ErrorNote error={error} retry={() => refetch()} />}
      {data && data.schedules.length === 0 && (
        <Empty
          title="No schedules yet"
          action={
            can("manage_schedules") ? (
              <LinkButton to="/schedules/new" variant="primary">
                Create the first schedule
              </LinkButton>
            ) : undefined
          }
        >
          Put people in order, choose how often the pager moves, and every shift follows. The{" "}
          <Link to="/guide" className="link font-medium text-accent-text">
            setup guide
          </Link>{" "}
          walks you from here to messages in Discord.
        </Empty>
      )}
      {data && data.schedules.length > 0 && (
        <>
          <OnCallNow schedules={data.schedules} />
          <div className="grid items-start gap-3 md:gap-4 xl:grid-cols-[1.4fr_1fr]">
            <Upcoming items={data.upcoming} />
            <Health />
          </div>
          <Teams />
        </>
      )}
    </Page>
  );
}
