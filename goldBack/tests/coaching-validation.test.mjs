import assert from "node:assert/strict";
import { test } from "node:test";

import {
  COACHING_LIMITS,
  assertCoachingDateNotFuture,
  assertCoachingDoctorsUsable,
  buildCoachingKeywordWhere,
  coachingStatusWhere,
  normalizeCoachingDoctors,
  resolveCoachingDoctors,
  validateCoachingRating,
  validateCoachingReportBody,
} from "../utils/coaching-validation.js";
import { MAX_COACHING_DOCTORS } from "../config/index.js";

const throwsStatus = (fn, status, pattern) =>
  assert.throws(fn, (err) => {
    assert.equal(err.statusCode, status);
    if (pattern) assert.match(err.message, pattern);
    return true;
  });

// 2026-12-08 12:00 Riyadh
const NOW = new Date("2026-12-08T09:00:00.000Z");

const validBody = () => ({
  visitDate: "2026-12-08",
  visitDuration: "45 min",
  performanceRating: 4,
  visitPros: ["Good opening"],
  visitCons: ["Weak close"],
  recommendations: "Practice closing",
  actionItems: ["Follow up with the doctor next week"],
});

/* ------------------------------- doctors ------------------------------------ */

test("zero doctors are rejected", () => {
  for (const body of [{}, { doctors: [] }, { doctorIds: [] }, { doctorId: null }]) {
    throwsStatus(() => normalizeCoachingDoctors(body), 400, /at least one doctor/i);
  }
});

test("duplicate doctors are rejected", () => {
  throwsStatus(() => normalizeCoachingDoctors({ doctorIds: ["a", "b", "a"] }), 400, /more than once/i);
  throwsStatus(
    () => normalizeCoachingDoctors({ doctors: [{ doctorId: "a" }, { doctorId: " a " }] }),
    400,
  );
});

test("more than the maximum is rejected, exactly the maximum is accepted", () => {
  assert.equal(MAX_COACHING_DOCTORS, 10);
  const ids = Array.from({ length: MAX_COACHING_DOCTORS }, (_, i) => `d${i}`);
  assert.equal(normalizeCoachingDoctors({ doctorIds: ids }).length, MAX_COACHING_DOCTORS);
  throwsStatus(() => normalizeCoachingDoctors({ doctorIds: [...ids, "extra"] }), 400, /at most 10/);
});

test("doctor entries and notes are normalized", () => {
  const out = normalizeCoachingDoctors({
    doctors: [{ doctorId: "a", note: "  strong  " }, { doctorId: "b", note: "   " }, "c"],
  });
  assert.deepEqual(out, [
    { doctorId: "a", note: "strong" },
    { doctorId: "b", note: null },
    { doctorId: "c", note: null },
  ]);
  assert.deepEqual(
    normalizeCoachingDoctors({ doctorIds: ["a"], doctorNotes: { a: "hi" } }),
    [{ doctorId: "a", note: "hi" }],
  );
  throwsStatus(
    () =>
      normalizeCoachingDoctors({
        doctors: [{ doctorId: "a", note: "x".repeat(COACHING_LIMITS.maxDoctorNoteLength + 1) }],
      }),
    400,
  );
  throwsStatus(() => normalizeCoachingDoctors({ doctors: [{ doctorId: 5 }] }), 400);
  throwsStatus(() => normalizeCoachingDoctors({ doctors: "a" }), 400);
});

test("legacy single doctorId payload is still accepted", () => {
  assert.deepEqual(normalizeCoachingDoctors({ doctorId: "doc-1" }), [
    { doctorId: "doc-1", note: null },
  ]);
});

test("unknown or inactive doctors give a clean 400", () => {
  const requested = [{ doctorId: "a" }, { doctorId: "b" }];
  assertCoachingDoctorsUsable(requested, [
    { id: "a", isActive: true },
    { id: "b", isActive: true },
  ]);
  throwsStatus(
    () => assertCoachingDoctorsUsable(requested, [{ id: "a", isActive: true }]),
    400,
    /do not exist/i,
  );
  throwsStatus(
    () =>
      assertCoachingDoctorsUsable(requested, [
        { id: "a", isActive: true },
        { id: "b", isActive: false },
      ]),
    400,
    /inactive/i,
  );
});

/* -------------------------------- rating ------------------------------------ */

test("rating must be an integer 1..5", () => {
  for (const ok of [1, 2, 3, 4, 5, "4"]) assert.equal(validateCoachingRating(ok), Number(ok));
  for (const bad of [undefined, null, "", 0, 6, -1, 2.5, "abc", true, NaN]) {
    throwsStatus(() => validateCoachingRating(bad), 400);
  }
});

/* ------------------------------ report body --------------------------------- */

test("a valid body normalizes; location is optional", () => {
  const out = validateCoachingReportBody(validBody(), NOW);
  assert.equal(out.performanceRating, 4);
  assert.equal(out.visitLocation, null);
  assert.deepEqual(out.visitPros, ["Good opening"]);
  const withLocation = validateCoachingReportBody(
    { ...validBody(), visitLocation: "  Al Noor Hospital " },
    NOW,
  );
  assert.equal(withLocation.visitLocation, "Al Noor Hospital");
});

test("stores the validated integer, not the raw value", () => {
  const out = validateCoachingReportBody({ ...validBody(), performanceRating: "3" }, NOW);
  assert.strictEqual(out.performanceRating, 3);
});

test("arrays must be trimmed non-empty strings within limits", () => {
  for (const field of ["visitPros", "visitCons", "actionItems"]) {
    throwsStatus(() => validateCoachingReportBody({ ...validBody(), [field]: [] }, NOW), 400);
    throwsStatus(() => validateCoachingReportBody({ ...validBody(), [field]: ["ok", "  "] }, NOW), 400);
    throwsStatus(() => validateCoachingReportBody({ ...validBody(), [field]: "text" }, NOW), 400);
    throwsStatus(() => validateCoachingReportBody({ ...validBody(), [field]: [5] }, NOW), 400);
    throwsStatus(
      () =>
        validateCoachingReportBody(
          { ...validBody(), [field]: Array(COACHING_LIMITS.maxListItems + 1).fill("x") },
          NOW,
        ),
      400,
    );
    throwsStatus(
      () =>
        validateCoachingReportBody(
          { ...validBody(), [field]: ["x".repeat(COACHING_LIMITS.maxListItemLength + 1)] },
          NOW,
        ),
      400,
    );
  }
  assert.deepEqual(
    validateCoachingReportBody({ ...validBody(), visitPros: ["  a  ", "b"] }, NOW).visitPros,
    ["a", "b"],
  );
});

test("text length caps and required text", () => {
  throwsStatus(() => validateCoachingReportBody({ ...validBody(), recommendations: " " }, NOW), 400);
  throwsStatus(
    () => validateCoachingReportBody({ ...validBody(), notes: "n".repeat(COACHING_LIMITS.maxNoteLength + 1) }, NOW),
    400,
  );
  throwsStatus(() => validateCoachingReportBody({ ...validBody(), visitDuration: "" }, NOW), 400);
  throwsStatus(
    () => validateCoachingReportBody({ ...validBody(), visitLocation: "l".repeat(COACHING_LIMITS.maxLocationLength + 1) }, NOW),
    400,
  );
});

/* ------------------------------ date (Riyadh) -------------------------------- */

test("future session date is rejected, today and past accepted", () => {
  assert.equal(assertCoachingDateNotFuture("2026-12-08", NOW), "2026-12-08");
  assert.equal(assertCoachingDateNotFuture("2026-01-01", NOW), "2026-01-01");
  throwsStatus(() => assertCoachingDateNotFuture("2026-12-09", NOW), 400, /future/i);
  throwsStatus(() => assertCoachingDateNotFuture("nope", NOW), 400);
  throwsStatus(() => assertCoachingDateNotFuture(undefined, NOW), 400);
});

test("date check uses the Riyadh day, not the UTC day", () => {
  // 2026-12-07T21:30Z is already 2026-12-08 00:30 in Riyadh.
  const lateUtc = new Date("2026-12-07T21:30:00.000Z");
  assert.equal(assertCoachingDateNotFuture("2026-12-08", lateUtc), "2026-12-08");
  throwsStatus(() => assertCoachingDateNotFuture("2026-12-09", lateUtc), 400);
});

/* --------------------- legacy fallback / search / status ---------------------- */

test("reads prefer the join table and fall back to the legacy doctor", () => {
  const legacy = { id: "old", nameEN: "Old Doc" };
  assert.deepEqual(resolveCoachingDoctors({ doctor: legacy, doctors: [] }), [
    { id: "old", nameEN: "Old Doc", note: null },
  ]);
  assert.deepEqual(
    resolveCoachingDoctors({
      doctor: legacy,
      doctors: [
        { note: "n1", doctor: { id: "a" } },
        { note: null, doctor: { id: "b" } },
      ],
    }).map((d) => [d.id, d.note]),
    [["a", "n1"], ["b", null]],
  );
  assert.deepEqual(resolveCoachingDoctors({ doctor: null, doctors: [] }), []);
});

test("keyword search covers any doctor of the session", () => {
  assert.equal(buildCoachingKeywordWhere(undefined), null);
  assert.equal(buildCoachingKeywordWhere(""), null);
  const where = buildCoachingKeywordWhere(" Ahmed ");
  const text = JSON.stringify(where);
  assert.match(text, /"doctors":\{"some"/);
  assert.match(text, /nameEN/);
  assert.match(text, /nameAR/);
  assert.match(text, /"contains":"Ahmed"/);
  throwsStatus(() => buildCoachingKeywordWhere("x".repeat(201)), 400);
  throwsStatus(() => buildCoachingKeywordWhere({ a: 1 }), 400);
});

test("status filter: pending includes never-answered (null) reports", () => {
  assert.deepEqual(coachingStatusWhere("completed"), { repAccepted: true });
  assert.deepEqual(coachingStatusWhere("pending"), {
    OR: [{ repAccepted: false }, { repAccepted: null }],
  });
  assert.equal(coachingStatusWhere("all"), null);
  assert.equal(coachingStatusWhere(undefined), null);
});
