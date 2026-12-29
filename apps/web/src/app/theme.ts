import { useSyncExternalStore } from "react";

export type Theme = "system" | "light" | "dark";
const KEY = "oncallkit.theme";
const listeners = new Set<() => void>();

function read(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

let current: Theme = read();

/** The first application happens in public/theme.js, before anything is painted. */
export function setTheme(theme: Theme) {
  current = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Storage unavailable (private mode): the choice lasts for this page only.
  }
  (window as unknown as { applyTheme?: (t: Theme) => void }).applyTheme?.(theme);
  listeners.forEach((l) => l());
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const theme = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  return [theme, setTheme];
}
