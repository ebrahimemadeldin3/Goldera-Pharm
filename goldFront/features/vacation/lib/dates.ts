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

/**
 * A return request sent before the leave end date (compared in Asia/Riyadh).
 * `submittedAt` is the request's creation timestamp.
 */
export function isEarlyReturnRequest(
  submittedAt: string | null | undefined,
  leaveEnd: string | null | undefined,
): boolean {
  const end = toDateKey(leaveEnd);
  if (!submittedAt || !end) return false;
  const sent = new Date(submittedAt);
  if (Number.isNaN(sent.getTime())) return false;
  return todayRiyadhKey(sent) < end;
}

/** True when a leave starting on `startValue` would lock the rep right now. */
export function leaveLocksImmediately(
  startValue: string | null | undefined,
  now: Date = new Date(),
): boolean {
  const key = toDateKey(startValue);
  return key !== null && key <= todayRiyadhKey(now);
}
