import { useEffect, useRef, useState, useSyncExternalStore } from "react";

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia?.(query);
      list?.addEventListener?.("change", onChange);
      return () => list?.removeEventListener?.("change", onChange);
    },
    () => window.matchMedia?.(query).matches ?? false,
    () => false,
  );
}

export { useMediaQuery };

/** Wide layouts of the dashboard (upgrade 18 §4): tablet 768, laptop 1024, desktop 1280. */
export const MEDIA = {
  md: "(min-width: 48rem)",
  lg: "(min-width: 64rem)",
  xl: "(min-width: 80rem)",
} as const;

/** Reduced motion asked for by the system, or data saver on (set by the shell). */
export function useCalmMotion(): boolean {
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  return reduced || document.documentElement.dataset.dataSaver === "on";
}

/**
 * The first-load stagger (upgrade 18 §5): the class only when the list arrives after a loading
 * state, and only for that first arrival. Cached lists and refetches never animate.
 */
export function useStaggerOnce(ready: boolean): string {
  const [mountedLoading] = useState(() => !ready);
  const [active, setActive] = useState(false);
  const done = useRef(false);
  useEffect(() => {
    if (!mountedLoading || !ready || done.current) return;
    done.current = true;
    setActive(true);
    const id = window.setTimeout(() => setActive(false), 600);
    return () => window.clearTimeout(id);
  }, [mountedLoading, ready]);
  return active ? "dash-stagger" : "";
}

/** Name the shared element that morphs from a row into the detail header (view transitions). */
export const DATE_MORPH = "appt-date";

/** On a row click: only the clicked row's date block takes part in the morph. */
export function markDateMorph(row: HTMLElement | null): void {
  // the visible one (a hero shows a larger block on wide screens, a smaller one on phones)
  const block = Array.from(row?.querySelectorAll<HTMLElement>("[data-date-block]") ?? []).find(
    (candidate) => candidate.getClientRects().length > 0,
  );
  if (!block) return;
  document
    .querySelectorAll<HTMLElement>("[data-date-block]")
    .forEach((other) => other.style.removeProperty("view-transition-name"));
  block.style.setProperty("view-transition-name", DATE_MORPH);
}
