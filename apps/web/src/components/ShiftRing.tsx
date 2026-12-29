import { cx } from "@/lib/cx";

const R = 40;
const C = 2 * Math.PI * R;

function left(ms: number): { value: string; unit: string } {
  const min = Math.max(0, Math.round(ms / 60_000));
  if (min < 60) return { value: String(min), unit: "min left" };
  if (min < 60 * 48) return { value: String(Math.round(min / 60)), unit: "h left" };
  return { value: String(Math.round(min / 1440)), unit: "days left" };
}

/** The logo's ring with real data: how far the current shift has run, and what is left of it. */
export function ShiftRing({ start, end, now = Date.now(), className }: { start: string; end: string; now?: number; className?: string }) {
  const from = Date.parse(start);
  const to = Date.parse(end);
  const p = Math.min(1, Math.max(0, (now - from) / Math.max(1, to - from)));
  const angle = p * 2 * Math.PI - Math.PI / 2;
  const l = left(to - now);
  return (
    <div role="img" aria-label={`${l.value} ${l.unit} in this shift`} className={cx("relative shrink-0", className)}>
      <svg viewBox="0 0 100 100" className="size-full" aria-hidden>
        <circle cx="50" cy="50" r={R} fill="none" stroke="var(--surface-3)" strokeWidth="7" />
        <circle cx="50" cy="50" r={R} fill="none" stroke="var(--accent)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${p * C} ${C}`} transform="rotate(-90 50 50)" />
        <circle cx={50 + R * Math.cos(angle)} cy={50 + R * Math.sin(angle)} r="7.5" fill="var(--accent)" stroke="var(--surface)" strokeWidth="3" />
      </svg>
      <span aria-hidden className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="tabular text-2xl font-semibold leading-none tracking-[-0.03em]">{l.value}</span>
        <span className="mt-1 text-[0.6875rem] leading-none text-ink-soft">{l.unit}</span>
      </span>
    </div>
  );
}
