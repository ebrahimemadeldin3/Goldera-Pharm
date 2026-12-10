import { ApiError } from "./apiError.js";
import { canManageUser } from "./validation.js";
import {
  APPRAISAL_BANDS,
  APPRAISAL_CRITERIA_KEYS,
  APPRAISAL_LIMITS,
  CAREER_DEVELOPMENT_AREAS,
  POTENTIAL_FOR_OTHER_POSITIONS,
  POTENTIAL_PERIODS,
  PROPOSED_GRADES,
} from "../config/appraisal-catalog.js";
import {
  addSaudiDays,
  getCurrentSaudiDateTime,
  getSaudiDateKey,
} from "./working-week.js";

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/* ------------------------------- bands -------------------------------------- */

/** Band of an EXACT score (89.6 is Very Good). Scores are 0..100. */
export function bandForScore(score) {
  if (typeof score !== "number" || !Number.isFinite(score)) return null;
  const clamped = Math.min(100, Math.max(0, score));
  if (clamped >= 90) return APPRAISAL_BANDS[0];
  if (clamped >= 80) return APPRAISAL_BANDS[1];
  if (clamped >= 70) return APPRAISAL_BANDS[2];
  if (clamped >= 60) return APPRAISAL_BANDS[3];
  return APPRAISAL_BANDS[4];
}

/** Total, count and exact average of a validated scores object. */
export function computeOverall(scores) {
  const values = APPRAISAL_CRITERIA_KEYS.map((key) => scores[key]);
  const totalPoints = values.reduce((sum, value) => sum + value, 0);
  const criteriaCount = values.length;
  const average = totalPoints / criteriaCount;
  // Stored with 2 decimals; the band is derived from the exact average.
  const overallScore = Math.round(average * 100) / 100;
  return {
    totalPoints,
    criteriaCount,
    overallScore,
    overallBand: bandForScore(average).code,
  };
}

/* ------------------------------ criteria ------------------------------------ */

/**
 * Exactly the catalog keys, integers 0..100. Accepts `scores: {key: n}` or the
 * legacy flat payload (the keys at the top level of the body).
 */
export function validateCriteriaScores(body = {}) {
  const source = isPlainObject(body.scores)
    ? body.scores
    : Object.fromEntries(
        APPRAISAL_CRITERIA_KEYS.filter((key) => key in body).map((key) => [
          key,
          body[key],
        ]),
      );

  const unknown = Object.keys(source).filter(
    (key) => !APPRAISAL_CRITERIA_KEYS.includes(key),
  );
  if (unknown.length)
    throw new ApiError(`Unknown criteria: ${unknown.join(", ")}`, 400);

  const missing = APPRAISAL_CRITERIA_KEYS.filter(
    (key) => source[key] === undefined || source[key] === null || source[key] === "",
  );
  if (missing.length)
    throw new ApiError(
      `Every criterion must be rated (${APPRAISAL_CRITERIA_KEYS.length - missing.length}/${APPRAISAL_CRITERIA_KEYS.length} rated). Missing: ${missing.join(", ")}`,
      400,
    );

  const scores = {};
  for (const key of APPRAISAL_CRITERIA_KEYS) {
    const value = source[key];
    const parsed = typeof value === "string" ? Number(value) : value;
    if (
      typeof parsed !== "number" ||
      !Number.isInteger(parsed) ||
      parsed < APPRAISAL_LIMITS.scoreMin ||
      parsed > APPRAISAL_LIMITS.scoreMax
    )
      throw new ApiError(
        `${key} must be a whole number from ${APPRAISAL_LIMITS.scoreMin} to ${APPRAISAL_LIMITS.scoreMax}`,
        400,
      );
    scores[key] = parsed;
  }
  return scores;
}

/** Optional per-criterion comments keyed by catalog key. Returns an object or null. */
export function validateCriterionComments(value) {
  if (value === undefined || value === null) return null;
  if (!isPlainObject(value))
    throw new ApiError("Criterion comments must be an object", 400);
  const out = {};
  for (const [key, comment] of Object.entries(value)) {
    if (!APPRAISAL_CRITERIA_KEYS.includes(key))
      throw new ApiError(`Unknown criterion in comments: ${key}`, 400);
    if (comment === undefined || comment === null || comment === "") continue;
    if (typeof comment !== "string")
      throw new ApiError(`Comment for ${key} must be text`, 400);
    const trimmed = comment.trim();
    if (!trimmed) continue;
    if (trimmed.length > APPRAISAL_LIMITS.criterionCommentMax)
      throw new ApiError(
        `Comment for ${key} must be at most ${APPRAISAL_LIMITS.criterionCommentMax} characters`,
        400,
      );
    out[key] = trimmed;
  }
  return Object.keys(out).length ? out : null;
}

/* -------------------------------- period ------------------------------------ */

const pad = (n) => String(n).padStart(2, "0");
const QUARTER_END = { 1: "03-31", 2: "06-30", 3: "09-30", 4: "12-31" };
const QUARTER_START = { 1: "01-01", 2: "04-01", 3: "07-01", 4: "10-01" };

/** Quarter ({year, quarter}) of a Riyadh date key "YYYY-MM-DD". */
export function quarterOfDateKey(dateKey) {
  const [y, m] = dateKey.split("-").map(Number);
  return { year: y, quarter: Math.ceil(m / 3) };
}

export function quarterBounds({ year, quarter }) {
  return {
    startKey: `${year}-${QUARTER_START[quarter]}`,
    endKey: `${year}-${QUARTER_END[quarter]}`,
  };
}

/**
 * Period input: "YYYY-Qn" or any date inside the quarter ("YYYY-MM-DD").
 * Quarter must be current or past (Riyadh clock), back to Q1 of the previous year.
 * Returns the quarter plus the stored period (quarter end, UTC midnight).
 */
export function normalizeAppraisalPeriod(input, now = new Date()) {
  let quarterInfo = null;
  if (typeof input === "string") {
    const match = /^(\d{4})-Q([1-4])$/i.exec(input.trim());
    if (match) quarterInfo = { year: Number(match[1]), quarter: Number(match[2]) };
  }
  if (!quarterInfo) {
    const key = input ? getSaudiDateKey(input) : null;
    if (!key) throw new ApiError("Appraisal period must be a valid quarter", 400);
    quarterInfo = quarterOfDateKey(key);
  }

  const today = getCurrentSaudiDateTime(now).dateKey;
  const current = quarterOfDateKey(today);
  const { startKey, endKey } = quarterBounds(quarterInfo);
  if (startKey > today)
    throw new ApiError("Appraisal period cannot be in a future quarter", 400);
  if (quarterInfo.year < current.year - APPRAISAL_LIMITS.firstQuarterYearsBack)
    throw new ApiError(
      "Appraisal period is too far in the past (previous year at most)",
      400,
    );
  return {
    ...quarterInfo,
    label: `Q${quarterInfo.quarter} ${quarterInfo.year}`,
    startKey,
    endKey,
    period: new Date(`${endKey}T00:00:00.000Z`),
  };
}

/* ------------------------------ text fields --------------------------------- */

function optionalText(value, label, max) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") throw new ApiError(`${label} must be text`, 400);
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > max)
    throw new ApiError(`${label} must be at most ${max} characters`, 400);
  return trimmed;
}

function optionalDate(value, label) {
  if (value === undefined || value === null || value === "") return null;
  const key = getSaudiDateKey(value);
  if (!key) throw new ApiError(`${label} must be a valid date`, 400);
  return new Date(`${key}T00:00:00.000Z`);
}

function optionalChoice(value, options, label) {
  if (value === undefined || value === null || value === "") return null;
  if (!options.includes(value))
    throw new ApiError(`${label} must be one of: ${options.join(", ")}`, 400);
  return value;
}

/** Header snapshot, narrative and potentiality fields (all optional). */
export function validateAppraisalDetails(body = {}) {
  const L = APPRAISAL_LIMITS;
  const careerRaw = body.careerDevelopment ?? [];
  if (!Array.isArray(careerRaw))
    throw new ApiError("Career development must be a list", 400);
  const careerDevelopment = [...new Set(careerRaw)];
  for (const area of careerDevelopment)
    if (!CAREER_DEVELOPMENT_AREAS.includes(area))
      throw new ApiError(
        `Career development must be one of: ${CAREER_DEVELOPMENT_AREAS.join(", ")}`,
        400,
      );
  const careerDevelopmentOther = optionalText(
    body.careerDevelopmentOther,
    "Other career development",
    L.shortTextMax,
  );
  if (careerDevelopmentOther && !careerDevelopment.includes("OTHERS"))
    throw new ApiError(
      "Other career development needs the 'Others' option selected",
      400,
    );

  return {
    employeeGrade: optionalText(body.employeeGrade, "Grade", L.shortTextMax),
    directManagerName: optionalText(body.directManagerName, "Direct manager", L.shortTextMax),
    employeeLine: optionalText(body.employeeLine, "Line", L.shortTextMax),
    employeeRegion: optionalText(body.employeeRegion, "Region", L.shortTextMax),
    employmentDate: optionalDate(body.employmentDate, "Employment date"),
    currentPositionDate: optionalDate(body.currentPositionDate, "Date of current position"),
    achievements: optionalText(body.achievements, "Achievements", L.textMax),
    additionalActivities: optionalText(body.additionalActivities, "Additional activities", L.textMax),
    feedbackComments: optionalText(body.feedbackComments, "Summary and overall evaluation", L.textMax),
    futureGoals: optionalText(body.futureGoals, "Future goals and suggested improvements", L.textMax),
    potentialForOtherPositions: optionalChoice(body.potentialForOtherPositions, POTENTIAL_FOR_OTHER_POSITIONS, "Potential for other positions"),
    potentialPeriod: optionalChoice(body.potentialPeriod, POTENTIAL_PERIODS, "Period"),
    careerDevelopment,
    careerDevelopmentOther,
    proposedGrade: optionalChoice(body.proposedGrade, PROPOSED_GRADES, "Proposed grade"),
  };
}

/* ------------------------------- workflow ----------------------------------- */

/**
 * Date filter matching every appraisal of a (Riyadh) quarter. Shared by the
 * create endpoint (409 guard) and the early "exists" check so both agree,
 * legacy rows included.
 */
export function quarterPeriodFilter(period) {
  return {
    gte: new Date(`${period.startKey}T00:00:00.000Z`),
    lt: new Date(`${addSaudiDays(period.endKey, 1)}T00:00:00.000Z`),
  };
}

export const APPRAISAL_STATUS = Object.freeze({
  LEGACY: "LEGACY",
  SUBMITTED: "SUBMITTED",
  ACKNOWLEDGED: "ACKNOWLEDGED",
  APPROVED: "APPROVED",
});

export function validateEmployeeComment(value) {
  return optionalText(value, "Comment", APPRAISAL_LIMITS.employeeCommentMax);
}

/** Employee acknowledgement: own appraisal, SUBMITTED only, accept=true, once. */
export function assertCanAcknowledge(appraisal, actor, body = {}) {
  if (!appraisal) throw new ApiError("Appraisal not found", 404);
  if (actor.role === "MANAGER" || appraisal.repId !== actor.id)
    throw new ApiError("You are not allowed to update this appraisal", 403);
  if (body.accept !== true)
    throw new ApiError("Acknowledgement must be accepted (accept: true)", 400);
  if (appraisal.status === APPRAISAL_STATUS.LEGACY)
    throw new ApiError("This appraisal predates the approval workflow", 409);
  if (appraisal.status !== APPRAISAL_STATUS.SUBMITTED)
    throw new ApiError("This appraisal was already acknowledged", 409);
  return validateEmployeeComment(body.comment);
}

/**
 * Manager approval: MANAGER only, and only for an employee of that manager
 * (`appraisal.rep` must be loaded). ACKNOWLEDGED only.
 */
export function assertCanApprove(appraisal, actor) {
  if (!appraisal) throw new ApiError("Appraisal not found", 404);
  if (actor.role !== "MANAGER")
    throw new ApiError("Only a manager can approve an appraisal", 403);
  if (!canManageUser(actor, appraisal.rep))
    throw new ApiError("You are not allowed to approve this appraisal", 403);
  if (appraisal.status === APPRAISAL_STATUS.APPROVED)
    throw new ApiError("This appraisal is already approved", 409);
  if (appraisal.status !== APPRAISAL_STATUS.ACKNOWLEDGED)
    throw new ApiError(
      "The employee must acknowledge the appraisal before it can be approved",
      409,
    );
}
