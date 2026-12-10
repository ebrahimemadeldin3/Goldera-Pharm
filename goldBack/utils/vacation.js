import { prisma } from "../config/db.js";
import { ApiError } from "./apiError.js";
import {
  addSaudiDays,
  getCurrentSaudiDateTime,
  getSaudiDateKey,
} from "./working-week.js";

/**
 * Single source of truth for the medical-rep vacation lifecycle.
 *
 * A rep is ON_VACATION iff there is an APPROVED LEAVE request whose start date
 * is today (Asia/Riyadh) or earlier AND returnedAt IS NULL. Nothing is stored
 * on the user and no job runs: when the end date passes nothing changes until
 * a return request is approved (or a manager reactivates the rep).
 *
 * Leave dates are date-only values stored at UTC midnight, so they are compared
 * as YYYY-MM-DD keys, never as timestamps.
 */

export const VACATION_STATUS = Object.freeze({
  ACTIVE: "ACTIVE",
  ON_VACATION: "ON_VACATION",
});

export const RETURN_REQUEST_TYPE = "RETURN_FROM_VACATION";

const dateOnlyKey = (value) =>
  value instanceof Date && !Number.isNaN(value.getTime())
    ? value.toISOString().slice(0, 10)
    : null;

export const todayKey = (now = new Date()) =>
  getCurrentSaudiDateTime(now).dateKey;

/** Prisma where-fragment matching a leave that currently locks a rep. */
export function activeLeaveWhere(now = new Date()) {
  const tomorrow = addSaudiDays(todayKey(now), 1);
  return {
    type: "LEAVE",
    status: "APPROVED",
    returnedAt: null,
    // start <= today  <=>  start < tomorrow 00:00Z (date-only values at UTC midnight)
    leaveStartDate: { lt: new Date(`${tomorrow}T00:00:00.000Z`) },
  };
}

const LEAVE_SELECT = {
  id: true,
  userId: true,
  leaveStartDate: true,
  leaveEndDate: true,
  leaveType: true,
};

export const ACTIVE_STATUS = Object.freeze({
  status: VACATION_STATUS.ACTIVE,
  onVacation: false,
  leaveRequestId: null,
  startDate: null,
  endDate: null,
  returnOverdue: false,
  returnRequest: null,
});

/** Pure: build the status object from a leave row (or null) and today's key. */
export function buildVacationStatus(leave, today) {
  if (!leave) return { ...ACTIVE_STATUS };
  const startDate = dateOnlyKey(leave.leaveStartDate);
  const endDate = dateOnlyKey(leave.leaveEndDate);
  return {
    status: VACATION_STATUS.ON_VACATION,
    onVacation: true,
    leaveRequestId: leave.id,
    startDate,
    endDate,
    returnOverdue: Boolean(endDate && endDate < today),
    // Latest return request for this leave ({ id, status, response }) - filled
    // by getVacationStatus. A return request may be sent at ANY time while on
    // vacation (also before endDate); only one may be pending at once.
    returnRequest: null,
  };
}

// If an account somehow has several open leaves, the latest end date wins.
const pickLeave = (leaves) =>
  leaves.reduce(
    (best, leave) =>
      !best || (leave.leaveEndDate ?? 0) > (best.leaveEndDate ?? 0)
        ? leave
        : best,
    null,
  );

export async function getVacationStatus(userId, { db = prisma, now } = {}) {
  const at = now ?? new Date();
  const leaves = await db.request.findMany({
    where: { ...activeLeaveWhere(at), userId },
    select: LEAVE_SELECT,
  });
  const status = buildVacationStatus(pickLeave(leaves), todayKey(at));
  if (status.onVacation) {
    status.returnRequest =
      (await db.request.findFirst({
        where: { leaveRequestId: status.leaveRequestId, type: RETURN_REQUEST_TYPE },
        orderBy: { createdAt: "desc" },
        select: { id: true, status: true, response: true },
      })) ?? null;
  }
  return status;
}

/** Bulk version for lists: Map<userId, status> with an entry for every id. */
export async function getVacationStatusMap(userIds, { db = prisma, now } = {}) {
  const at = now ?? new Date();
  const ids = [...new Set((userIds ?? []).filter(Boolean))];
  const today = todayKey(at);
  const byUser = new Map(ids.map((id) => [id, []]));
  if (ids.length) {
    const leaves = await db.request.findMany({
      where: { ...activeLeaveWhere(at), userId: { in: ids } },
      select: LEAVE_SELECT,
    });
    for (const leave of leaves) byUser.get(leave.userId)?.push(leave);
  }
  return new Map(
    ids.map((id) => [id, buildVacationStatus(pickLeave(byUser.get(id)), today)]),
  );
}

/* --------------------------- vacation day counts --------------------------- */

const keyDiff = (fromKey, toKey) =>
  Math.round(
    (new Date(`${toKey}T00:00:00.000Z`) - new Date(`${fromKey}T00:00:00.000Z`)) /
      86400000,
  );

/**
 * Pure: classify one APPROVED leave and count the days actually taken.
 * All comparisons use Riyadh date keys (inclusive), never raw timestamps.
 *  - legacy (returnSource NULL, returnedAt set): planned days. returnedAt is the
 *    backfill timestamp for these, so it is never used.
 *  - closed (REQUEST / MANAGER_REACTIVATE): start .. day BEFORE the return day.
 *  - open: start .. today. Future start: 0.
 */
export function describeLeave(leave, today) {
  const start = dateOnlyKey(leave.leaveStartDate);
  const end = dateOnlyKey(leave.leaveEndDate);
  const planned =
    leave.leaveDaysCount ?? (start && end ? keyDiff(start, end) + 1 : 0);
  const base = {
    id: leave.id,
    leaveType: leave.leaveType ?? null,
    startDate: start,
    endDate: end,
    plannedDays: planned,
    returnedDate: null,
  };
  if (leave.returnedAt && !leave.returnSource) {
    return { ...base, actualDays: start && start <= today ? planned : 0, state: "LEGACY" };
  }
  if (leave.returnedAt) {
    const returnKey = getSaudiDateKey(leave.returnedAt);
    return {
      ...base,
      returnedDate: returnKey,
      actualDays: start && start <= today ? Math.max(0, keyDiff(start, returnKey)) : 0,
      state: end && returnKey <= end ? "RETURNED_EARLY" : "RETURNED",
    };
  }
  if (!start || start > today) return { ...base, actualDays: 0, state: "UPCOMING" };
  return { ...base, actualDays: keyDiff(start, today) + 1, state: "ON_VACATION" };
}

/** Pure: per-rep totals from that rep's APPROVED leave rows. */
export function buildVacationStats(leaves, today, { withHistory = false } = {}) {
  const described = leaves.map((l) => describeLeave(l, today));
  const open = described.filter((l) => l.state === "ON_VACATION");
  // Same tie-break as the status helper: latest end date wins.
  const current = open.reduce(
    (best, l) => (!best || (l.endDate ?? "") > (best.endDate ?? "") ? l : best),
    null,
  );
  const stats = {
    vacationDaysTaken: described.reduce((sum, l) => sum + l.actualDays, 0),
    currentVacation: current
      ? {
          dayNumber: current.actualDays,
          plannedDays: current.plannedDays,
          overdueDays: current.endDate
            ? Math.max(0, keyDiff(current.endDate, today))
            : 0,
        }
      : null,
  };
  if (withHistory)
    stats.history = described.sort((a, b) =>
      (b.startDate ?? "").localeCompare(a.startDate ?? ""),
    );
  return stats;
}

/** Bulk: Map<userId, stats> in ONE query for all ids (no N+1). */
export async function getVacationStatsMap(
  userIds,
  { db = prisma, now, withHistory = false } = {},
) {
  const ids = [...new Set((userIds ?? []).filter(Boolean))];
  const today = todayKey(now ?? new Date());
  const byUser = new Map(ids.map((id) => [id, []]));
  if (ids.length) {
    const leaves = await db.request.findMany({
      where: { type: "LEAVE", status: "APPROVED", userId: { in: ids } },
      select: {
        id: true,
        userId: true,
        leaveType: true,
        leaveStartDate: true,
        leaveEndDate: true,
        leaveDaysCount: true,
        returnedAt: true,
        returnSource: true,
      },
    });
    for (const leave of leaves) byUser.get(leave.userId)?.push(leave);
  }
  return new Map(
    ids.map((id) => [id, buildVacationStats(byUser.get(id), today, { withHistory })]),
  );
}

/** Ids of reps (among userIds) currently on vacation. */
export async function getOnVacationIds(userIds, opts) {
  const map = await getVacationStatusMap(userIds, opts);
  return new Set([...map].filter(([, s]) => s.onVacation).map(([id]) => id));
}

/* ---------------------------- vacation lock ---------------------------- */

const stripTrailingSlash = (path) =>
  path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;

/**
 * Explicit allow-list for a rep who is ON_VACATION. Everything else is 403.
 *  - POST /api/auth/login (never behind guard, listed for completeness)
 *  - GET  /api/profiles          (dashboard layout loads the user with it)
 *  - GET  /api/reps/me
 *  - GET|PATCH /api/notifications
 *  - GET  /api/requests          (own requests)
 *  - POST /api/requests          (guard lets it through; the controller then
 *                                  accepts ONLY type RETURN_FROM_VACATION)
 * Logout is a front-end cookie delete and does not reach the API.
 */
const ALLOWED = [
  ["POST", "/api/auth/login"],
  ["GET", "/api/profiles"],
  ["GET", "/api/reps/me"],
  ["GET", "/api/notifications"],
  ["PATCH", "/api/notifications"],
  ["GET", "/api/requests"],
  ["POST", "/api/requests"],
];

export function isRouteAllowedOnVacation(method, path) {
  const m = String(method || "").toUpperCase();
  const p = stripTrailingSlash(String(path || "").split("?")[0]);
  return ALLOWED.some(([am, ap]) => am === m && ap === p);
}

export function onVacationError(status) {
  const until = status?.endDate ? ` until ${status.endDate}` : "";
  return new ApiError(
    `You are on vacation${until}. Send a return request when you are back.`,
    403,
    { code: "ON_VACATION" },
  );
}

/** A vacationing rep may create only a return request. */
export function assertVacationRequestType(status, type) {
  if (status?.onVacation && type !== RETURN_REQUEST_TYPE)
    throw onVacationError(status);
}

/* --------------------------- creation exclusions -------------------------- */

export function repOnVacationError(name) {
  return new ApiError(
    `${name ? `${name} is` : "This rep is"} currently on vacation. New visits, plans, coaching reports and forecasts cannot be created until they return.`,
    400,
    { code: "REP_ON_VACATION" },
  );
}

/**
 * Block creating new work for a rep who is on vacation.
 * `onOrAfterKey` (optional, YYYY-MM-DD): only block when the work date is on or
 * after the leave start date, so a manager can still log visits that happened
 * BEFORE the vacation began.
 */
export async function assertRepNotOnVacation(
  repId,
  { onOrAfterKey, name, db = prisma, now } = {},
) {
  const status = await getVacationStatus(repId, { db, now });
  if (!status.onVacation) return status;
  if (onOrAfterKey) {
    const workKey = getSaudiDateKey(onOrAfterKey);
    if (workKey && status.startDate && workKey < status.startDate)
      return status;
  }
  throw repOnVacationError(name);
}

/* ------------------------------ leave dates ------------------------------- */

/** Validate leave dates (date-only) and return { startKey, endKey, days }. */
export function validateLeaveDates(startValue, endValue) {
  const key = (v) => (typeof v === "string" ? v.trim().slice(0, 10) : "");
  const startKey = key(startValue);
  const endKey = key(endValue);
  const valid = (k) =>
    /^\d{4}-\d{2}-\d{2}$/.test(k) &&
    !Number.isNaN(new Date(`${k}T00:00:00.000Z`).getTime()) &&
    new Date(`${k}T00:00:00.000Z`).toISOString().slice(0, 10) === k;
  if (!valid(startKey))
    throw new ApiError("Leave start date must be a valid date", 400);
  if (!valid(endKey))
    throw new ApiError("Leave end date must be a valid date", 400);
  if (endKey < startKey)
    throw new ApiError("Leave end date cannot be before the start date", 400);
  const days =
    Math.round(
      (new Date(`${endKey}T00:00:00.000Z`) -
        new Date(`${startKey}T00:00:00.000Z`)) /
        86400000,
    ) + 1;
  return {
    startKey,
    endKey,
    start: new Date(`${startKey}T00:00:00.000Z`),
    end: new Date(`${endKey}T00:00:00.000Z`),
    days,
  };
}

/** Do two inclusive date-key ranges overlap? */
export const rangesOverlap = (aStart, aEnd, bStart, bEnd) =>
  aStart <= bEnd && bStart <= aEnd;

/**
 * Rules for creating a return request (allowed at any time while on vacation,
 * including before the leave end date). Pure, so it is unit-tested.
 * `pendingReturn` is an existing PENDING return request for the same leave.
 */
export function assertCanRequestReturn(status, pendingReturn) {
  if (!status?.onVacation)
    throw new ApiError("You are not on vacation", 400, {
      code: "NOT_ON_VACATION",
    });
  if (pendingReturn)
    throw new ApiError("You already have a pending return request", 409, {
      code: "RETURN_ALREADY_PENDING",
    });
}

/**
 * Reject a new leave whose dates overlap the user's other PENDING leave or an
 * APPROVED leave that has not been closed (returnedAt IS NULL).
 */
export async function assertNoLeaveOverlap(
  userId,
  startKey,
  endKey,
  { db = prisma } = {},
) {
  const openLeaves = await db.request.findMany({
    where: {
      userId,
      type: "LEAVE",
      OR: [{ status: "PENDING" }, { status: "APPROVED", returnedAt: null }],
    },
    select: { leaveStartDate: true, leaveEndDate: true },
  });
  const clash = openLeaves.find(
    (l) =>
      l.leaveStartDate &&
      l.leaveEndDate &&
      rangesOverlap(
        startKey,
        endKey,
        l.leaveStartDate.toISOString().slice(0, 10),
        l.leaveEndDate.toISOString().slice(0, 10),
      ),
  );
  if (clash)
    throw new ApiError(
      "These dates overlap another pending or approved leave request",
      409,
      { code: "LEAVE_OVERLAP" },
    );
}
