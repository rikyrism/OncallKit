import { useMemo } from "react";
import { useMembers } from "@/lib/queries";
import { cx } from "@/lib/cx";

const TONES = 8;

/** A colour per person, the same on every screen: their place in the member list decides it. */
export function usePersonTone() {
  const { data } = useMembers();
  return useMemo(() => {
    const order = new Map((data ?? []).map((m, i) => [m.user_id, i]));
    return (id: string) => `tone-${(order.get(id) ?? TONES - 1) % TONES}`;
  }, [data]);
}

const SUFFIX = /^(jr|sr|ii|iii|iv)\.?$/i;

/** First and last initial, by whole characters, so accents and emoji survive. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => w && !SUFFIX.test(w));
  const first = (w: string | undefined) => {
    if (!w) return "";
    if (typeof Intl.Segmenter === "function") {
      for (const s of new Intl.Segmenter().segment(w)) return s.segment;
    }
    return Array.from(w)[0] ?? "";
  };
  const text = first(words[0]) + (words.length > 1 ? first(words[words.length - 1]) : "");
  return text.toLocaleUpperCase() || "?";
}

export function Avatar({ id, name, size = "md" }: { id?: string | null; name: string; size?: "sm" | "md" | "lg" }) {
  const tone = usePersonTone();
  return (
    <span
      aria-hidden
      className={cx(
        "inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold leading-none",
        size === "sm" && "size-6 text-[0.625rem]",
        size === "md" && "size-9 text-xs",
        size === "lg" && "size-11 text-sm",
        id ? tone(id) : "bg-surface-2 text-ink-soft",
      )}
    >
      {initials(name)}
    </span>
  );
}

export function Person({ id, name, detail, size = "md" }: { id?: string | null; name: string; detail?: string; size?: "sm" | "md" }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Avatar id={id} name={name} size={size} />
      <span className="min-w-0">
        <span className="block font-medium wrap-anywhere">{name}</span>
        {detail && <span className="block text-sm text-ink-soft wrap-anywhere">{detail}</span>}
      </span>
    </span>
  );
}
