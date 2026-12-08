import { ApiError } from "./apiError.js";
import { MAX_COACHING_DOCTORS } from "../config/index.js";
import { getCurrentSaudiDateTime, getSaudiDateKey } from "./working-week.js";

export const COACHING_LIMITS = Object.freeze({
  maxDoctors: MAX_COACHING_DOCTORS,
  maxListItems: 20,
  maxListItemLength: 500,
  maxTextLength: 2000,
  maxNoteLength: 2000,
  maxDoctorNoteLength: 300,
  maxLocationLength: 200,
  maxDurationLength: 50,
});

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function cleanId(value, label) {
  if (typeof value !== "string" || !value.trim())
    throw new ApiError(`${label} must be a valid id`, 400);
  return value.trim();
}

/**
 * Normalizes the doctors of a session.
 * Accepts, in priority order:
 *   doctors:   [{ doctorId, note? }]   (preferred)
 *   doctorIds: [id, ...]               (+ optional `doctorNotes` map id -> note)
 *   doctorId:  id                      (legacy single-doctor payload)
 * Returns [{ doctorId, note }] with 1..MAX_COACHING_DOCTORS unique entries.
 */
export function normalizeCoachingDoctors(body = {}) {
  let entries;
  if (body.doctors !== undefined && body.doctors !== null) {
    if (!Array.isArray(body.doctors))
      throw new ApiError("Doctors must be a list", 400);
    entries = body.doctors.map((item) => {
      if (typeof item === "string") return { doctorId: item, note: null };
      if (!isPlainObject(item))
        throw new ApiError("Each doctor must have an id", 400);
      return { doctorId: item.doctorId ?? item.id, note: item.note };
    });
  } else if (body.doctorIds !== undefined && body.doctorIds !== null) {
    if (!Array.isArray(body.doctorIds))
      throw new ApiError("Doctors must be a list", 400);
    const notes = isPlainObject(body.doctorNotes) ? body.doctorNotes : {};
    entries = body.doctorIds.map((id) => ({
      doctorId: id,
      note: typeof id === "string" ? notes[id] : undefined,
    }));
  } else if (body.doctorId !== undefined && body.doctorId !== null) {
    entries = [{ doctorId: body.doctorId, note: null }];
  } else {
    entries = [];
  }

  if (entries.length === 0)
    throw new ApiError("Select at least one doctor", 400);
  if (entries.length > COACHING_LIMITS.maxDoctors)
    throw new ApiError(
      `A coaching session can cover at most ${COACHING_LIMITS.maxDoctors} doctors`,
      400,
    );

  const seen = new Set();
  return entries.map(({ doctorId, note }) => {
    const id = cleanId(doctorId, "Doctor");
    if (seen.has(id))
      throw new ApiError("The same doctor was selected more than once", 400);
    seen.add(id);
    let cleanNote = null;
    if (note !== undefined && note !== null && note !== "") {
      if (typeof note !== "string")
        throw new ApiError("Doctor note must be text", 400);
      cleanNote = note.trim() || null;
      if (cleanNote && cleanNote.length > COACHING_LIMITS.maxDoctorNoteLength)
        throw new ApiError(
          `Doctor note must be at most ${COACHING_LIMITS.maxDoctorNoteLength} characters`,
          400,
        );
    }
    return { doctorId: id, note: cleanNote };
  });
}

/** Every requested doctor must exist and be active (clean 400, never a Prisma error). */
export function assertCoachingDoctorsUsable(requested, found) {
  const byId = new Map((found ?? []).map((doctor) => [doctor.id, doctor]));
  for (const { doctorId } of requested) {
    const doctor = byId.get(doctorId);
    if (!doctor) throw new ApiError("One or more selected doctors do not exist", 400);
    if (doctor.isActive === false)
      throw new ApiError("One or more selected doctors are inactive", 400);
  }
}

/** Rating is an integer 1..5. Returns the validated integer. */
export function validateCoachingRating(value) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean")
    throw new ApiError("Overall coaching rating is required", 400);
  const parsed = typeof value === "string" ? Number(value) : value;
  if (typeof parsed !== "number" || !Number.isInteger(parsed) || parsed < 1 || parsed > 5)
    throw new ApiError("Overall coaching rating must be a whole number from 1 to 5", 400);
  return parsed;
}

export function validateCoachingList(value, label) {
  if (!Array.isArray(value) || value.length === 0)
    throw new ApiError(`${label} is required`, 400);
  const items = value.map((item) => {
    if (typeof item !== "string" || !item.trim())
      throw new ApiError(`${label} must contain valid text`, 400);
    const trimmed = item.trim();
    if (trimmed.length > COACHING_LIMITS.maxListItemLength)
      throw new ApiError(
        `${label}: each item must be at most ${COACHING_LIMITS.maxListItemLength} characters`,
        400,
      );
    return trimmed;
  });
  if (items.length > COACHING_LIMITS.maxListItems)
    throw new ApiError(
      `${label} can have at most ${COACHING_LIMITS.maxListItems} items`,
      400,
    );
  return items;
}

function boundedText(value, label, max, { required }) {
  if (value === undefined || value === null || value === "") {
    if (required) throw new ApiError(`${label} is required`, 400);
    return null;
  }
  if (typeof value !== "string")
    throw new ApiError(`${label} must be text`, 400);
  const trimmed = value.trim();
  if (!trimmed) {
    if (required) throw new ApiError(`${label} is required`, 400);
    return null;
  }
  if (trimmed.length > max)
    throw new ApiError(`${label} must be at most ${max} characters`, 400);
  return trimmed;
}

/** The session date may be today or earlier (Riyadh calendar); stored as sent. */
export function assertCoachingDateNotFuture(dateInput, now = new Date()) {
  const key = getSaudiDateKey(dateInput);
  if (!key) throw new ApiError("Session date must be a valid date", 400);
  if (key > getCurrentSaudiDateTime(now).dateKey)
    throw new ApiError("Session date cannot be in the future", 400);
  return key;
}

/** Validates the whole create payload (except doctors/rep lookups, which need the DB). */
export function validateCoachingReportBody(body = {}, now = new Date()) {
  const L = COACHING_LIMITS;
  assertCoachingDateNotFuture(body.visitDate, now);
  return {
    visitDate: new Date(body.visitDate),
    visitDuration: boundedText(body.visitDuration, "Duration", L.maxDurationLength, { required: true }),
    visitLocation: boundedText(body.visitLocation, "Location", L.maxLocationLength, { required: false }),
    performanceRating: validateCoachingRating(body.performanceRating),
    visitPros: validateCoachingList(body.visitPros, "What went well"),
    visitCons: validateCoachingList(body.visitCons, "Areas for improvement"),
    actionItems: validateCoachingList(body.actionItems, "Action items"),
    recommendations: boundedText(body.recommendations, "Recommendations", L.maxTextLength, { required: true }),
    notes: boundedText(body.notes, "Notes", L.maxNoteLength, { required: false }),
  };
}

/**
 * Doctors of a report: prefer the join rows, fall back to the legacy single doctor.
 * `legacyDoctor` is the Doctor relation of the old column (may be null).
 */
export function resolveCoachingDoctors(report) {
  const rows = Array.isArray(report?.doctors) ? report.doctors : [];
  if (rows.length > 0)
    return rows.map((row) => ({ ...row.doctor, note: row.note ?? null }));
  return report?.doctor ? [{ ...report.doctor, note: null }] : [];
}

/** Keyword -> where clause matching the location, notes or ANY doctor of the session. */
export function buildCoachingKeywordWhere(keyword) {
  if (keyword === undefined || keyword === null || keyword === "") return null;
  if (typeof keyword !== "string" || keyword.length > 200)
    throw new ApiError("Invalid search keyword", 400);
  const contains = { contains: keyword.trim(), mode: "insensitive" };
  const doctorMatch = { OR: [{ nameEN: contains }, { nameAR: contains }] };
  return {
    OR: [
      { visitLocation: contains },
      { notes: contains },
      { doctors: { some: { doctor: doctorMatch } } },
      { doctor: doctorMatch },
    ],
  };
}

/** Optional status filter: "pending" | "completed" (anything else = no filter). */
export function coachingStatusWhere(status) {
  // repAccepted is nullable: null (never answered) counts as pending, like the UI does.
  if (status === "pending")
    return { OR: [{ repAccepted: false }, { repAccepted: null }] };
  if (status === "completed") return { repAccepted: true };
  return null;
}
