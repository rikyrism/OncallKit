import { cx } from "@/lib/cx";

/**
 * The mark: a rotation with one person on it. The ring is the schedule, the dot is whoever holds
 * the pager. The dashboard draws the same shape with real progress (see ShiftRing).
 */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cx("shrink-0", className)}>
      <rect width="32" height="32" rx="9" fill="#2456F5" />
      <path d="M23.94 16.97A8 8 0 1 1 15.02 8.06" fill="none" stroke="#fff" strokeWidth="3.25" strokeLinecap="round" />
      <circle cx="21.66" cy="10.34" r="3" fill="#fff" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-[-0.02em]">
      <Logo className="size-7" />
      OncallKit
    </span>
  );
}
