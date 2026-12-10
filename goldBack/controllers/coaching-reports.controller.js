import { prisma } from "../config/db.js";
import { ApiError } from "../utils/apiError.js";
import { ApiFeatures, paginationResults } from "../utils/apiFeatures.js";
import { canManageUser, userScope } from "../utils/validation.js";
import {
  assertCoachingDoctorsUsable,
  buildCoachingKeywordWhere,
  coachingStatusWhere,
  normalizeCoachingDoctors,
  resolveCoachingDoctors,
  validateCoachingReportBody,
} from "../utils/coaching-validation.js";
import { assertRepNotOnVacation } from "../utils/vacation.js";
import { logError } from "../utils/logger.js";

const doctorSelect = {
  id: true,
  nameAR: true,
  nameEN: true,
  email: true,
  phone: true,
  specialty: true,
  accountName: true,
};

const personSelect = { id: true, name: true, email: true, phone: true };

// One select for every list endpoint.
const coachingReportSelect = {
  id: true,
  visitDate: true,
  visitDuration: true,
  visitLocation: true,
  performanceRating: true,
  visitPros: true,
  visitCons: true,
  recommendations: true,
  actionItems: true,
  notes: true,
  repComment: true,
  repAccepted: true,
  createdAt: true,
  rep: { select: personSelect },
  // Legacy single doctor (old reports); kept for backward compatibility.
  doctor: { select: doctorSelect },
  doctors: {
    select: { note: true, doctor: { select: doctorSelect } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  },
  createdBy: { select: personSelect },
};

// Prefer the join table, fall back to the legacy column. `doctor` stays as the
// first doctor so older clients keep working.
function serializeCoachingReport(report) {
  const doctors = resolveCoachingDoctors(report);
  return { ...report, doctors, doctor: doctors[0] ?? null };
}

const addCoachingReport = async (req, res, next) => {
  try {
    const { repId } = req.body;

    const rep =
      typeof repId === "string" && repId.trim()
        ? await prisma.user.findUnique({ where: { id: repId } })
        : null;
    if (!rep || !canManageUser(req.user, rep) || rep.id === req.user.id)
      return next(new ApiError("Select a representative from your team", 403));
    await assertRepNotOnVacation(rep.id, { name: rep.name });

    const fields = validateCoachingReportBody(req.body);
    const requestedDoctors = normalizeCoachingDoctors(req.body);
    const foundDoctors = await prisma.doctor.findMany({
      where: { id: { in: requestedDoctors.map((d) => d.doctorId) } },
      select: { id: true, isActive: true },
    });
    assertCoachingDoctorsUsable(requestedDoctors, foundDoctors);

    // Report + doctor rows are one nested write (atomic). createdAt is staggered
    // so the selection order is preserved when reading back.
    const base = Date.now();
    const created = await prisma.coachingReport.create({
      data: {
        repId: rep.id,
        createdById: req.user.id,
        ...fields,
        // The column is still NOT NULL (no schema change): "" means "not provided".
        visitLocation: fields.visitLocation ?? "",
        doctors: {
          create: requestedDoctors.map(({ doctorId, note }, index) => ({
            doctorId,
            note,
            createdAt: new Date(base + index),
          })),
        },
      },
      select: coachingReportSelect,
    });
    res.status(201).json({
      status: "success",
      message: "Data created successfully",
      data: serializeCoachingReport(created),
    });
  } catch (error) {
    logError(error);
    next(error);
  }
};

const responseToCoachingReport = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { comment, accept } = req.body;
    if (
      (!comment || typeof comment !== "string" || !comment.trim()) &&
      accept !== true
    )
      return next(new ApiError("Add a comment or accept the report", 400));

    const exists = await prisma.coachingReport.findUnique({
      where: { id },
    });
    if (!exists) {
      return next(new ApiError("Coaching report not found", 404));
    }

    if (
      exists.repId !== req.user.id ||
      (exists.createdById !== req.user.supervisorId &&
        exists.createdById !== req.user.managerId)
    ) {
      return next(
        new ApiError("Forbidden, you can only access your own data", 403),
      );
    }

    let data = {};
    if (comment) {
      data = await prisma.coachingReport.update({
        where: {
          id,
          repId: req.user.id,
          createdById: {
            in: [req.user.supervisorId, req.user.managerId].filter(Boolean),
          },
        },
        data: {
          repComment: comment,
          repAccepted: true,
        },
      });
    } else if (accept) {
      data = await prisma.coachingReport.update({
        where: {
          id,
          repId: req.user.id,
          createdById: {
            in: [req.user.supervisorId, req.user.managerId].filter(Boolean),
          },
        },
        data: {
          repAccepted: true,
        },
      });
    }

    res.status(200).json({
      status: "success",
      message: "Data updated successfully",
      data: data,
    });
  } catch (error) {
    logError(error);
    next(error);
  }
};

// Shared list handler. `scope` is the role-specific base filter.
async function listCoachingReports(req, res, next, scope) {
  try {
    // `status` and `keyword` are handled here (ApiFeatures rejects unknown filters).
    const { status, keyword, ...rest } = req.query;
    const apiFeatures = new ApiFeatures(rest, "CoachingReport");
    const { queryObj, pagination } = apiFeatures.applyFeatures(rest);

    const baseWhere = {
      AND: [
        queryObj.where,
        scope,
        buildCoachingKeywordWhere(keyword),
      ].filter((clause) => clause && Object.keys(clause).length > 0),
    };
    const statusWhere = coachingStatusWhere(status);
    const whereClause = statusWhere
      ? { AND: [baseWhere, statusWhere] }
      : baseWhere;

    // Counts cover the whole filtered set (scope + keyword), not just this page.
    const [totalCount, pendingCount, completedCount, results, data] =
      await Promise.all([
        prisma.coachingReport.count({ where: baseWhere }),
        prisma.coachingReport.count({
          where: { AND: [baseWhere, coachingStatusWhere("pending")] },
        }),
        prisma.coachingReport.count({
          where: { AND: [baseWhere, coachingStatusWhere("completed")] },
        }),
        prisma.coachingReport.count({ where: whereClause }),
        prisma.coachingReport.findMany({
          where: whereClause,
          select: coachingReportSelect,
          orderBy: queryObj.orderBy || { createdAt: "desc" },
          take: queryObj.take,
          skip: queryObj.skip,
        }),
      ]);

    res.status(200).json({
      status: "success",
      message: "Data fetched successfully",
      // `results` is the size of the (status-filtered) set, used for pagination.
      results,
      totalCount,
      pendingCount,
      completedCount,
      pagination: paginationResults(pagination, results),
      data: data.map(serializeCoachingReport),
    });
  } catch (error) {
    logError(error);
    next(error);
  }
}

const getMyCoachingReport = (req, res, next) =>
  listCoachingReports(req, res, next, { createdById: req.user.id });

const getAllCoachingReport = (req, res, next) =>
  listCoachingReports(req, res, next, { rep: userScope(req.user) });

const getRepCoachingReport = (req, res, next) =>
  listCoachingReports(req, res, next, { repId: req.user.id });

export {
  addCoachingReport,
  responseToCoachingReport,
  getMyCoachingReport,
  getAllCoachingReport,
  getRepCoachingReport,
};
