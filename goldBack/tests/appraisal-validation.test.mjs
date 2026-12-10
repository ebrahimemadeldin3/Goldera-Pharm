import assert from "node:assert/strict";
import { test } from "node:test";

import {
  APPRAISAL_CATEGORIES,
  APPRAISAL_CRITERIA_KEYS,
  PROPOSED_GRADES,
} from "../config/appraisal-catalog.js";
import {
  assertCanAcknowledge,
  assertCanApprove,
  bandForScore,
  computeOverall,
  normalizeAppraisalPeriod,
  quarterPeriodFilter,
  validateAppraisalDetails,
  validateCriteriaScores,
  validateCriterionComments,
} from "../utils/appraisal-validation.js";

const throwsStatus = (fn, status, pattern) =>
  assert.throws(fn, (err) => {
    assert.equal(err.statusCode, status);
    if (pattern) assert.match(err.message, pattern);
    return true;
  });

const allScores = (value = 75) =>
  Object.fromEntries(APPRAISAL_CRITERIA_KEYS.map((key) => [key, value]));

/* -------------------------------- catalog ----------------------------------- */

test("catalog has 5 categories and 18 unique criteria", () => {
  assert.equal(APPRAISAL_CATEGORIES.length, 5);
  assert.equal(APPRAISAL_CRITERIA_KEYS.length, 18);
  assert.equal(new Set(APPRAISAL_CRITERIA_KEYS).size, 18);
  // Internal key is stable, only the label is corrected.
  const broad = APPRAISAL_CATEGORIES.flatMap((c) => c.criteria).find((c) => c.key === "broadProspective");
  assert.equal(broad.label, "Broad Perspective");
});

/* --------------------------------- bands ------------------------------------ */

test("band boundaries: 59/60/69/70/79/80/89/90/100", () => {
  const code = (s) => bandForScore(s).code;
  assert.equal(code(0), "U");
  assert.equal(code(59), "U");
  assert.equal(code(59.9), "U");
  assert.equal(code(60), "I");
  assert.equal(code(69), "I");
  assert.equal(code(69.9), "I");
  assert.equal(code(70), "G");
  assert.equal(code(79), "G");
  assert.equal(code(79.9), "G");
  assert.equal(code(80), "V");
  assert.equal(code(89), "V");
  assert.equal(code(89.6), "V"); // exact average, not rounded up to 90
  assert.equal(code(90), "O");
  assert.equal(code(100), "O");
  assert.equal(bandForScore(NaN), null);
  assert.equal(bandForScore(undefined), null);
});

test("overall score is the server-computed exact average", () => {
  const scores = allScores(80);
  scores.timing = 98; // total = 17*80 + 98 = 1458 -> 81
  const out = computeOverall(scores);
  assert.equal(out.totalPoints, 1458);
  assert.equal(out.criteriaCount, 18);
  assert.equal(out.overallScore, 81);
  assert.equal(out.overallBand, "V");

  // 89.6 average: 1613/18 = 89.61 -> Very Good although it rounds to 90
  const near = allScores(90);
  near.timing = 90 - 7; // 17*90 + 83 = 1613
  const o2 = computeOverall(near);
  assert.equal(o2.totalPoints, 1613);
  assert.ok(o2.overallScore > 89 && o2.overallScore < 90);
  assert.equal(o2.overallBand, "V");

  assert.equal(computeOverall(allScores(100)).overallBand, "O");
  assert.equal(computeOverall(allScores(0)).overallBand, "U");
});

/* ---------------------------- criteria validation --------------------------- */

test("exactly the 18 catalog keys are required", () => {
  assert.deepEqual(validateCriteriaScores({ scores: allScores() }), allScores());
  const missing = allScores();
  delete missing.timing;
  throwsStatus(() => validateCriteriaScores({ scores: missing }), 400, /17\/18 rated.*timing/);
  throwsStatus(() => validateCriteriaScores({ scores: {} }), 400, /0\/18/);
  throwsStatus(() => validateCriteriaScores({ scores: { ...allScores(), bogus: 50 } }), 400, /Unknown criteria: bogus/);
  throwsStatus(() => validateCriteriaScores({}), 400);
});

test("scores must be integers 0..100", () => {
  for (const bad of [-1, 101, 75.5, "abc", NaN, null, true]) {
    throwsStatus(
      () => validateCriteriaScores({ scores: { ...allScores(), teamSpirit: bad } }),
      400,
    );
  }
  assert.equal(validateCriteriaScores({ scores: { ...allScores(), teamSpirit: 0 } }).teamSpirit, 0);
  assert.equal(validateCriteriaScores({ scores: { ...allScores(), teamSpirit: 100 } }).teamSpirit, 100);
  assert.equal(validateCriteriaScores({ scores: { ...allScores(), teamSpirit: "88" } }).teamSpirit, 88);
});

test("legacy flat payload (keys at the top level) is still accepted", () => {
  const out = validateCriteriaScores({ repId: "x", period: "2026-12-31", ...allScores(70), feedbackComments: "hi" });
  assert.deepEqual(out, allScores(70));
});

test("criterion comments: known keys only, trimmed, capped", () => {
  assert.equal(validateCriterionComments(undefined), null);
  assert.equal(validateCriterionComments({ teamSpirit: "   " }), null);
  assert.deepEqual(validateCriterionComments({ teamSpirit: "  great  ", timing: "" }), { teamSpirit: "great" });
  throwsStatus(() => validateCriterionComments({ nope: "x" }), 400);
  throwsStatus(() => validateCriterionComments({ teamSpirit: 5 }), 400);
  throwsStatus(() => validateCriterionComments({ teamSpirit: "x".repeat(1001) }), 400);
  throwsStatus(() => validateCriterionComments("text"), 400);
});

/* --------------------------------- period ----------------------------------- */

test("period: current and past quarters only, back to the previous year", () => {
  const now = new Date("2026-12-08T09:00:00.000Z"); // Q4 2026 (Riyadh)
  const q4 = normalizeAppraisalPeriod("2026-Q4", now);
  assert.equal(q4.label, "Q4 2026");
  assert.equal(q4.endKey, "2026-12-31");
  assert.equal(q4.period.toISOString(), "2026-12-31T00:00:00.000Z");
  assert.equal(normalizeAppraisalPeriod("2025-Q1", now).label, "Q1 2025");
  throwsStatus(() => normalizeAppraisalPeriod("2024-Q4", now), 400, /too far/);
  throwsStatus(() => normalizeAppraisalPeriod("2027-Q1", now), 400, /future/);
  throwsStatus(() => normalizeAppraisalPeriod("nope", now), 400);
  throwsStatus(() => normalizeAppraisalPeriod(undefined, now), 400);
  // A date inside the quarter maps to that quarter (old client format).
  assert.equal(normalizeAppraisalPeriod("2026-10-31", now).label, "Q4 2026");
  assert.equal(normalizeAppraisalPeriod("2026-09-30", now).label, "Q3 2026");
});

test("period uses the Riyadh clock at quarter boundaries", () => {
  // 2026-12-31T21:30Z is already 2027-01-01 00:30 in Riyadh -> Q1 2027 is current.
  const newYearRiyadh = new Date("2026-12-31T21:30:00.000Z");
  assert.equal(normalizeAppraisalPeriod("2027-Q1", newYearRiyadh).label, "Q1 2027");
  // 2026-09-30T21:30Z is 2026-10-01 00:30 Riyadh -> Q4 started.
  const q4Riyadh = new Date("2026-09-30T21:30:00.000Z");
  assert.equal(normalizeAppraisalPeriod("2026-Q4", q4Riyadh).label, "Q4 2026");
  throwsStatus(() => normalizeAppraisalPeriod("2026-Q4", new Date("2026-09-30T20:30:00.000Z")), 400, /future/);
});

/* ------------------------------ details/potential --------------------------- */

test("potentiality, header and goals validation", () => {
  const ok = validateAppraisalDetails({
    employeeGrade: " 5 ",
    employmentDate: "2020-01-15",
    potentialForOtherPositions: "HIGHER",
    potentialPeriod: "ONE_TO_TWO_YEARS",
    careerDevelopment: ["MEDICAL", "OTHERS", "MEDICAL"],
    careerDevelopmentOther: "Training",
    proposedGrade: PROPOSED_GRADES[0],
    futureGoals: "هدف",
  });
  assert.equal(ok.employeeGrade, "5");
  assert.deepEqual(ok.careerDevelopment, ["MEDICAL", "OTHERS"]);
  assert.equal(ok.employmentDate.toISOString(), "2020-01-15T00:00:00.000Z");
  assert.equal(ok.futureGoals, "هدف");

  const empty = validateAppraisalDetails({});
  assert.deepEqual(empty.careerDevelopment, []);
  assert.equal(empty.proposedGrade, null);

  throwsStatus(() => validateAppraisalDetails({ potentialForOtherPositions: "SIDEWAYS" }), 400);
  throwsStatus(() => validateAppraisalDetails({ potentialPeriod: "SOON" }), 400);
  throwsStatus(() => validateAppraisalDetails({ careerDevelopment: ["HR"] }), 400);
  throwsStatus(() => validateAppraisalDetails({ careerDevelopment: "MEDICAL" }), 400);
  throwsStatus(() => validateAppraisalDetails({ proposedGrade: "Z" }), 400);
  throwsStatus(() => validateAppraisalDetails({ careerDevelopmentOther: "x" }), 400, /Others/);
  throwsStatus(() => validateAppraisalDetails({ employmentDate: "31/02/2020" }), 400);
  throwsStatus(() => validateAppraisalDetails({ achievements: "x".repeat(4001) }), 400);
});

/* --------------------------------- workflow --------------------------------- */

const base = { id: "a1", repId: "rep-1", status: "SUBMITTED" };
const rep = { id: "rep-1", role: "MEDICAL_REP" };
const manager = { id: "mgr-1", role: "MANAGER" };

test("only the employee acknowledges, only from SUBMITTED, once, accept=true", () => {
  assert.equal(assertCanAcknowledge(base, rep, { accept: true, comment: "  ok  " }), "ok");
  assert.equal(assertCanAcknowledge(base, rep, { accept: true }), null);
  throwsStatus(() => assertCanAcknowledge(base, { id: "rep-2", role: "MEDICAL_REP" }, { accept: true }), 403);
  throwsStatus(() => assertCanAcknowledge(base, manager, { accept: true }), 403);
  throwsStatus(() => assertCanAcknowledge(base, rep, { accept: false }), 400);
  throwsStatus(() => assertCanAcknowledge(base, rep, {}), 400);
  throwsStatus(() => assertCanAcknowledge({ ...base, status: "ACKNOWLEDGED" }, rep, { accept: true }), 409);
  throwsStatus(() => assertCanAcknowledge({ ...base, status: "APPROVED" }, rep, { accept: true }), 409);
  throwsStatus(() => assertCanAcknowledge({ ...base, status: "LEGACY" }, rep, { accept: true }), 409);
  throwsStatus(() => assertCanAcknowledge(null, rep, { accept: true }), 404);
  throwsStatus(() => assertCanAcknowledge(base, rep, { accept: true, comment: "x".repeat(2001) }), 400);
});

test("only a MANAGER approves, only from ACKNOWLEDGED, and never twice", () => {
  const own = (over = {}) => ({ ...base, rep: { id: base.repId, managerId: manager.id }, ...over });
  assertCanApprove(own({ status: "ACKNOWLEDGED" }), manager);
  throwsStatus(() => assertCanApprove(own({ status: "ACKNOWLEDGED" }), rep), 403);
  throwsStatus(() => assertCanApprove(own({ status: "ACKNOWLEDGED" }), { id: "s", role: "SUPERVISOR" }), 403);
  throwsStatus(() => assertCanApprove(own(), manager), 409);
  throwsStatus(() => assertCanApprove(own({ status: "APPROVED" }), manager), 409, /already approved/);
  throwsStatus(() => assertCanApprove(own({ status: "LEGACY" }), manager), 409);
  throwsStatus(() => assertCanApprove(null, manager), 404);
});

test("another manager cannot approve (403, checked before the status)", () => {
  const other = { id: "other-manager", role: "MANAGER" };
  const theirs = { ...base, rep: { id: base.repId, managerId: manager.id } };
  throwsStatus(() => assertCanApprove({ ...theirs, status: "ACKNOWLEDGED" }, other), 403);
  throwsStatus(() => assertCanApprove({ ...theirs, status: "SUBMITTED" }, other), 403, /not allowed/);
  throwsStatus(() => assertCanApprove({ ...theirs, status: "APPROVED" }, other), 403);
  throwsStatus(() => assertCanApprove({ ...base, status: "ACKNOWLEDGED" }, manager), 403); // rep not loaded
});

test("quarterPeriodFilter covers the whole Riyadh quarter, end day included", () => {
  const q4 = normalizeAppraisalPeriod("2026-Q4", new Date("2026-12-07T09:00:00Z"));
  const filter = quarterPeriodFilter(q4);
  assert.equal(filter.gte.toISOString(), "2026-10-01T00:00:00.000Z");
  assert.equal(filter.lt.toISOString(), "2027-01-01T00:00:00.000Z");
  // Legacy rows are dated at month end (e.g. 2026-10-31) and must match; the
  // previous quarter's end (2026-09-30) must not.
  const inside = new Date("2026-10-31T00:00:00.000Z");
  const outside = new Date("2026-09-30T00:00:00.000Z");
  assert.ok(inside >= filter.gte && inside < filter.lt);
  assert.ok(!(outside >= filter.gte && outside < filter.lt));
  // The stored quarter-end date itself matches.
  assert.ok(q4.period >= filter.gte && q4.period < filter.lt);
});
