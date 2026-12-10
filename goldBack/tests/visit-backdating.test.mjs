import assert from "node:assert/strict";
import { test } from "node:test";

import {
  assertManagerRepForHistoricalVisit,
  assertPastOrCurrentSaudiDateTime,
  assertVisitReschedulable,
  assertWithinBackdateLimit,
} from "../utils/visit-validation.js";

// Asia/Riyadh is UTC+3 all year (no DST).
const at = (riyadhIso) => new Date(`${riyadhIso}+03:00`);

const throwsStatus = (fn, status, pattern) =>
  assert.throws(fn, (err) => {
    assert.equal(err.statusCode, status);
    if (pattern) assert.match(err.message, pattern);
    return true;
  });

const MANAGER_ID = "mgr-1";
const goodRep = {
  id: "rep-1",
  role: "MEDICAL_REP",
  isActive: true,
  managerId: MANAGER_ID,
};

/* ------------------------- manager -> rep selection ------------------------ */

test("manager must provide medicalRepId", () => {
  for (const missing of [undefined, null, "", "   ", 42]) {
    throwsStatus(
      () => assertManagerRepForHistoricalVisit(MANAGER_ID, missing, goodRep),
      400,
      /medical rep/i,
    );
  }
});

test("manager can log for an active rep they manage", () => {
  assert.equal(
    assertManagerRepForHistoricalVisit(MANAGER_ID, "rep-1", goodRep),
    "rep-1",
  );
  // isActive is nullable in the schema; null/undefined means not deactivated.
  assert.equal(
    assertManagerRepForHistoricalVisit(MANAGER_ID, "rep-1", {
      ...goodRep,
      isActive: null,
    }),
    "rep-1",
  );
});

test("rep outside this manager's team is rejected", () => {
  const cases = {
    "unknown rep": null,
    "other manager's rep": { ...goodRep, managerId: "mgr-2" },
    "rep without a manager": { ...goodRep, managerId: null },
    "not a medical rep": { ...goodRep, role: "SUPERVISOR" },
    "deactivated rep": { ...goodRep, isActive: false },
    "id mismatch": { ...goodRep, id: "someone-else" },
  };
  for (const [label, rep] of Object.entries(cases)) {
    assert.throws(
      () => assertManagerRepForHistoricalVisit(MANAGER_ID, "rep-1", rep),
      (err) => err.statusCode === 400 && /not under your management/i.test(err.message),
      label,
    );
  }
});

/* ------------------------ future date / time rejected ----------------------- */

test("future date and future time are rejected, past and exact-now accepted", () => {
  const now = at("2026-12-07T12:00:00");
  throwsStatus(
    () => assertPastOrCurrentSaudiDateTime("2026-12-08", "09:00", now),
    400,
    /future/i,
  );
  throwsStatus(
    () => assertPastOrCurrentSaudiDateTime("2026-12-07", "12:15", now),
    400,
    /future/i,
  );
  assert.equal(
    assertPastOrCurrentSaudiDateTime("2026-12-07", "12:00", now).dateKey,
    "2026-12-07",
  );
  assert.equal(
    assertPastOrCurrentSaudiDateTime("2026-12-06", "23:45", now).dateKey,
    "2026-12-06",
  );
});

/* ------------------------------ MAX_BACKDATE_DAYS ---------------------------- */

test("MAX_BACKDATE_DAYS: unlimited when not configured", () => {
  const now = at("2026-12-07T12:00:00");
  assertWithinBackdateLimit("2020-01-01", null, now);
  assertWithinBackdateLimit("2020-01-01", undefined, now);
  assertWithinBackdateLimit("2020-01-01", 0, now);
});

test("MAX_BACKDATE_DAYS: boundary day is allowed, one day older is rejected", () => {
  const now = at("2026-12-07T12:00:00");
  assertWithinBackdateLimit("2026-11-07", 30, now); // exactly 30 days back
  assertWithinBackdateLimit("2026-12-07", 30, now); // today
  throwsStatus(
    () => assertWithinBackdateLimit("2026-11-06", 30, now),
    400,
    /up to 30 days back/,
  );
});

test("MAX_BACKDATE_DAYS counts Riyadh days, not UTC days (00:30 Riyadh)", () => {
  // 2026-12-07T21:30Z is already 2026-12-08 00:30 in Riyadh.
  const now = new Date("2026-12-07T21:30:00.000Z");
  assertWithinBackdateLimit("2026-12-07", 1, now);
  throwsStatus(() => assertWithinBackdateLimit("2026-12-06", 1, now), 400);
});

test("MAX_BACKDATE_DAYS env parsing: unset/invalid is unlimited, positive int applies", async () => {
  const previous = process.env.MAX_BACKDATE_DAYS;
  const load = async (value, tag) => {
    if (value === undefined) delete process.env.MAX_BACKDATE_DAYS;
    else process.env.MAX_BACKDATE_DAYS = value;
    return (await import(`../config/index.js?case=${tag}`)).MAX_BACKDATE_DAYS;
  };
  try {
    assert.equal(await load(undefined, "unset"), null);
    assert.equal(await load("", "empty"), null);
    assert.equal(await load("abc", "nan"), null);
    assert.equal(await load("0", "zero"), null);
    assert.equal(await load("-5", "negative"), null);
    assert.equal(await load("90", "ninety"), 90);
  } finally {
    if (previous === undefined) delete process.env.MAX_BACKDATE_DAYS;
    else process.env.MAX_BACKDATE_DAYS = previous;
  }
});

/* ------------------------- PATCH /visits/:id reschedule ---------------------- */

// Scheduled visits are stored at 00:00 UTC of the chosen day (03:00 Riyadh).
const scheduled = (dateKey, time = "10:00", status = "SCHEDULED") => ({
  date: new Date(`${dateKey}T00:00:00.000Z`),
  time,
  status,
});

test("rep cannot move a visit into the past", () => {
  const now = at("2026-12-07T12:00:00");
  const visit = scheduled("2026-12-10");
  throwsStatus(
    () => assertVisitReschedulable(visit, { date: "2026-12-06" }, "MEDICAL_REP", now),
    400,
    /past/i,
  );
  // Earlier time today is also "past".
  throwsStatus(
    () =>
      assertVisitReschedulable(
        visit,
        { date: "2026-12-07", time: "09:00" },
        "MEDICAL_REP",
        now,
      ),
    400,
    /past/i,
  );
  // Time-only change on a visit that already sits on a past date.
  throwsStatus(
    () =>
      assertVisitReschedulable(
        scheduled("2026-12-01"),
        { time: "11:00" },
        "MEDICAL_REP",
        now,
      ),
    400,
  );
});

test("rep can move a visit to today (later time) or the future", () => {
  const now = at("2026-12-07T12:00:00");
  const visit = scheduled("2026-12-10");
  assertVisitReschedulable(visit, { date: "2026-12-07", time: "12:00" }, "MEDICAL_REP", now);
  assertVisitReschedulable(visit, { date: "2026-12-07", time: "18:30" }, "MEDICAL_REP", now);
  assertVisitReschedulable(visit, { date: "2026-12-20" }, "MEDICAL_REP", now);
  assertVisitReschedulable(visit, { time: "08:00" }, "MEDICAL_REP", now); // stays on a future day
});

test("resending the unchanged date/time never trips the rule", () => {
  const now = at("2026-12-07T12:00:00");
  const overdue = scheduled("2026-12-01", "10:00");
  assertVisitReschedulable(overdue, { date: "2026-12-01", time: "10:00" }, "MEDICAL_REP", now);
  assertVisitReschedulable(overdue, { notes: "only notes" }, "MEDICAL_REP", now);
});

test("managers and supervisors may still correct dates into the past", () => {
  const now = at("2026-12-07T12:00:00");
  const visit = scheduled("2026-12-10");
  assertVisitReschedulable(visit, { date: "2026-12-01" }, "MANAGER", now);
  assertVisitReschedulable(visit, { date: "2026-12-01" }, "SUPERVISOR", now);
});

test("nobody can change date/time of a CANCELLED visit", () => {
  const now = at("2026-12-07T12:00:00");
  const cancelled = scheduled("2026-12-10", "10:00", "CANCELLED");
  for (const role of ["MEDICAL_REP", "SUPERVISOR", "MANAGER"]) {
    throwsStatus(
      () => assertVisitReschedulable(cancelled, { date: "2026-12-12" }, role, now),
      409,
      /cancelled/i,
    );
    throwsStatus(
      () => assertVisitReschedulable(cancelled, { time: "11:00" }, role, now),
      409,
    );
  }
  // Non-schedule edits are not blocked by this guard.
  assertVisitReschedulable(cancelled, { notes: "reason" }, "MEDICAL_REP", now);
});

test("invalid date/time input is rejected with 400", () => {
  const now = at("2026-12-07T12:00:00");
  const visit = scheduled("2026-12-10");
  throwsStatus(() => assertVisitReschedulable(visit, { date: "not-a-date" }, "MANAGER", now), 400);
  throwsStatus(() => assertVisitReschedulable(visit, { time: "25:99" }, "MANAGER", now), 400);
});

/* --------------------------- Riyadh midnight boundary ------------------------ */

test("23:30 Riyadh: today still counts as today", () => {
  // 2026-12-07T20:30Z == 2026-12-07 23:30 Riyadh
  const now = new Date("2026-12-07T20:30:00.000Z");
  const visit = scheduled("2026-12-12");
  assertVisitReschedulable(visit, { date: "2026-12-07", time: "23:45" }, "MEDICAL_REP", now);
  throwsStatus(
    () =>
      assertVisitReschedulable(visit, { date: "2026-12-07", time: "23:15" }, "MEDICAL_REP", now),
    400,
  );
  // Historical entries: 23:15 already happened, 23:45 has not.
  assert.equal(assertPastOrCurrentSaudiDateTime("2026-12-07", "23:15", now).dateKey, "2026-12-07");
  throwsStatus(() => assertPastOrCurrentSaudiDateTime("2026-12-07", "23:45", now), 400, /future/i);
});

test("00:30 Riyadh: the new day has started even though UTC is still the old day", () => {
  // 2026-12-07T21:30Z == 2026-12-08 00:30 Riyadh
  const now = new Date("2026-12-07T21:30:00.000Z");
  const visit = scheduled("2026-12-12");
  // 12-07 is now yesterday for the rep...
  throwsStatus(
    () => assertVisitReschedulable(visit, { date: "2026-12-07" }, "MEDICAL_REP", now),
    400,
    /past/i,
  );
  // ...and 12-08 at 00:45 is still ahead, 00:15 is not.
  assertVisitReschedulable(visit, { date: "2026-12-08", time: "00:45" }, "MEDICAL_REP", now);
  throwsStatus(
    () => assertVisitReschedulable(visit, { date: "2026-12-08", time: "00:15" }, "MEDICAL_REP", now),
    400,
  );
  // A historical entry for 12-08 00:15 is allowed (past), 12-08 00:45 is future.
  assert.equal(assertPastOrCurrentSaudiDateTime("2026-12-08", "00:15", now).dateKey, "2026-12-08");
  throwsStatus(() => assertPastOrCurrentSaudiDateTime("2026-12-08", "00:45", now), 400, /future/i);
});

/* ---------------- rep scheduling: no past dates, routine only ---------------- */
import { assertRepCanScheduleVisit } from "../utils/visit-validation.js";

const REP_NOW = new Date("2026-12-08T09:00:00+03:00"); // Riyadh 2026-12-08 09:00
const repBad = (input, re) =>
  assert.throws(() => assertRepCanScheduleVisit(input, REP_NOW), (e) => e.statusCode === 400 && (!re || re.test(e.message)));

test("rep schedule: past date / earlier time today is 400", () => {
  repBad({ date: "2026-12-07", time: "10:00" }, /past/);
  repBad({ date: "2026-12-08", time: "08:59" }, /past/);
  repBad({ date: "2026-12-07" }, /past/);
  repBad({ date: "garbage", time: "10:00" });
});

test("rep schedule: today (later time) and future dates are accepted", () => {
  assertRepCanScheduleVisit({ date: "2026-12-08", time: "09:00" }, REP_NOW);
  assertRepCanScheduleVisit({ date: "2026-12-08", time: "17:30" }, REP_NOW);
  assertRepCanScheduleVisit({ date: "2026-12-08" }, REP_NOW);
  assertRepCanScheduleVisit({ date: "2027-01-01", time: "08:00", visitType: "ROUTINE" }, REP_NOW);
});

test("rep schedule: Riyadh midnight edge (21:30Z is already tomorrow)", () => {
  const lateUtc = new Date("2026-12-08T21:30:00Z"); // Riyadh 2026-12-09 00:30
  assert.throws(() => assertRepCanScheduleVisit({ date: "2026-12-08", time: "23:00" }, lateUtc), (e) => e.statusCode === 400);
  assertRepCanScheduleVisit({ date: "2026-12-09", time: "10:00" }, lateUtc);
});

test("rep schedule: only routine visits (CHECK/COACHING/MANAGER/unknown are 400)", () => {
  for (const visitType of ["CHECK", "COACHING", "MANAGER", "FOLLOW_UP", "BOGUS", "check"])
    repBad({ date: "2027-01-01", time: "10:00", visitType }, /routine/);
  for (const visitType of [undefined, null, "", "routine"])
    assertRepCanScheduleVisit({ date: "2027-01-01", time: "10:00", visitType }, REP_NOW);
});
