import { prisma } from "../config/db.js";
import { ApiError } from "../utils/apiError.js";
import {
  uploadDocumentToCloudinary,
  removeDocumentFromCloudinary,
} from "../utils/cloudinary.js";
import { ApiFeatures, paginationResults } from "../utils/apiFeatures.js";
import { text, number } from "../utils/validation.js";
import { validateAndDetectFiles } from "../utils/fileValidator.js";
import { matchesMonthlyMarketingTerritory } from "../utils/monthly-marketing-doctors.js";
import {
  RETURN_REQUEST_TYPE,
  assertCanRequestReturn,
  assertNoLeaveOverlap,
  assertVacationRequestType,
  getVacationStatus,
  validateLeaveDates,
} from "../utils/vacation.js";
import { logError } from "../utils/logger.js";

const LEAVE_LINK_SELECT = {
  id: true,
  leaveStartDate: true,
  leaveEndDate: true,
  leaveType: true,
  leaveDaysCount: true,
  status: true,
  returnedAt: true,
};

// Only the rep's own manager decides leave / return requests (never a supervisor).
const MANAGER_ONLY_TYPES = new Set(["LEAVE", RETURN_REQUEST_TYPE]);

// Create the pending return request for the rep's current leave.
const createReturnRequest = async (req, res, description) => {
  if (req.user.role !== "MEDICAL_REP")
    throw new ApiError("Only medical reps can send a return request", 403);
  const status = req.vacation ?? (await getVacationStatus(req.user.id));
  const pending = status.leaveRequestId
    ? await prisma.request.findFirst({
        where: {
          leaveRequestId: status.leaveRequestId,
          type: RETURN_REQUEST_TYPE,
          status: "PENDING",
        },
        select: { id: true },
      })
    : null;
  assertCanRequestReturn(status, pending);
  const note = typeof description === "string" ? description.trim() : "";
  if (note.length > 1000)
    throw new ApiError("Description must not exceed 1000 characters", 400);
  let data;
  try {
    data = await prisma.request.create({
      data: {
        title: "Return from Vacation",
        subject: "Return from Vacation",
        description: note || "I am back from vacation and ready to resume work.",
        type: RETURN_REQUEST_TYPE,
        urgency: "MEDIUM",
        user: { connect: { id: req.user.id } },
        leaveRequest: { connect: { id: status.leaveRequestId } },
      },
      include: { leaveRequest: { select: LEAVE_LINK_SELECT } },
    });
  } catch (error) {
    // The partial unique index closed a race between two simultaneous requests.
    if (error?.code === "P2002")
      throw new ApiError("You already have a pending return request", 409, {
        code: "RETURN_ALREADY_PENDING",
      });
    throw error;
  }
  res.status(201).json({
    status: "success",
    message: "Return request sent",
    data,
  });
};

// Requests Controllers
const getMyRequests = async (req, res, next) => {
  try {
    const apiFeatures = new ApiFeatures(req.query, "Request");
    const { queryObj, pagination } = apiFeatures.applyFeatures(req.query);

    const whereClause = {
      ...queryObj.where,
      userId: req.user.id,
    };

    const totalDocuments = await prisma.request.count({ where: whereClause });

    const data = await prisma.request.findMany({
      where: whereClause,
      include: {
        user: { select: { id: true, name: true } },
        doctors: { select: { id: true, nameAR: true, nameEN: true } },
        leaveRequest: { select: LEAVE_LINK_SELECT },
      },
      orderBy: queryObj.orderBy || { createdAt: "desc" },
      take: queryObj.take,
      skip: queryObj.skip,
    });

    const paginationData = paginationResults(pagination, totalDocuments);

    res.status(200).json({
      status: "success",
      message: "Data fetched successfully",
      results: totalDocuments,
      pagination: paginationData,
      data: data,
    });
  } catch (error) {
    logError(error);
    next(error);
  }
};

const createRequest = async (req, res, next) => {
  let pdfs = [];
  try {
    for (const key of ["doctorIds", "sampleData", "totalExpenseData"]) {
      if (typeof req.body[key] === "string") {
        try {
          req.body[key] = JSON.parse(req.body[key]);
        } catch {
          throw new ApiError(`Invalid ${key} format`, 400);
        }
      }
    }
    const {
      title: rawTitle,
      subject: rawSubject,
      description,
      type,
      urgency: rawUrgency,
      leaveStartDate,
      leaveEndDate,
      leaveType,
      sampleData,
      doctorIds: rawDoctorIds,
      doctorId,
      budget: rawBudget,
      amount,
      visitedCity,
      visitDaysCount,
      totalExpenseAmount,
      totalExpenseData,
    } = req.body;

    // A rep on vacation may create ONLY a return request (the guard lets the
    // route through; the request type is only known here).
    assertVacationRequestType(req.vacation, type);
    if (type === RETURN_REQUEST_TYPE)
      return await createReturnRequest(req, res, description);

    const doctorIds = Array.isArray(rawDoctorIds)
      ? rawDoctorIds
      : doctorId
        ? [doctorId]
        : [];
    const budget = rawBudget ?? amount;
    const title =
      rawTitle?.trim() ||
      (type === "MONTHLY_MARKETING" ? "Monthly Marketing Request" : "");
    const subject =
      rawSubject?.trim() ||
      (type === "MONTHLY_MARKETING" ? "Monthly Marketing" : "");
    const urgency =
      rawUrgency?.trim() ||
      (type === "MONTHLY_MARKETING" ? "MEDIUM" : "");

    // Validate common required fields
    if (!title || !subject || !type) {
      return next(new ApiError("Title, subject, and type are required", 400));
    }

    let leaveDaysCount = null;
    let leaveStart = null;
    let leaveEnd = null;
    let resolvedDoctorIds = [];
    let resolvedExpenseData = [];
    let resolvedBudget = null;

    text(title, "Title");
    text(subject, "Subject");
    const cleanDescription = text(description, "Description");
    if (cleanDescription.length > 1000) {
      return next(
        new ApiError("Description must not exceed 1000 characters", 400),
      );
    }
    text(urgency, "Urgency");
    if (req.files?.pdfs) await validateAndDetectFiles(req.files.pdfs);
    if (
      doctorIds &&
      (!Array.isArray(doctorIds) ||
        doctorIds.some((id) => typeof id !== "string"))
    )
      throw new ApiError("Invalid doctor selection", 400);
    if (Array.isArray(doctorIds) && doctorIds.length) {
      const count = await prisma.doctor.count({
        where: { id: { in: [...new Set(doctorIds)] } },
      });
      if (count !== new Set(doctorIds).size)
        throw new ApiError("One or more selected doctors no longer exist", 400);
    }

    if (type === "LEAVE") {
      if (
        !req.files ||
        !Array.isArray(req.files.pdfs) ||
        req.files.pdfs.length === 0
      ) {
        return next(new ApiError("Please upload a file", 400));
      }

      if (!leaveStartDate || !leaveEndDate || !leaveType) {
        return next(
          new ApiError(
            "Leave start date, end date, and type are required",
            400,
          ),
        );
      }

      // Date-only validation (end >= start). Past start dates stay allowed.
      const dates = validateLeaveDates(leaveStartDate, leaveEndDate);
      leaveDaysCount = dates.days;
      leaveStart = dates.start;
      leaveEnd = dates.end;

      // No overlap with the user's other pending leave or still-open approved leave.
      await assertNoLeaveOverlap(req.user.id, dates.startKey, dates.endKey);
    } else if (type === "EXPENSE" || type === "MARKETING") {
      if (
        type === "EXPENSE" &&
        (!req.files ||
          !Array.isArray(req.files.pdfs) ||
          req.files.pdfs.length === 0)
      ) {
        return next(new ApiError("Please upload a file", 400));
      }

      if (
        !budget ||
        !doctorIds ||
        !Array.isArray(doctorIds) ||
        doctorIds.length === 0
      ) {
        return next(
          new ApiError("Budget and at least one doctor are required", 400),
        );
      }
      resolvedDoctorIds = [...new Set(doctorIds)];
      resolvedBudget = Math.round(number(budget, "Budget", { min: 0.01 }) * 100) / 100;
    } else if (type === "MONTHLY_MARKETING") {
      if (!doctorIds.length) {
        return next(new ApiError("A target doctor is required", 400));
      }
      const selectedDoctorId = doctorIds[0];
      const [doctor, actor] = await Promise.all([
        prisma.doctor.findUnique({
          where: { id: selectedDoctorId },
          select: {
            id: true,
            isActive: true,
            subRegion: true,
            area: true,
            nameEN: true,
            nameAR: true,
          },
        }),
        prisma.user.findUnique({
          where: { id: req.user.id },
          include: { subRegion: true },
        }),
      ]);

      if (!doctor || !doctor.isActive) {
        return next(new ApiError("Select an active doctor", 400));
      }

      if (
        req.user.role === "MEDICAL_REP" &&
        !matchesMonthlyMarketingTerritory(doctor, actor?.subRegion?.name)
      ) {
        return next(
          new ApiError("Selected doctor is outside your assigned territory", 403),
        );
      }

      resolvedDoctorIds = [selectedDoctorId];
      resolvedBudget =
        Math.round(number(budget, "Amount", { min: 0.01 }) * 100) / 100;
    } else if (type === "SAMPLE") {
      if (
        !sampleData ||
        !Array.isArray(sampleData) ||
        sampleData.length === 0
      ) {
        return next(new ApiError("At least one product is required", 400));
      }
      if (Array.isArray(doctorIds) && doctorIds.length > 0) {
        resolvedDoctorIds = [...new Set(doctorIds)];
      }
      for (const item of sampleData) {
        text(item.productId, "Product");
        number(item.amount, "Sample quantity", { min: 1, integer: true });
      }
      const productsCount = await prisma.products.count({
        where: {
          id: { in: [...new Set(sampleData.map((item) => item.productId))] },
          isArchived: false,
        },
      });
      if (
        productsCount !== new Set(sampleData.map((item) => item.productId)).size
      )
        throw new ApiError(
          "One or more selected products are unavailable",
          400,
        );
    } else if (type === "PERSONAL_EXPENSE") {
      if (
        !req.files ||
        !Array.isArray(req.files.pdfs) ||
        req.files.pdfs.length === 0
      ) {
        return next(new ApiError("Please upload a file", 400));
      }

      let parsedExpenseData = totalExpenseData;
      if (typeof totalExpenseData === "string") {
        try {
          parsedExpenseData = JSON.parse(totalExpenseData);
        } catch {
          return next(new ApiError("Invalid totalExpenseData format", 400));
        }
      }

      if (
        !visitedCity ||
        !visitDaysCount ||
        !totalExpenseAmount ||
        !parsedExpenseData ||
        !Array.isArray(parsedExpenseData) ||
        parsedExpenseData.length === 0
      ) {
        return next(new ApiError("Total expense data is required", 400));
      }

      resolvedExpenseData = parsedExpenseData.map((item) => ({
        name: text(item.name, "Expense name"),
        amount: number(item.amount, "Expense amount", { min: 0.01 }),
      }));
      number(visitDaysCount, "Visit days", { min: 1, integer: true });
    } else {
      return next(new ApiError(`Invalid request type: ${type}`, 400));
    }

    // Validate every field first, then track each upload for reliable failure cleanup.
    for (const [index, file] of (req.files?.pdfs || []).entries()) {
      const result = await uploadDocumentToCloudinary(file.buffer, {
        public_id: `${type}_pdf_${req.user.id}_${Date.now()}_${index}`,
        folder: "folder-files/pdfs",
      });
      pdfs.push({
        name: file.originalname,
        public_id: result.public_id,
        url: result.secure_url,
      });
    }
    const data = await prisma.request.create({
      data: {
        title,
        description: cleanDescription,
        subject,
        type,
        urgency,
        user: { connect: { id: req.user.id } },
        leaveStartDate: type === "LEAVE" ? leaveStart : null,
        leaveEndDate: type === "LEAVE" ? leaveEnd : null,
        leaveDaysCount: type === "LEAVE" ? Number(leaveDaysCount) : null,
        leaveType: type === "LEAVE" ? leaveType : null,
        budget:
          type === "EXPENSE" ||
          type === "MARKETING" ||
          type === "MONTHLY_MARKETING"
            ? resolvedBudget
            : null,
        sampleData: type === "SAMPLE" ? sampleData : [],
        doctors: { connect: resolvedDoctorIds.map((id) => ({ id })) },
        visitDaysCount:
          type === "PERSONAL_EXPENSE" ? Number(visitDaysCount) : null,
        visitedCity: type === "PERSONAL_EXPENSE" ? visitedCity : null,
        totalExpenseAmount:
          type === "PERSONAL_EXPENSE"
            ? resolvedExpenseData.reduce(
                (total, item) => total + item.amount,
                0,
              )
            : null,
        pdfs: pdfs?.length ? { set: pdfs } : [],
        totalExpenseData:
          type === "PERSONAL_EXPENSE" ? resolvedExpenseData : [],
      },
    });

    res.status(201).json({
      status: "success",
      message: "Data created successfully",
      data,
    });
  } catch (error) {
    if (pdfs && pdfs.length > 0) {
      await Promise.allSettled(
        pdfs.map(
          (p) => p.public_id && removeDocumentFromCloudinary(p.public_id),
        ),
      );
    }
    logError(error);
    next(error);
  }
};

const updateRequest = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, response } = req.body;

    const validStatuses = ["APPROVED", "REJECTED"];
    if (!validStatuses.includes(status)) {
      return next(new ApiError("Invalid status value", 400));
    }

    const existingRequest = await prisma.request.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            supervisorId: true,
            managerId: true,
          },
        },
      },
    });

    if (!existingRequest) {
      return next(new ApiError("Request not found", 404));
    }

    // Prevent self-approval
    if (existingRequest.userId === req.user.id) {
      return next(new ApiError("Cannot review your own request", 403));
    }

    // Leave and return requests: only the rep's own manager decides.
    if (MANAGER_ONLY_TYPES.has(existingRequest.type)) {
      if (
        req.user.role !== "MANAGER" ||
        existingRequest.user?.managerId !== req.user.id
      ) {
        return next(
          new ApiError(
            "Only the rep's manager can review leave and return requests",
            403,
          ),
        );
      }
    }

    // Enforce hierarchy scoping
    if (req.user.role === "SUPERVISOR") {
      if (existingRequest.user?.supervisorId !== req.user.id) {
        return next(
          new ApiError(
            "Unauthorized to review requests outside your team",
            403,
          ),
        );
      }
    } else if (req.user.role === "MANAGER") {
      if (existingRequest.user?.managerId !== req.user.id) {
        return next(
          new ApiError(
            "Unauthorized to review requests outside your team",
            403,
          ),
        );
      }
    }

    // Prevent duplicate approval / counter corruption
    if (existingRequest.status !== "PENDING") {
      return next(
        new ApiError(
          `Request has already been ${existingRequest.status.toLowerCase()}`,
          400,
        ),
      );
    }

    const responseDate = new Date();

    const [updatedRequest] = await prisma.$transaction(async (tx) => {
      const claimed = await tx.request.updateMany({
        where: { id, status: "PENDING" },
        data: { status },
      });
      if (claimed.count !== 1)
        throw new ApiError("This request has already been reviewed", 409);
      const updated = await tx.request.update({
        where: { id },
        data: {
          status,
          response: response || null,
          responseDate,
          handledAt: new Date(),
        },
      });

      if (
        status === "APPROVED" &&
        existingRequest.type === RETURN_REQUEST_TYPE
      ) {
        // Same transaction: close the linked leave so the rep becomes ACTIVE.
        const closed = await tx.request.updateMany({
          where: {
            id: existingRequest.leaveRequestId ?? "",
            type: "LEAVE",
            status: "APPROVED",
            returnedAt: null,
          },
          data: {
            returnedAt: new Date(),
            returnedById: req.user.id,
            returnSource: "REQUEST",
          },
        });
        if (closed.count !== 1)
          throw new ApiError(
            "This leave is already closed. The rep is no longer on vacation.",
            409,
            { code: "LEAVE_ALREADY_CLOSED" },
          );
      }

      if (status === "APPROVED" && existingRequest.type === "LEAVE") {
        const daysToIncrement = Number(existingRequest.leaveDaysCount) || 0;
        if (daysToIncrement > 0) {
          await tx.user.update({
            where: { id: existingRequest.userId },
            data: {
              leaveDaysCountTotal: {
                increment: daysToIncrement,
              },
            },
          });
        }
      }

      return [updated];
    });

    res.status(200).json({
      status: "success",
      message: "Data updated successfully",
      data: updatedRequest,
    });
  } catch (error) {
    logError(error);
    next(error);
  }
};

export { getMyRequests, createRequest, updateRequest };
