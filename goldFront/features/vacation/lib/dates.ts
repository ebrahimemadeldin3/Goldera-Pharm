/** Vacation dates are date-only (YYYY-MM-DD) and compared in Asia/Riyadh. */

const riyadhDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Riyadh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function todayRiyadhKey(now: Date = new Date()): string {
  return riyadhDay.format(now);
}

/** "2026-12-20" from an ISO timestamp or date key (date-only values sit at UTC midnight). */
export function toDateKey(value: string | null | undefined): string | null {
  if (!value) return null;
  const key = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
}

export function formatDateKey(value: string | null | undefined): string {
  const key = toDateKey(value);
  if (!key) return "—";
  return new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** True when a leave starting on `startValue` would lock the rep right now. */
export function leaveLocksImmediately(
  startValue: string | null | undefined,
  now: Date = new Date(),
): boolean {
  const key = toDateKey(startValue);
  return key !== null && key <= todayRiyadhKey(now);
}
