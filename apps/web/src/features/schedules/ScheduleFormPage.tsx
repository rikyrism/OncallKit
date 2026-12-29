import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, errorMessage } from "@/lib/api";
import { keys, refreshSchedules, useCan, useMe, useMemberNames, useMembers, useTeams } from "@/lib/queries";
import type { Organization, ScheduleDetail, Shift } from "@/lib/types";
import { Button, Checkbox, ErrorNote, Field, Input, Loading, Page, PageHeader, Select, Textarea, useToast } from "@/components/ui";
import { Avatar } from "@/components/person";
import { allTimezones, browserTimezone, formatDateTime, toLocalInput, zoneLabel, durationText } from "@/lib/time";
import { ParticipantList } from "./ParticipantList";
import { Timeline } from "./Timeline";
import { REMINDER_PRESETS, scheduleSchema, toPayload, type ScheduleForm } from "./schema";

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** The form field that can show a server error, or null when it needs a message of its own. */
function shownField(err: Error): keyof ScheduleForm | null {
  if (!(err instanceof ApiError) || !err.field) return null;
  if (err.field === "rotation.interval") return "interval";
  if (err.field.startsWith("rotation.") || err.field === "participants") return "primary";
  return (["name", "start_local", "end_local"] as const).find((f) => f === err.field) ?? null;
}

/** What the preview of a saved schedule continues from. Without `apply_from`, its rotation stays as saved. */
interface PreviewEdit {
  schedule_id: string;
  apply_from?: "now" | "next_rotation";
}

/** Live preview of the rotation, computed by the same server-side engine that runs in production. */
export function RotationPreview({ values, edit }: { values: ScheduleForm; edit?: PreviewEdit }) {
  const name = useMemberNames();
  const parsed = scheduleSchema.safeParse(values);
  const payload = parsed.success ? toPayload(parsed.data) : null;
  const key = useDebounced(payload ? JSON.stringify({ ...payload, ...edit }) : null, 350);
  const preview = useQuery({
    queryKey: ["schedule-preview", key],
    queryFn: () => api.post<{ start_at: string; end_at: string | null; effective_from: string; shifts: Shift[] }>("/schedules/preview", JSON.parse(key!)),
    enabled: !!key,
    staleTime: 0, // A running schedule moves on, and other people edit it.
    placeholderData: (prev) => prev,
  });
  if (!payload) return <p className="text-ink-soft">Fill in the start, the rotation and at least one person to see who will be on call.</p>;
  if (preview.error) return <ErrorNote error={preview.error} />;
  if (!preview.data) return <Loading label="Working out the shifts" />;
  const { shifts, effective_from } = preview.data;
  if (shifts.length === 0) return <p className="text-ink-soft">{edit ? `Takes over ${formatDateTime(effective_from, values.timezone)}. No shifts to show in the next months.` : "This schedule has no shifts ahead."}</p>;
  const primary = shifts.filter((s) => s.layer === "primary").slice(0, 8);
  const first = shifts[0];
  const last = shifts[Math.min(shifts.length - 1, 13)];
  return (
    <div className="flex flex-col gap-6">
      {first && last && (
        <Timeline shifts={shifts.filter((s) => new Date(s.start) < new Date(last.end))} from={new Date(first.start)} to={new Date(last.end)} timezone={values.timezone} name={name} />
      )}
      <ol className="flex flex-col gap-3">
        {primary.map((s) => {
          const sec = shifts.find((x) => x.layer === "secondary" && x.start <= s.start && x.end > s.start);
          return (
            <li key={s.start} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3">
              <span className="row-span-2">
                <Avatar id={s.user_id} name={name(s.user_id)} />
              </span>
              <span className="font-medium wrap-anywhere">
                {name(s.user_id)}
                {sec && <span className="font-normal text-ink-soft"> with {name(sec.user_id)}</span>}
              </span>
              <span className="text-sm text-ink-soft">{durationText(s.start, s.end)}</span>
              <span className="tabular col-span-2 text-sm text-ink-soft">
                {formatDateTime(s.start, values.timezone)} to {formatDateTime(s.end, values.timezone)} {zoneLabel(values.timezone, new Date(s.start))}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function ScheduleFormPage() {
  const { id } = useParams();
  const editing = !!id;
  const can = useCan();
  const { data: me } = useMe();
  const members = useMembers();
  const teams = useTeams();
  const org = useQuery({ queryKey: ["org", me?.active_organization_id], queryFn: () => api.get<Organization>(`/organizations/${me!.active_organization_id}`), enabled: !!me?.active_organization_id });
  const existing = useQuery({ queryKey: keys.schedule(id ?? ""), queryFn: () => api.get<ScheduleDetail>(`/schedules/${id}`), enabled: editing });
  const qc = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [applyFrom, setApplyFrom] = useState<"now" | "next_rotation">("next_rotation");

  // The newest version, which may still be waiting for its hand-over: editing the one running now
  // would hide that planned change and silently undo it.
  const saved = existing.data?.versions.at(-1) ?? existing.data?.rotation;

  const defaults: ScheduleForm = useMemo(() => {
    const s = existing.data;
    if (s) {
      return {
        name: s.name,
        description: s.description,
        team_id: s.team_id ?? "",
        timezone: s.timezone,
        start_local: s.start_local,
        open_ended: !s.end_local,
        end_local: s.end_local ?? "",
        interval: saved?.interval ?? 7,
        unit: saved?.unit ?? "days",
        primary: saved?.primary ?? [],
        secondary: saved?.secondary ?? [],
        reminder_offsets_minutes: s.reminder_offsets_minutes,
        notify_on_boundary: s.notify_on_boundary,
      };
    }
    const tz = org.data?.timezone ?? browserTimezone();
    const start = new Date();
    start.setDate(start.getDate() + 1);
    return {
      name: "",
      description: "",
      team_id: "",
      timezone: tz,
      start_local: toLocalInput(start, tz).slice(0, 11) + "09:00",
      open_ended: true,
      end_local: "",
      interval: 7,
      unit: "days",
      primary: [],
      secondary: [],
      reminder_offsets_minutes: [1440, 60],
      notify_on_boundary: true,
    };
  }, [existing.data, saved, org.data]);

  const form = useForm<ScheduleForm>({ resolver: zodResolver(scheduleSchema), values: defaults, resetOptions: { keepDirtyValues: true } });
  const values = useWatch({ control: form.control }) as ScheduleForm;
  const errors = form.formState.errors;
  const started = !!existing.data && new Date(existing.data.start_at) <= new Date();
  const rotationChanged =
    !!existing.data &&
    JSON.stringify([values.interval, values.unit, values.primary, values.secondary]) !==
      JSON.stringify([saved?.interval, saved?.unit, saved?.primary, saved?.secondary]);

  const [openedAt] = useState(() => new Date().toISOString());
  const planned = started && saved && "effective_from" in saved && saved.effective_from > openedAt ? saved.effective_from : undefined;

  const save = useMutation({
    mutationFn: async (v: ScheduleForm) => {
      const payload = toPayload(v);
      if (!editing) return api.post<ScheduleDetail>("/schedules", payload);
      const { rotation, ...rest } = payload;
      const body: Record<string, unknown> = { ...rest };
      if (started) {
        delete body.timezone;
        delete body.start_local;
      }
      if (rotationChanged) {
        body.rotation = rotation;
        body.apply_from = applyFrom;
      }
      return api.patch<ScheduleDetail>(`/schedules/${id}`, body);
    },
    onSuccess: async (s) => {
      await refreshSchedules(qc);
      toast(editing ? "Schedule saved" : "Schedule created");
      navigate(`/schedules/${s.id}`);
    },
    onError: (err) => {
      const field = shownField(err);
      if (field) form.setError(field, { message: err.message }, { shouldFocus: true });
    },
  });

  if (!can("manage_schedules")) return <ErrorNote error={new Error("You need the scheduler role or higher to change schedules.")} />;
  if (editing && existing.isLoading) return <Loading />;
  if (editing && !existing.data) return <ErrorNote error={existing.error ?? new Error("Schedule not found")} retry={() => existing.refetch()} />;
  if (members.isLoading) return <Loading />;

  const memberList = members.data ?? [];

  return (
    <Page>
      <PageHeader
        title={editing ? `Edit ${existing.data?.name ?? "schedule"}` : "New schedule"}
        lead="The preview shows exactly who will be on call."
      />
      <form onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <section className="card flex flex-col gap-4 p-5 md:p-6">
            <h2 className="text-lg font-semibold tracking-[-0.01em]">Basics</h2>
            <Field label="Name" htmlFor="name" error={errors.name?.message}>
              <Input id="name" placeholder="DevOps On-call" aria-invalid={!!errors.name} {...form.register("name")} />
            </Field>
            <Field label="Description" htmlFor="description" hint="Optional. What this rotation covers.">
              <Textarea id="description" rows={2} {...form.register("description")} />
            </Field>
            <Field label="Team" htmlFor="team">
              <Select id="team" {...form.register("team_id")}>
                <option value="">No team</option>
                {(teams.data ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </Field>
          </section>

          <section className="card flex flex-col gap-4 p-5 md:p-6">
            <h2 className="text-lg font-semibold tracking-[-0.01em]">When</h2>
            {started && <p className="rounded-field bg-surface-2 px-4 py-3 text-sm text-ink-soft">This schedule has started, so its start and timezone are fixed. Past shifts never change.</p>}
            <Field label="Timezone" htmlFor="tz" hint="Hand-over times are kept in this timezone, including across daylight-saving changes.">
              <Select id="tz" disabled={started} {...form.register("timezone")}>
                {allTimezones().map((tz) => (
                  <option key={tz}>{tz}</option>
                ))}
              </Select>
            </Field>
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <Field label="Starts" htmlFor="start" error={errors.start_local?.message} hint="The first hand-over happens here.">
                <Input id="start" type="datetime-local" disabled={started} aria-invalid={!!errors.start_local} {...form.register("start_local")} />
              </Field>
              <Field label="Ends" htmlFor="end" error={errors.end_local?.message}>
                <Input id="end" type="datetime-local" disabled={values.open_ended} aria-invalid={!!errors.end_local} {...form.register("end_local")} />
              </Field>
            </div>
            <Checkbox label="Open-ended" hint="Keep rotating until you set an end." {...form.register("open_ended")} />
          </section>

          <section className="card flex flex-col gap-4 p-5 md:p-6">
            <h2 className="text-lg font-semibold tracking-[-0.01em]">Rotation</h2>
            <div className="grid grid-cols-[7rem_minmax(0,1fr)] items-start gap-3">
              <Field label="Every" htmlFor="interval" error={errors.interval?.message}>
                <Input id="interval" type="number" inputMode="numeric" min={1} aria-invalid={!!errors.interval} {...form.register("interval")} />
              </Field>
              <Field label="Unit" htmlFor="unit">
                <Select id="unit" {...form.register("unit")}>
                  <option value="hours">hours</option>
                  <option value="days">days</option>
                  <option value="weeks">weeks</option>
                </Select>
              </Field>
            </div>
            <Field label="Primary rotation" htmlFor="primary" error={errors.primary?.message} hint="People take turns in this order.">
              <Controller control={form.control} name="primary" render={({ field }) => <ParticipantList id="primary" value={field.value} onChange={field.onChange} members={memberList} invalid={!!errors.primary} />} />
            </Field>
            <Field label="Secondary rotation" htmlFor="secondary" hint="Optional backup, with its own order. Leave empty for no secondary.">
              <Controller control={form.control} name="secondary" render={({ field }) => <ParticipantList id="secondary" value={field.value} onChange={field.onChange} members={memberList} />} />
            </Field>
            {planned && !rotationChanged && (
              <p className="rounded-field bg-surface-2 px-4 py-3 text-sm text-ink-soft">
                This rotation is already planned and takes over {formatDateTime(planned, values.timezone)}. Until then the previous one applies.
              </p>
            )}
            {editing && started && rotationChanged && (
              <div className="rounded-field bg-warn-soft p-4" role="note">
                <p className="font-medium">This changes who is on call.</p>
                <p className="mt-1 text-sm">Past shifts stay as they were, and turns continue from whoever is on call. Pending Discord reminders are recalculated.</p>
                <fieldset className="mt-3 flex flex-col gap-2">
                  <legend className="sr-only">When should the new rotation take over?</legend>
                  <label className="flex items-start gap-2.5 pointer-coarse:py-1.5">
                    <input type="radio" className="mt-1 size-4 shrink-0 accent-accent" checked={applyFrom === "next_rotation"} onChange={() => setApplyFrom("next_rotation")} /> At the next hand-over (the current shift finishes as planned)
                  </label>
                  <label className="flex items-start gap-2.5 pointer-coarse:py-1.5">
                    <input type="radio" className="mt-1 size-4 shrink-0 accent-accent" checked={applyFrom === "now"} onChange={() => setApplyFrom("now")} /> Immediately (whoever is on call stays until the hand-over, unless you removed them)
                  </label>
                </fieldset>
              </div>
            )}
          </section>

          <section className="card flex flex-col gap-4 p-5 md:p-6">
            <h2 className="text-lg font-semibold tracking-[-0.01em]">Notifications</h2>
            <Checkbox label="Announce each hand-over" hint="Sent to the Discord channels subscribed to hand-overs." {...form.register("notify_on_boundary")} />
            <Controller
              control={form.control}
              name="reminder_offsets_minutes"
              render={({ field }) => (
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-1.5 font-medium">Remind the next person</legend>
                  {REMINDER_PRESETS.map((p) => (
                    <Checkbox
                      key={p.minutes}
                      label={p.label}
                      checked={field.value.includes(p.minutes)}
                      onChange={(e) => field.onChange(e.target.checked ? [...field.value, p.minutes].sort((a, b) => b - a) : field.value.filter((m) => m !== p.minutes))}
                    />
                  ))}
                </fieldset>
              )}
            />
          </section>

          {save.error && !shownField(save.error) && <ErrorNote error={new Error(errorMessage(save.error))} />}
          <div className="flex gap-2">
            <Button type="submit" variant="primary" disabled={save.isPending}>
              {editing ? "Save schedule" : "Create schedule"}
            </Button>
            <Button onClick={() => navigate(editing ? `/schedules/${id}` : "/schedules")}>Cancel</Button>
          </div>
        </div>

        <aside className="min-w-0 lg:sticky lg:top-10 lg:self-start">
          <section className="card overflow-hidden p-5 md:p-6" aria-live="polite">
            <h2 className="mb-4 text-lg font-semibold tracking-[-0.01em]">Preview</h2>
            <RotationPreview values={values} edit={id && started ? { schedule_id: id, apply_from: rotationChanged ? applyFrom : undefined } : undefined} />
            {editing && <p className="mt-5 text-sm text-ink-soft">Overrides are not shown here. They still apply on top.</p>}
          </section>
        </aside>
      </form>
    </Page>
  );
}
