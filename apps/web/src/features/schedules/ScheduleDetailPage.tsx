import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Bell, BellOff, CalendarPlus, ChevronLeft, ChevronRight, Pencil } from "lucide-react";
import { api, errorMessage, query } from "@/lib/api";
import { keys, useCan, useMemberNames, useMembers, useTeams } from "@/lib/queries";
import type { OnCallNow, Override, ScheduleDetail, Shift, Transition } from "@/lib/types";
import { Button, ConfirmDialog, Dialog, DialogActions, ErrorNote, Field, FormError, IconButton, Input, Loading, MoreMenu, Page, PageHeader, Panel, Segmented, Select, Tag, cx, useToast } from "@/components/ui";
import { Avatar, initials, Person, usePersonTone } from "@/components/person";
import { ShiftRing } from "@/components/ShiftRing";
import { browserTimezone, formatDateTime, formatDay, formatLong, formatTime, localDateKey, toLocalInput, zoneLabel } from "@/lib/time";
import { Timeline } from "./Timeline";
import { STATE_LABEL, rotationText } from "./SchedulesPage";
import { SubscribeDialog } from "@/features/settings/CalendarFeeds";
import { RequestSwapDialog } from "@/features/swaps/SwapsPage";

type View = "timeline" | "calendar" | "list";

function OnCallField({ s, displayTz }: { s: ScheduleDetail; displayTz: string }) {
  const name = useMemberNames();
  const p = s.on_call.primary;
  const sec = s.on_call.secondary;
  return (
    <section className="card p-5 md:p-8" aria-label="On call now">
      {!p && <p className="text-xl font-semibold tracking-[-0.015em]">{s.state === "not_started" ? `Starts ${formatLong(s.start_at, displayTz)}` : "Nobody is on call now"}</p>}
      {p && (
        <div className="flex items-center gap-5 md:gap-8">
          <ShiftRing start={p.start} end={p.end} className="size-24 md:size-32" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-sm text-ink-soft">On call now {p.source.kind === "override" && <Tag tone="accent">Override</Tag>}</p>
            <p className="mt-0.5 line-clamp-2 pb-[0.08em] text-display font-semibold wrap-anywhere">{name(p.user_id)}</p>
            <p className="tabular mt-1.5 text-sm text-ink-soft">
              {formatDateTime(p.start, displayTz)} to {formatDateTime(p.end, displayTz)} {zoneLabel(displayTz)}
              {sec && <span className="block">Backup: {name(sec.user_id)}</span>}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}

/** The live tool: pick any moment and see who holds each layer then. */
function WhoIsOnCallAt({ s, displayTz }: { s: ScheduleDetail; displayTz: string }) {
  const name = useMemberNames();
  const [local, setLocal] = useState(() => toLocalInput(new Date(Date.now() + 7 * 86_400_000), s.timezone));
  const at = useMemo(() => localToUtc(local, s.timezone), [local, s.timezone]);
  const q = useQuery({
    queryKey: ["on-call-at", s.id, at],
    queryFn: () => api.get<OnCallNow>(`/schedules/${s.id}/on-call-now${query({ at })}`),
    enabled: !!at,
    placeholderData: (p) => p,
  });
  return (
    <Panel title="Who is on call at…">
      <Field label={`Moment (${s.timezone})`} htmlFor="who-at">
        <Input id="who-at" type="datetime-local" value={local} onChange={(e) => setLocal(e.target.value)} />
      </Field>
      <dl className="mt-5 grid grid-cols-2 gap-4">
        {(["primary", "secondary"] as const).map((layer) => {
          const shift = q.data?.[layer];
          return (
            <div key={layer} className="min-w-0">
              <dt className="mb-1.5 text-sm text-ink-soft">{layer === "primary" ? "Primary" : "Secondary"}</dt>
              <dd>
                <Person id={shift?.user_id} name={q.data ? (shift ? name(shift.user_id) : "Nobody") : "…"} />
              </dd>
            </div>
          );
        })}
      </dl>
      <p className="tabular mt-4 min-h-[1.45em] text-sm text-ink-soft">
        {q.data?.primary && `Shift ${formatDateTime(q.data.primary.start, displayTz)} to ${formatDateTime(q.data.primary.end, displayTz)} ${zoneLabel(displayTz)}`}
      </p>
    </Panel>
  );
}

/** Convert a wall-clock time in `tz` to a UTC ISO string (DST gaps resolve forward, like the server). */
export function localToUtc(local: string, tz: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number) as [number, number, number, number, number, number];
  let guess = Date.UTC(y, mo - 1, d, h, mi);
  for (let i = 0; i < 3; i++) {
    const shown = toLocalInput(new Date(guess), tz);
    const sm = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(shown)!.map(Number);
    const shownMs = Date.UTC(sm[1]!, sm[2]! - 1, sm[3]!, sm[4]!, sm[5]!);
    const diff = Date.UTC(y, mo - 1, d, h, mi) - shownMs;
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess).toISOString().replace(/\.\d{3}Z$/, "Z");
}

function CalendarView({ s, displayTz }: { s: ScheduleDetail; displayTz: string }) {
  const name = useMemberNames();
  const [month, setMonth] = useState(() => {
    const k = localDateKey(new Date(), displayTz);
    return k.slice(0, 7);
  });
  const [y, m] = month.split("-").map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const startOffset = (first.getUTCDay() + 6) % 7; // Monday first
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const from = new Date(Date.UTC(y, m - 1, 1) - 2 * 86_400_000).toISOString();
  const to = new Date(Date.UTC(y, m, 1) + 2 * 86_400_000).toISOString();
  const shifts = useQuery({ queryKey: ["assignments", s.id, from, to], queryFn: () => api.get<Shift[]>(`/schedules/${s.id}/assignments${query({ from, to })}`) });
  const tone = usePersonTone();
  const today = localDateKey(new Date(), displayTz);

  const byDay = useMemo(() => {
    const map = new Map<string, Shift[]>();
    for (const sh of shifts.data ?? []) {
      if (sh.layer !== "primary") continue;
      for (let t = new Date(sh.start).getTime(); t < new Date(sh.end).getTime(); t += 3_600_000) {
        const key = localDateKey(new Date(t), displayTz);
        const list = map.get(key) ?? [];
        if (!list.includes(sh)) list.push(sh);
        map.set(key, list);
      }
    }
    return map;
  }, [shifts.data, displayTz]);

  const shift = (d: number) => {
    const dt = new Date(Date.UTC(y, m - 1 + d, 1));
    setMonth(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`);
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="font-medium">{new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(first)}</h3>
        <div className="flex">
          <IconButton label="Previous month" onClick={() => shift(-1)}>
            <ChevronLeft className="size-5" />
          </IconButton>
          <IconButton label="Next month" onClick={() => shift(1)}>
            <ChevronRight className="size-5" />
          </IconButton>
        </div>
      </div>
      {/* Always six weeks tall, so changing month never moves what is below. */}
      <div className="grid grid-cols-7 grid-rows-[auto_repeat(6,minmax(3.75rem,1fr))] gap-1 text-sm md:grid-rows-[auto_repeat(6,minmax(4.75rem,1fr))]" role="group" aria-label="Primary on-call calendar">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d} className="px-1 pb-1 text-xs text-ink-soft md:px-2">
            {d}
          </div>
        ))}
        {Array.from({ length: startOffset }).map((_, i) => (
          <div key={`pad-${i}`} />
        ))}
        {Array.from({ length: daysInMonth }).map((_, i) => {
          const key = `${month}-${String(i + 1).padStart(2, "0")}`;
          const list = byDay.get(key) ?? [];
          return (
            <div key={key} className="min-w-0 rounded-lg bg-surface-2/60 p-1 md:p-1.5">
              <div className={cx("tabular mb-1 inline-flex size-5 items-center justify-center rounded-full text-xs md:size-6", key === today ? "bg-accent font-semibold text-accent-ink" : "text-ink-soft")}>{i + 1}</div>
              <div className="flex flex-col gap-0.5">
                {list.slice(0, 2).map((sh) => {
                  const startsToday = localDateKey(sh.start, displayTz) === key;
                  const who = name(sh.user_id);
                  return (
                    <span
                      key={sh.start}
                      className={cx("overflow-hidden whitespace-nowrap rounded px-1 py-0.5 text-center text-[0.6875rem] font-medium leading-tight md:text-ellipsis md:px-1.5 md:text-left", tone(sh.user_id))}
                      title={`${who} ${formatDateTime(sh.start, displayTz)} to ${formatDateTime(sh.end, displayTz)}`}
                    >
                      <span className="md:hidden" aria-hidden>
                        {initials(who)}
                      </span>
                      <span className="max-md:sr-only">
                        {startsToday ? `${formatTime(sh.start, displayTz)} ` : ""}
                        {who}
                      </span>
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function UpcomingList({ s, displayTz }: { s: ScheduleDetail; displayTz: string }) {
  const name = useMemberNames();
  const q = useQuery({ queryKey: ["upcoming", s.id], queryFn: () => api.get<Transition[]>(`/schedules/${s.id}/upcoming${query({ limit: 30 })}`) });
  if (q.isLoading) return <Loading />;
  if (!q.data?.length) return <p className="text-ink-soft">No hand-overs in the next six months.</p>;
  return (
    <ol className="divide-y divide-line">
      {q.data.map((t) => (
        <li key={`${t.layer}-${t.at}`} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
          <Avatar id={t.user_id} name={t.user_id ? name(t.user_id) : "–"} />
          <span className="min-w-0 flex-1">
            <span className="block font-medium wrap-anywhere">{t.user_id ? name(t.user_id) : "Coverage ends"}</span>
            <span className="block text-sm text-ink-soft">
              {t.layer === "primary" ? "Primary" : "Secondary"}
              {t.previous_user_id && `, after ${name(t.previous_user_id)}`}
              {t.shift?.source.kind === "override" && " (override)"}
            </span>
          </span>
          <time dateTime={t.at} className="shrink-0 text-right">
            <span className="block">{formatDay(t.at, displayTz)}</span>
            <span className="block text-sm text-ink-soft">
              {formatTime(t.at, displayTz)} {zoneLabel(displayTz, new Date(t.at))}
            </span>
          </time>
        </li>
      ))}
    </ol>
  );
}

function OverrideForm({ s, onClose }: { s: ScheduleDetail; onClose: () => void }) {
  const members = useMembers();
  const qc = useQueryClient();
  const toast = useToast();
  const now = toLocalInput(new Date(), s.timezone);
  const [form, setForm] = useState({ layer: "primary", user_id: "", start_local: now, end_local: toLocalInput(new Date(Date.now() + 86_400_000), s.timezone), reason: "" });
  const save = useMutation({
    mutationFn: () => api.post(`/schedules/${s.id}/overrides`, form),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.schedule(s.id) });
      await qc.invalidateQueries({ queryKey: keys.overview });
      toast("Override added");
      onClose();
    },
  });
  return (
    <>
      <p className="mb-5 text-ink-soft">Someone covers part of the rotation, then it resumes by itself.</p>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <Field label="Layer" htmlFor="ov-layer">
          <Select id="ov-layer" value={form.layer} onChange={(e) => setForm({ ...form, layer: e.target.value })}>
            <option value="primary">Primary</option>
            <option value="secondary">Secondary</option>
          </Select>
        </Field>
        <Field label="Who covers" htmlFor="ov-user">
          <Select id="ov-user" required value={form.user_id} onChange={(e) => setForm({ ...form, user_id: e.target.value })}>
            <option value="">Choose a person…</option>
            {(members.data ?? []).map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.display_name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={`From (${zoneLabel(s.timezone)})`} htmlFor="ov-start">
            <Input id="ov-start" type="datetime-local" required value={form.start_local} onChange={(e) => setForm({ ...form, start_local: e.target.value })} />
          </Field>
          <Field label="Until" htmlFor="ov-end">
            <Input id="ov-end" type="datetime-local" required value={form.end_local} onChange={(e) => setForm({ ...form, end_local: e.target.value })} />
          </Field>
        </div>
        <Field label="Reason" htmlFor="ov-reason" hint="Optional. Shown in Discord.">
          <Input id="ov-reason" value={form.reason} maxLength={500} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Annual leave" />
        </Field>
        {save.error && <FormError>{errorMessage(save.error)}</FormError>}
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={save.isPending || !form.user_id}>
            Add override
          </Button>
        </DialogActions>
      </form>
    </>
  );
}

function OverridesPanel({ s, displayTz }: { s: ScheduleDetail; displayTz: string }) {
  const name = useMemberNames();
  const can = useCan();
  const qc = useQueryClient();
  const toast = useToast();
  const [cancel, setCancel] = useState<Override | null>(null);
  const cancelMut = useMutation({
    mutationFn: (o: Override) => api.delete(`/schedules/${s.id}/overrides/${o.id}`),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.schedule(s.id) });
      toast("Override canceled");
      setCancel(null);
    },
    onError: (e) => toast(errorMessage(e), "danger"),
  });
  const now = Date.now();
  const current = s.overrides.filter((o) => !o.canceled_at && new Date(o.end_at).getTime() > now);
  return (
    <Panel title="Overrides">
      {current.length === 0 ? (
        <p className="text-ink-soft">No current or upcoming overrides.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {current.map((o) => (
            <li key={o.id} className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="font-medium wrap-anywhere">
                  {name(o.user_id)} covers {o.layer}
                </p>
                <p className="tabular text-sm text-ink-soft wrap-anywhere">
                  {formatDateTime(o.start_at, displayTz)} to {formatDateTime(o.end_at, displayTz)}
                  {o.reason && ` · ${o.reason}`}
                </p>
              </div>
              {can("manage_schedules") && (
                <Button size="sm" onClick={() => setCancel(o)}>
                  Cancel
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={!!cancel} title="Cancel this override?" confirmLabel="Cancel override" onClose={() => setCancel(null)} onConfirm={() => cancel && cancelMut.mutate(cancel)} busy={cancelMut.isPending}>
        The regular rotation applies again for this period, and Discord is told.
      </ConfirmDialog>
    </Panel>
  );
}

export function ScheduleDetailPage() {
  const { id = "" } = useParams();
  const can = useCan();
  const name = useMemberNames();
  const teams = useTeams();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: keys.schedule(id), queryFn: () => api.get<ScheduleDetail>(`/schedules/${id}`), refetchInterval: 60_000 });
  const [view, setView] = useState<View>("timeline");
  const [tzChoice, setTzChoice] = useState<"schedule" | "browser">("schedule");
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [subscribeOpen, setSubscribeOpen] = useState(false);
  const [swapOpen, setSwapOpen] = useState(false);

  const range = useMemo(() => {
    const from = new Date(Date.now() - 2 * 86_400_000);
    from.setMinutes(0, 0, 0);
    return { from, to: new Date(from.getTime() + 16 * 86_400_000) };
  }, []);
  const shifts = useQuery({
    queryKey: ["assignments", id, range.from.toISOString()],
    queryFn: () => api.get<Shift[]>(`/schedules/${id}/assignments${query({ from: range.from.toISOString(), to: range.to.toISOString() })}`),
    enabled: view === "timeline",
  });

  const setStatus = useMutation({
    mutationFn: (status: "active" | "paused") => api.patch(`/schedules/${id}`, { status }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.schedule(id) });
      toast("Schedule updated");
    },
  });
  const archive = useMutation({
    mutationFn: () => api.delete(`/schedules/${id}`),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.schedules });
      toast("Schedule archived");
      navigate("/schedules");
    },
  });

  if (q.isLoading) return <DetailSkeleton />;
  if (q.error || !q.data) return <ErrorNote error={q.error ?? new Error("Schedule not found")} retry={() => q.refetch()} />;
  const s = q.data;
  const displayTz = tzChoice === "schedule" ? s.timezone : browserTimezone();
  const team = teams.data?.find((t) => t.id === s.team_id);
  const editable = can("manage_schedules") && s.status !== "archived";
  const paused = s.status === "paused";
  const sameZone = browserTimezone() === s.timezone;

  return (
    <Page>
      <PageHeader
        eyebrow={
          <>
            <Link to="/schedules" className="link">
              Schedules
            </Link>
            {team && (
              <>
                {" / "}
                <Link to={`/teams/${team.id}`} className="link">
                  {team.name}
                </Link>
              </>
            )}
          </>
        }
        title={s.name}
        lead={s.description || undefined}
        actions={
          <>
            {editable && (
              <Button variant="primary" onClick={() => setOverrideOpen(true)}>
                Add override
              </Button>
            )}
            <Button onClick={() => setSwapOpen(true)}>Ask for a swap</Button>
            <MoreMenu
              label="More actions"
              items={[
                editable && { label: "Edit", icon: <Pencil />, to: `/schedules/${id}/edit` },
                { label: "Add to calendar", icon: <CalendarPlus />, onSelect: () => setSubscribeOpen(true) },
                editable && {
                  label: paused ? "Resume notifications" : "Pause notifications",
                  icon: paused ? <Bell /> : <BellOff />,
                  onSelect: () => setStatus.mutate(paused ? "active" : "paused"),
                },
                editable && { label: "Archive", icon: <Archive />, danger: true, onSelect: () => setArchiveOpen(true) },
              ]}
            />
          </>
        }
      >
        <p className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm text-ink-soft">
          <Tag tone={STATE_LABEL[s.state].tone}>{STATE_LABEL[s.state].text}</Tag>
          {rotationText(s)} · {s.timezone}
        </p>
      </PageHeader>

      <OnCallField s={s} displayTz={displayTz} />

      <Panel
        title={view === "timeline" ? "Next two weeks" : view === "calendar" ? "Calendar" : "Hand-overs"}
        actions={
          <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
            {!sameZone && (
              <Select quiet aria-label="Show times in" className="h-9! max-w-full text-sm! sm:w-52" value={tzChoice} onChange={(e) => setTzChoice(e.target.value as "schedule" | "browser")}>
                <option value="schedule">{s.timezone} (schedule)</option>
                <option value="browser">{browserTimezone()} (yours)</option>
              </Select>
            )}
            <Segmented
              label="View"
              className="max-sm:w-full"
              value={view}
              onChange={setView}
              options={[
                { value: "timeline", label: "Timeline" },
                { value: "calendar", label: "Calendar" },
                { value: "list", label: "List" },
              ]}
            />
          </div>
        }
      >
        {view === "timeline" &&
          (shifts.data ? <Timeline shifts={shifts.data} from={range.from} to={range.to} timezone={displayTz} name={name} now={new Date()} /> : <div className={s.rotation?.secondary.length ? "h-[11.4rem]" : "h-[6.35rem]"} />)}
        {view === "calendar" && <CalendarView s={s} displayTz={displayTz} />}
        {view === "list" && <UpcomingList s={s} displayTz={displayTz} />}
      </Panel>

      <div className="grid items-start gap-6 md:gap-4 md:grid-cols-2">
        <WhoIsOnCallAt s={s} displayTz={displayTz} />
        <OverridesPanel s={s} displayTz={displayTz} />
      </div>

      <Panel title="Configuration">
        <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-ink-soft">Starts</dt>
            <dd>{formatLong(s.start_at, displayTz)}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink-soft">Ends</dt>
            <dd>{s.end_at ? formatLong(s.end_at, displayTz) : "Open-ended"}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink-soft">Reminders</dt>
            <dd>
              {s.reminder_offsets_minutes.length ? s.reminder_offsets_minutes.map((m) => (m >= 1440 ? `${m / 1440} d` : m >= 60 ? `${m / 60} h` : `${m} min`)).join(", ") + " before" : "None"}
              {s.notify_on_boundary ? ", plus each hand-over" : ""}
            </dd>
          </div>
          <div className="sm:col-span-3">
            <dt className="text-sm text-ink-soft">Rotation history</dt>
            <dd>
              <ol className="mt-1 flex max-w-3xl flex-col gap-1.5">
                {[...s.versions].reverse().map((v) => (
                  <li key={v.id} className="wrap-anywhere">
                    From {formatDateTime(v.effective_from, displayTz)}: every {v.interval} {v.interval === 1 ? v.unit.replace(/s$/, "") : v.unit}; primary {v.primary.map(name).join(" → ") || "nobody"}
                    {v.secondary.length > 0 && `; secondary ${v.secondary.map(name).join(" → ")}`}
                  </li>
                ))}
              </ol>
            </dd>
          </div>
        </dl>
      </Panel>

      <SubscribeDialog open={subscribeOpen} onClose={() => setSubscribeOpen(false)} scheduleId={s.id} scheduleName={s.name} />
      <RequestSwapDialog open={swapOpen} onClose={() => setSwapOpen(false)} scheduleId={s.id} />
      <Dialog open={overrideOpen} onClose={() => setOverrideOpen(false)} title="Add an override">
        <OverrideForm s={s} onClose={() => setOverrideOpen(false)} />
      </Dialog>
      <ConfirmDialog open={archiveOpen} title={`Archive ${s.name}?`} confirmLabel="Archive schedule" onClose={() => setArchiveOpen(false)} onConfirm={() => archive.mutate()} busy={archive.isPending}>
        Nobody will be on call from this schedule and its pending notifications are withdrawn. Its history and audit trail are kept.
      </ConfirmDialog>
    </Page>
  );
}

function DetailSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-6 md:gap-8">
      <span className="sr-only">Loading…</span>
      <div className="flex h-24 flex-col gap-3">
        <span className="skeleton h-3 w-20" />
        <span className="skeleton h-8 w-56" />
        <span className="skeleton h-3 w-40" />
      </div>
      <div className="card h-34 md:h-48" />
      <div className="card h-56" />
    </div>
  );
}
