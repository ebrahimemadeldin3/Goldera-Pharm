import { ApiError } from "./apiError.js";
import {
  addSaudiDays,
  getCurrentSaudiDateTime,
  getSaudiDateKey,
  getSaudiDayBounds,
  toSaudiDateTime,
} from "./working-week.js";

export const VISIT_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
export const MIN_VISIT_DURATION_MINUTES = 15;
export const MAX_VISIT_DURATION_MINUTES = 480;
export const VISIT_DURATION_STEP_MINUTES = 15;

export function validateVisitTime(time, { required = false } = {}) {
  if (time === undefined || time === null || time === "") {
    if (required) throw new ApiError("Visit time is required", 400);
    return null;
  }
  const normalized = String(time).trim();
  if (!VISIT_TIME_REGEX.test(normalized)) {
    throw new ApiError("Time must use HH:mm between 00:00 and 23:59", 400);
  }
  return normalized;
}

export function validateVisitDuration(duration, { required = false } = {}) {
  if (duration === undefined || duration === null || duration === "") {
    if (required) throw new ApiError("Visit duration is required", 400);
    return null;
  }

  let minutes;
  if (typeof duration === "number") {
    minutes = duration;
  } else {
    const raw = String(duration).trim();
    const match = /^(\d+)(?:\s*(?:min|mins|minute|minutes|m))?$/i.exec(raw);
    if (!match) {
      throw new ApiError(
        "Duration must be in 15-minute increments (e.g. 15 min, 30 min, 45 min)",
        400,
      );
    }
    minutes = Number(match[1]);
  }

  if (
    !Number.isInteger(minutes) ||
    minutes < MIN_VISIT_DURATION_MINUTES ||
    minutes > MAX_VISIT_DURATION_MINUTES ||
    minutes % VISIT_DURATION_STEP_MINUTES !== 0
  ) {
    throw new ApiError(
      `Duration must be a multiple of ${VISIT_DURATION_STEP_MINUTES} minutes between ${MIN_VISIT_DURATION_MINUTES} and ${MAX_VISIT_DURATION_MINUTES}`,
      400,
    );
  }

  return `${minutes} min`;
}

export function validateCompanionSelection(companionType, accompanyingManagerId) {
  const normalizedType = companionType
    ? String(companionType).trim().toUpperCase()
    : "SINGLE";

  if (!["SINGLE", "WITH_MANAGER"].includes(normalizedType)) {
    throw new ApiError("Invalid visit companion type", 400);
  }

  if (normalizedType === "WITH_MANAGER") {
    if (
      typeof accompanyingManagerId !== "string" ||
      !accompanyingManagerId.trim()
    ) {
      throw new ApiError(
        "Accompanying manager is required for a Joint Visit",
        400,
      );
    }
    return {
      companionType: "WITH_MANAGER",
      accompanyingManagerId: accompanyingManagerId.trim(),
    };
  }

  return {
    companionType: "SINGLE",
    accompanyingManagerId: null,
  };
}

export function assertPastOrCurrentSaudiDateTime(
  dateInput,
  timeStr,
  now = new Date(),
) {
  const dateKey = getSaudiDateKey(dateInput);
  if (!dateKey) {
    throw new ApiError("Visit date must be a valid date", 400);
  }

  const normalizedTime = validateVisitTime(timeStr, { required: true });
  const visitDateTime = toSaudiDateTime(dateKey, normalizedTime);
  if (!visitDateTime) {
    throw new ApiError("Visit date and time are invalid", 400);
  }

  const currentSaudi = getCurrentSaudiDateTime(now);
  const currentSaudiDt = toSaudiDateTime(
    currentSaudi.dateKey,
    currentSaudi.time,
  );

  if (visitDateTime.getTime() > currentSaudiDt.getTime()) {
    throw new ApiError(
      "Historical visits cannot be recorded for a future date or time",
      400,
    );
  }

  return {
    dateKey,
    time: normalizedTime,
    visitDateTime,
  };
}

export function buildVisitReportDateFilter(query = {}) {
  const { fromDate, toDate, date } = query;

  if (date && !fromDate && !toDate) {
    const bounds = getSaudiDayBounds(date);
    if (!bounds) throw new ApiError("Invalid date filter", 400);
    return { gte: bounds.start, lte: bounds.end };
  }

  if (!fromDate && !toDate) return undefined;

  const fromBounds = fromDate ? getSaudiDayBounds(fromDate) : null;
  const toBounds = toDate ? getSaudiDayBounds(toDate) : null;

  if (fromDate && !fromBounds) {
    throw new ApiError("Invalid fromDate filter", 400);
  }
  if (toDate && !toBounds) {
    throw new ApiError("Invalid toDate filter", 400);
  }
  if (fromBounds && toBounds && fromBounds.key > toBounds.key) {
    throw new ApiError("fromDate cannot be after toDate", 400);
  }

  return {
    ...(fromBounds ? { gte: fromBounds.start } : {}),
    ...(toBounds ? { lte: toBounds.end } : {}),
  };
}

/**
 * A manager logging a past visit must name the rep it belongs to, and that rep
 * must be an active MEDICAL_REP managed by this manager.
 * `rep` is the user row looked up by `medicalRepId` (or null/undefined).
 */
export function assertManagerRepForHistoricalVisit(
  managerId,
  medicalRepId,
  rep,
) {
  if (typeof medicalRepId !== "string" || !medicalRepId.trim()) {
    throw new ApiError("Select the medical rep this visit belongs to", 400);
  }
  if (
    !rep ||
    rep.id !== medicalRepId ||
    rep.role !== "MEDICAL_REP" ||
    rep.isActive === false ||
    rep.managerId !== managerId
  ) {
    throw new ApiError("Selected rep is not under your management", 400);
  }
  return rep.id;
}

/**
 * Optional limit on how far back a manager may log a visit.
 * `maxDays` null/undefined/0 means unlimited. Days are Asia/Riyadh calendar days.
 */
export function assertWithinBackdateLimit(
  dateInput,
  maxDays,
  now = new Date(),
) {
  if (!maxDays) return;
  const dateKey = getSaudiDateKey(dateInput);
  if (!dateKey) throw new ApiError("Visit date must be a valid date", 400);
  const earliestKey = addSaudiDays(getCurrentSaudiDateTime(now).dateKey, -maxDays);
  if (dateKey < earliestKey) {
    throw new ApiError(
      `Visits can only be logged up to ${maxDays} days back`,
      400,
    );
  }
}

/**
 * Guards PATCH /visits/:id when date/time are being changed:
 *  - nobody may change the schedule of a CANCELLED visit;
 *  - a MEDICAL_REP may not move a visit to a past Riyadh date/time.
 * Changes that leave the stored date and time as they are are ignored, so
 * clients may resend unchanged values safely.
 */
export function assertVisitReschedulable(
  visit,
  body = {},
  actorRole,
  now = new Date(),
) {
  const touchesSchedule = body.date !== undefined || body.time !== undefined;
  if (!touchesSchedule) return;

  const currentKey = getSaudiDateKey(visit.date);
  const currentTime = visit.time || null;
  const nextKey =
    body.date !== undefined ? getSaudiDateKey(body.date) : currentKey;
  if (!nextKey) throw new ApiError("Visit date must be a valid date", 400);
  const nextTime =
    body.time !== undefined
      ? validateVisitTime(body.time, { required: false })
      : currentTime;

  if (nextKey === currentKey && nextTime === currentTime) return;

  if (visit.status === "CANCELLED") {
    throw new ApiError("Cancelled visits cannot be rescheduled", 409);
  }

  if (actorRole !== "MEDICAL_REP") return;

  const nowSaudi = getCurrentSaudiDateTime(now);
  if (
    nextKey < nowSaudi.dateKey ||
    (nextKey === nowSaudi.dateKey && nextTime && nextTime < nowSaudi.time)
  ) {
    throw new ApiError(
      "Visits cannot be moved to a past date or time",
      400,
    );
  }
}

// The rep UI never sends a visit type (the backend default is ROUTINE).
export const REP_VISIT_TYPES = Object.freeze(["ROUTINE"]);

/**
 * Rules for a medical rep scheduling a visit (same past rule as rescheduling):
 * no past date/time, and only the visit types the rep UI sends.
 */
export function assertRepCanScheduleVisit(
  { date, time, visitType } = {},
  now = new Date(),
) {
  if (
    visitType !== undefined &&
    visitType !== null &&
    visitType !== "" &&
    !REP_VISIT_TYPES.includes(String(visitType).toUpperCase())
  )
    throw new ApiError("Medical reps can only schedule routine visits", 400);

  const dateKey = getSaudiDateKey(date);
  if (!dateKey) throw new ApiError("Visit date must be a valid date", 400);
  const nowSaudi = getCurrentSaudiDateTime(now);
  const normalizedTime = validateVisitTime(time, { required: false });
  if (
    dateKey < nowSaudi.dateKey ||
    (dateKey === nowSaudi.dateKey &&
      normalizedTime &&
      normalizedTime < nowSaudi.time)
  )
    throw new ApiError("Visits cannot be scheduled in the past", 400);
}
