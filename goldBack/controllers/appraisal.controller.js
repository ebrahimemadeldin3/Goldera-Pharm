import { prisma } from "../config/db.js";
import { ApiError } from "../utils/apiError.js";
import { ApiFeatures, paginationResults } from "../utils/apiFeatures.js";
import { canManageUser, userScope } from "../utils/validation.js";
import { APPRAISAL_CRITERIA_KEYS } from "../config/appraisal-catalog.js";
import { addSaudiDays, getSaudiDateKey } from "../utils/working-week.js";
import {
  APPRAISAL_STATUS,
  assertCanAcknowledge,
  assertCanApprove,
  bandForScore,
  computeOverall,
  normalizeAppraisalPeriod,
  quarterBounds,
  quarterPeriodFilter,
  quarterOfDateKey,
  validateAppraisalDetails,
  validateCriteriaScores,
  validateCriterionComments,
} from "../utils/appraisal-validation.js";
import { logError } from "../utils/logger.js";

const personSelect = { id: true, name: true, email: true };

const repSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  phone: true,
  department: true,
  location: true,
  subRegionId: true,
  managerId: true,
  dateOfRecruitment: true,
  subRegion: {
    select: {
      id: true,
      name: true,
      region: { select: { id: true, name: true } },
    },
  },
};

const appraisalInclude = {
  rep: { select: repSelect },
  manager: { select: personSelect },
  approvedBy: { select: personSelect },
};

// Overall result of a row: stored value, or (legacy rows) computed from the 18 columns.
function rowOverall(row) {
  if (typeof row.overallScore === "number") {
    return {
      totalPoints: row.totalPoints,
      criteriaCount: row.criteriaCount,
      overallScore: row.overallScore,
      overallBand: row.overallBand ?? bandForScore(row.overallScore)?.code,
    };
  }
  const values = APPRAISAL_CRITERIA_KEYS.map((key) => row[key]);
  if (values.some((value) => typeof value !== "number")) return null;
  return computeOverall(Object.fromEntries(APPRAISAL_CRITERIA_KEYS.map((k) => [k, row[k]])));
}

function quarterLabelOf(period) {
  const key = getSaudiDateKey(period);
  if (!key) return null;
  const { year, quarter } = quarterOfDateKey(key);
  return `Q${quarter} ${year}`;
}

// One consistent shape for every endpoint. `employeeComment` is the employee's
// own comment (stored in acknowledgementComment).
function serializeAppraisal(row) {
  const overall = rowOverall(row);
  return {
    ...row,
    employeeComment: row.acknowledgementComment ?? null,
    quarter: quarterLabelOf(row.period),
    totalPoints: overall?.totalPoints ?? null,
    criteriaCount: overall?.criteriaCount ?? null,
    overallScore: overall?.overallScore ?? null,
    overallBand: overall?.overallBand ?? null,
  };
}

/* --------------------------------- create ----------------------------------- */

const addAppraisal = async (req, res, next) => {
  try {
    const { repId } = req.body ?? {};
    const rep =
      typeof repId === "string" && repId.trim()
        ? await prisma.user.findUnique({
            where: { id: repId },
            select: repSelect,
          })
        : null;
    if (!rep || !canManageUser(req.user, rep) || rep.id === req.user.id)
      return next(new ApiError("Select an employee from your team", 403));

    const period = normalizeAppraisalPeriod(req.body.period);
    const scores = validateCriteriaScores(req.body);
    const criterionComments = validateCriterionComments(req.body.criterionComments);
    const details = validateAppraisalDetails(req.body);
    const overall = computeOverall(scores);

    // Header snapshot: prefill from HR data only when the field was not sent.
    const sent = (key) => req.body[key] !== undefined;
    if (!sent("employmentDate") && rep.dateOfRecruitment)
      details.employmentDate = rep.dateOfRecruitment;
    if (!sent("directManagerName")) details.directManagerName = req.user.name ?? null;
    if (!sent("employeeRegion"))
      details.employeeRegion = rep.subRegion?.region?.name ?? null;

    // One appraisal per employee and (Riyadh) quarter. The check and the create
    // run in ONE transaction behind a transaction-scoped advisory lock keyed on
    // employee + quarter, so simultaneous requests are serialized (the lock lives
    // and dies with this transaction, which is safe on a pooled connection).
    const lockKey = `appraisal:${rep.id}:${period.year}-Q${period.quarter}`;
    const appraisal = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
      const duplicate = await tx.appraisal.findFirst({
        where: { repId: rep.id, period: quarterPeriodFilter(period) },
        select: { id: true },
      });
      if (duplicate)
        throw new ApiError(
          `An appraisal for this employee already exists for ${period.label}`,
          409,
        );

      return tx.appraisal.create({
        data: {
          repId: rep.id,
          managerId: req.user.id,
          period: period.period,
          // Legacy columns (kept, always 0).
          salesPerformance: 0,
          customerRelationships: 0,
          productKnowledge: 0,
          complianceAndRegulations: 0,
          teamworkAndCollaboration: 0,
          ...scores,
          ...overall,
          ...details,
          criterionComments: criterionComments ?? undefined,
          status: APPRAISAL_STATUS.SUBMITTED,
          appraiserSignedAt: new Date(),
        },
        include: appraisalInclude,
      });
    });

    res.status(201).json({
      status: "success",
      message: "Appraisal added successfully",
      data: serializeAppraisal(appraisal),
    });
  } catch (error) {
    logError(error);
    next(error);
  }
};

/* ---------------------------------- list ------------------------------------ */

const STATUS_VALUES = Object.values(APPRAISAL_STATUS);

function parseQuarterParam(value) {
  if (typeof value !== "string" || !value) return null;
  const match = /^(\d{4})-Q([1-4])$/.exec(value);
  if (!match) throw new ApiError("Invalid quarter filter", 400);
  return quarterBounds({ year: Number(match[1]), quarter: Number(match[2]) });
}

function periodRange(startKey, endKey) {
  return {
    gte: new Date(`${startKey}T00:00:00.000Z`),
    lt: new Date(`${addSaudiDays(endKey, 1)}T00:00:00.000Z`),
  };
}

// Filters of the review list, applied on the server over the FULL set.
function buildListFilters(query) {
  const { quarter, year, location, keyword, status } = query;
  const and = [];

  const q = parseQuarterParam(quarter);
  if (q) and.push({ period: periodRange(q.startKey, q.endKey) });

  if (year !== undefined && year !== "") {
    if (!/^\d{4}$/.test(String(year))) throw new ApiError("Invalid year filter", 400);
    and.push({ period: periodRange(`${year}-01-01`, `${year}-12-31`) });
  }
  if (typeof location === "string" && location.trim())
    and.push({ rep: { location: location.trim() } });
  if (status !== undefined && status !== "") {
    if (!STATUS_VALUES.includes(status)) throw new ApiError("Invalid status filter", 400);
    and.push({ status });
  }
  if (keyword !== undefined && keyword !== "") {
    if (typeof keyword !== "string" || keyword.length > 200)
      throw new ApiError("Invalid search keyword", 400);
    const contains = { contains: keyword.trim(), mode: "insensitive" };
    and.push({
      OR: [
        { rep: { name: contains } },
        { rep: { email: contains } },
        { rep: { location: contains } },
        { manager: { name: contains } },
      ],
    });
  }
  return and;
}

const getAppraisals = async (req, res, next) => {
  try {
    // Params handled here (ApiFeatures rejects unknown filters).
    const { quarter, year, location, keyword, status, tab, ...rest } = req.query;
    const apiFeatures = new ApiFeatures(rest, "Appraisal");
    const { queryObj, pagination } = apiFeatures.applyFeatures(rest);

    if (tab !== undefined && tab !== "" && !["supervisors", "reps"].includes(tab))
      throw new ApiError("Invalid tab filter", 400);

    const scope = { rep: userScope(req.user) };
    const filters = buildListFilters({ quarter, year, location, keyword, status });
    const filtered = { AND: [queryObj.where, scope, ...filters].filter((c) => c && Object.keys(c).length) };
    const roleWhere = tab === "supervisors" ? { rep: { role: "SUPERVISOR" } } : tab === "reps" ? { rep: { role: "MEDICAL_REP" } } : null;
    const whereClause = roleWhere ? { AND: [filtered, roleWhere] } : filtered;

    const scoreSelect = {
      overallScore: true,
      totalPoints: true,
      criteriaCount: true,
      overallBand: true,
      ...Object.fromEntries(APPRAISAL_CRITERIA_KEYS.map((key) => [key, true])),
    };

    const [results, all, supervisors, reps, data, scopeRows, periods, locations] =
      await Promise.all([
        prisma.appraisal.count({ where: whereClause }),
        prisma.appraisal.count({ where: filtered }),
        prisma.appraisal.count({ where: { AND: [filtered, { rep: { role: "SUPERVISOR" } }] } }),
        prisma.appraisal.count({ where: { AND: [filtered, { rep: { role: "MEDICAL_REP" } }] } }),
        prisma.appraisal.findMany({
          where: whereClause,
          include: appraisalInclude,
          orderBy: queryObj.orderBy || { createdAt: "desc" },
          take: queryObj.take,
          skip: queryObj.skip,
        }),
        // Stat cards cover the whole scope, ignoring filters and page.
        prisma.appraisal.findMany({ where: scope, select: scoreSelect }),
        prisma.appraisal.findMany({ where: scope, select: { period: true }, distinct: ["period"] }),
        prisma.user.findMany({
          where: { location: { not: null }, appraisalsForRep: { some: {} }, ...userScope(req.user) },
          select: { location: true },
          distinct: ["location"],
        }),
      ]);

    const overalls = scopeRows.map(rowOverall).filter(Boolean);
    const stats = {
      totalReviews: scopeRows.length,
      avgScore: overalls.length
        ? Math.round(
            (overalls.reduce((sum, o) => sum + o.overallScore, 0) / overalls.length) * 10,
          ) / 10
        : 0,
      outstandingCount: overalls.filter((o) => o.overallScore >= 90).length,
      needsImprovementCount: overalls.filter((o) => o.overallScore < 70).length,
    };

    res.status(200).json({
      status: "success",
      results,
      counts: { all, supervisors, reps },
      stats,
      filterOptions: {
        periods: [...new Set(periods.map((p) => quarterLabelOf(p.period)).filter(Boolean))],
        locations: locations.map((l) => l.location).filter(Boolean).sort(),
      },
      pagination: paginationResults(pagination, results),
      data: data.map(serializeAppraisal),
    });
  } catch (error) {
    logError(error);
    next(error);
  }
};

const getAppraisal = async (req, res, next) => {
  try {
    const appraisal = await prisma.appraisal.findUnique({
      where: { id: req.params.id },
      include: appraisalInclude,
    });
    if (!appraisal) return next(new ApiError("Appraisal not found", 404));
    const allowed =
      req.user.role === "MEDICAL_REP"
        ? appraisal.repId === req.user.id
        : appraisal.repId === req.user.id ||
          canManageUser(req.user, appraisal.rep) ||
          appraisal.managerId === req.user.id;
    if (!allowed)
      return next(new ApiError("You are not allowed to view this appraisal", 403));
    res.status(200).json({ status: "success", data: serializeAppraisal(appraisal) });
  } catch (error) {
    next(error);
  }
};

const getRepAppraisals = async (req, res, next) => {
  try {
    const appraisals = await prisma.appraisal.findMany({
      where: { repId: req.user.id },
      include: appraisalInclude,
      orderBy: { createdAt: "desc" },
    });
    res.status(200).json({
      status: "success",
      results: appraisals.length,
      data: appraisals.map(serializeAppraisal),
    });
  } catch (error) {
    next(error);
  }
};

/* -------------------------------- workflow ---------------------------------- */

const acknowledgeAppraisal = async (req, res, next) => {
  try {
    const { id } = req.params;
    const appraisal = await prisma.appraisal.findUnique({ where: { id } });
    const comment = assertCanAcknowledge(appraisal, req.user, req.body || {});

    // Compare-and-set: only the first acknowledgement wins.
    const changed = await prisma.appraisal.updateMany({
      where: { id, status: APPRAISAL_STATUS.SUBMITTED },
      data: {
        status: APPRAISAL_STATUS.ACKNOWLEDGED,
        acknowledged: true,
        acknowledgedAt: new Date(),
        acknowledgementComment: comment,
      },
    });
    if (changed.count === 0)
      return next(new ApiError("This appraisal was already acknowledged", 409));

    const updated = await prisma.appraisal.findUnique({
      where: { id },
      include: appraisalInclude,
    });
    res.status(200).json({
      status: "success",
      message: "Appraisal acknowledged successfully",
      data: serializeAppraisal(updated),
    });
  } catch (error) {
    next(error);
  }
};

const approveAppraisal = async (req, res, next) => {
  try {
    const { id } = req.params;
    const appraisal = await prisma.appraisal.findUnique({
      where: { id },
      include: { rep: { select: { id: true, managerId: true, supervisorId: true } } },
    });
    assertCanApprove(appraisal, req.user);

    const changed = await prisma.appraisal.updateMany({
      where: { id, status: APPRAISAL_STATUS.ACKNOWLEDGED },
      data: {
        status: APPRAISAL_STATUS.APPROVED,
        approvedById: req.user.id,
        approvedAt: new Date(),
      },
    });
    if (changed.count === 0)
      return next(new ApiError("This appraisal can no longer be approved", 409));

    const updated = await prisma.appraisal.findUnique({
      where: { id },
      include: appraisalInclude,
    });
    res.status(200).json({
      status: "success",
      message: "Appraisal approved successfully",
      data: serializeAppraisal(updated),
    });
  } catch (error) {
    next(error);
  }
};

/* ------------------------------ exists check -------------------------------- */

// Early duplicate check for the New Appraisal form: same quarter logic as create.
const checkAppraisalExists = async (req, res, next) => {
  try {
    const { repId, period } = req.query;
    const rep =
      typeof repId === "string" && repId.trim()
        ? await prisma.user.findUnique({ where: { id: repId }, select: repSelect })
        : null;
    if (!rep || !canManageUser(req.user, rep) || rep.id === req.user.id)
      return next(new ApiError("Select an employee from your team", 403));

    const quarter = normalizeAppraisalPeriod(period);
    const existing = await prisma.appraisal.findFirst({
      where: { repId: rep.id, period: quarterPeriodFilter(quarter) },
      select: { id: true, status: true },
    });
    res.status(200).json({
      status: "success",
      data: {
        exists: Boolean(existing),
        quarter: quarter.label,
        appraisal: existing ? { id: existing.id, status: existing.status } : null,
      },
    });
  } catch (error) {
    next(error);
  }
};

export {
  addAppraisal,
  getAppraisals,
  getAppraisal,
  getRepAppraisals,
  acknowledgeAppraisal,
  approveAppraisal,
  checkAppraisalExists,
};
