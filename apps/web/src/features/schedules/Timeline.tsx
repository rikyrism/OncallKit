import { useMemo } from "react";
import type { Layer, Shift } from "@/lib/types";
import { cx } from "@/lib/cx";
import { initials, usePersonTone } from "@/components/person";
import { formatDateTime, formatDay, formatDayShort, localDateKey } from "@/lib/time";

/** Horizontal timeline: one row per layer, each shift a block sized by its duration. */
export function Timeline({
  shifts,
  from,
  to,
  timezone,
  name,
  now,
}: {
  shifts: Shift[];
  from: Date;
  to: Date;
  timezone: string;
  name: (id: string) => string;
  now?: Date;
}) {
  const tone = usePersonTone();
  const span = to.getTime() - from.getTime();
  const pct = (t: number) => `${((Math.min(Math.max(t, from.getTime()), to.getTime()) - from.getTime()) / span) * 100}%`;

  // One mark per local day; over three weeks, one per week so labels stay readable.
  const days = useMemo(() => {
    const out: { key: string; start: number; label: string }[] = [];
    let last = "";
    for (let t = from.getTime(); t < to.getTime(); t += 3_600_000) {
      const key = localDateKey(new Date(t), timezone);
      if (key !== last) {
        out.push({ key, start: t, label: "" });
        last = key;
      }
    }
    const step = out.length > 21 ? 7 : 1;
    return out
      .filter((_, i) => i % step === 0)
      .map((d) => ({ ...d, label: (step === 1 ? formatDayShort : formatDay)(new Date(d.start).toISOString(), timezone) }));
  }, [from, to, timezone]);

  const layers: Layer[] = shifts.some((s) => s.layer === "secondary") ? ["primary", "secondary"] : ["primary"];
  const showNow = now && now > from && now < to;

  return (
    <div className="-mx-5 overflow-x-auto overscroll-x-contain px-5 pb-1 md:-mx-6 md:px-6" tabIndex={0} role="group" aria-label="Shift timeline">
      <div className="relative min-w-180">
        <div className="relative h-6 text-[0.6875rem] text-ink-soft md:text-xs">
          {days.map((d, i) => {
            const next = days[i + 1]?.start ?? to.getTime();
            // A first day cut short by the range has no room for its label.
            const narrow = (next - d.start) / span < 0.045;
            return (
              <div key={d.key} className="absolute inset-y-0 overflow-hidden whitespace-nowrap" style={{ left: pct(d.start), width: `calc(${pct(next)} - ${pct(d.start)})` }}>
                {!narrow && d.label}
              </div>
            );
          })}
        </div>
        <div className="relative flex flex-col gap-3 pt-1">
          {days.slice(1).map((d) => (
            <span key={d.key} aria-hidden className="absolute inset-y-0 w-px bg-line" style={{ left: pct(d.start) }} />
          ))}
          {layers.map((layer) => (
            <div key={layer}>
              <p className="relative mb-1 w-fit bg-surface pr-2 text-sm text-ink-soft">{layer === "primary" ? "Primary" : "Secondary"}</p>
              <div className="relative h-11">
                {shifts
                  .filter((s) => s.layer === layer)
                  .map((s) => {
                    const start = new Date(s.start).getTime();
                    const end = new Date(s.end).getTime();
                    if (end <= from.getTime() || start >= to.getTime()) return null;
                    // Twelve-hour shifts over two weeks leave room for initials, not a name.
                    const short = (Math.min(end, to.getTime()) - Math.max(start, from.getTime())) / span < 0.06;
                    return (
                      <div
                        key={`${s.start}-${s.user_id}`}
                        title={`${name(s.user_id)}: ${formatDateTime(s.start, timezone)} to ${formatDateTime(s.end, timezone)}${s.source.kind === "override" ? " (override)" : ""}`}
                        className={cx(
                          "absolute inset-y-0 flex items-center overflow-hidden rounded-lg font-medium",
                          short ? "justify-center text-[0.625rem]" : "px-2.5 text-sm",
                          tone(s.user_id),
                          s.source.kind === "override" && "outline-[1.5px] -outline-offset-2 outline-dashed outline-current",
                        )}
                        style={{ left: pct(start), width: `calc(${pct(end)} - ${pct(start)} - 2px)` }}
                      >
                        {short ? (
                          <>
                            <span aria-hidden>{initials(name(s.user_id))}</span>
                            <span className="sr-only">{name(s.user_id)}</span>
                          </>
                        ) : (
                          <span className="truncate">{name(s.user_id)}</span>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          ))}
          {showNow && (
            <div aria-hidden className="pointer-events-none absolute -top-1 bottom-0 w-0.5 rounded-full bg-accent" style={{ left: pct(now.getTime()) }}>
              <span className="absolute -left-[3px] -top-1 size-2 rounded-full bg-accent" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
