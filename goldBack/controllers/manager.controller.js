import bcrypt from "bcrypt";
import { prisma } from "../config/db.js";
import { ApiError } from "../utils/apiError.js";
import { validateAndDetectFiles } from "../utils/fileValidator.js";
import {
  uploadDocumentToCloudinary,
  removeDocumentFromCloudinary,
} from "../utils/cloudinary.js";
import { ApiFeatures, paginationResults } from "../utils/apiFeatures.js";
import { date, text, canManageUser, userScope } from "../utils/validation.js";
import {
  ACTIVE_STATUS,
  RETURN_REQUEST_TYPE,
  activeLeaveWhere,
  getVacationStatus,
  getVacationStatusMap,
  getVacationStatsMap,
} from "../utils/vacation.js";
import { logError } from "../utils/logger.js";

// Attach `vacation` to each user (reps only; everyone else is always ACTIVE).
// Status + day counts come from two bulk queries (no per-user queries).
const withVacation = async (users, { withHistory = false } = {}) => {
  const repIds = users.filter((u) => u.role === "MEDICAL_REP").map((u) => u.id);
  const [map, stats] = await Promise.all([
    getVacationStatusMap(repIds),
    getVacationStatsMap(repIds, { withHistory }),
  ]);
  return users.map((u) => ({
    ...u,
    vacation: {
      ...(map.get(u.id) ?? { ...ACTIVE_STATUS }),
      ...(stats.get(u.id) ?? { vacationDaysTaken: 0, currentVacation: null }),
    },
  }));
};

const VACATION_FILTERS = new Set(["all", "active", "on_vacation"]);
const onVacationCondition = () => ({
  role: "MEDICAL_REP",
  requests: { some: activeLeaveWhere() },
});

// Create user
const createUser = async (req, res, next) => {
  let {
    name,
    email,
    password,
    phone,
    dateOfBirth,
    dateOfRecruitment,
    educationBackground,
    role,
    regionIds,
    subRegionId,
    supervisorId,
    iqamaNumber,
    passportNumber,
  } = req.body;

  if (!name || !email || !password) {
    return next(new ApiError("Name, email, and password are required", 400));
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const normalizedRole = String(role).toUpperCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))
    return next(new ApiError("Enter a valid email address", 400));
  if (typeof password !== "string" || password.length < 6)
    return next(
      new ApiError("Password must contain at least 6 characters", 400),
    );

  // find the user by email
  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });
  if (user) {
    return next(
      new ApiError(`User with email: ${normalizedEmail} already exists`, 400),
    );
  }

  // validate role
  const isRoleValid = ["MEDICAL_REP", "SUPERVISOR", "MANAGER"].includes(
    normalizedRole,
  );
  if (!isRoleValid) {
    return next(new ApiError("Invalid role", 400));
  }

  if (["MANAGER", "SUPERVISOR"].includes(normalizedRole) && supervisorId) {
    return next(
      new ApiError(
        "Supervisor ID is not allowed for supervisors and managers",
        400,
      ),
    );
  }

  if (normalizedRole === "SUPERVISOR") {
    regionIds = (Array.isArray(regionIds) ? regionIds : [regionIds]).filter(
      Boolean,
    );
  } else {
    regionIds = undefined;
  }

  if (normalizedRole === "MEDICAL_REP") {
    subRegionId = Array.isArray(subRegionId) ? subRegionId[0] : subRegionId;
  } else {
    subRegionId = undefined;
  }

  name = text(name, "Name");
  dateOfBirth = date(dateOfBirth, "Date of birth");
  if (dateOfRecruitment)
    dateOfRecruitment = date(dateOfRecruitment, "Date of recruitment");
  if (supervisorId) {
    const supervisor = await prisma.user.findUnique({
      where: { id: supervisorId },
    });
    if (
      supervisor?.role !== "SUPERVISOR" ||
      supervisor.managerId !== req.user.id
    )
      return next(new ApiError("Select a supervisor from your team", 400));
  }
  if (
    subRegionId &&
    !(await prisma.subRegion.findUnique({ where: { id: subRegionId } }))
  )
    return next(new ApiError("Select a valid territory", 400));
  if (
    regionIds?.length &&
    (await prisma.region.count({ where: { id: { in: regionIds } } })) !==
      new Set(regionIds).size
  )
    return next(new ApiError("Select valid regions", 400));
  const uploadedAssets = [];
  const cleanup = async () => {
    await Promise.allSettled(
      uploadedAssets.map((id) => removeDocumentFromCloudinary(id)),
    );
  };
  let resumeFiles = [];
  let certificatesFiles = [];

  if (req.files) {
    resumeFiles = await validateAndDetectFiles(req.files.resume || []);
    certificatesFiles = await validateAndDetectFiles(
      req.files.certificates || [],
    );
  }

  let resume = {};
  let certificates = [];

  try {
    if (resumeFiles.length > 0) {
      const resumeFile = resumeFiles[0];

      const result = await uploadDocumentToCloudinary(resumeFile.buffer, {
        public_id: `file_${resumeFile.originalname}_${Date.now()}`,
        folder: `folder-files/resumes`,
      });

      uploadedAssets.push(result.public_id);
      resume = {
        public_id: result.public_id,
        url: result.secure_url,
      };
    }

    if (certificatesFiles.length > 0) {
      for (const file of certificatesFiles) {
        const result2 = await uploadDocumentToCloudinary(file.buffer, {
          public_id: `file_${file.originalname}_${Date.now()}`,
          folder: `folder-files/certificates`,
        });

        uploadedAssets.push(result2.public_id);
        certificates.push({
          public_id: result2.public_id,
          url: result2.secure_url,
        });
      }
    }
  } catch (error) {
    await cleanup();
    return next(
      new ApiError("Could not upload documents. Please try again.", 502),
    );
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  if (supervisorId) {
    const supervisor = await prisma.user.findUnique({
      where: { id: supervisorId },
    });
    if (
      supervisor?.role !== "SUPERVISOR" ||
      supervisor.managerId !== req.user.id
    ) {
      return next(new ApiError("Select a supervisor from your team", 400));
    }
  }

  let newUser;
  try {
    newUser = await prisma.user.create({
      data: {
        name: text(name, "Name"),
        email: normalizedEmail,
        password: hashedPassword,
        phone,
        role: normalizedRole,
        manager: { connect: { id: req.user.id } },
        ...(supervisorId
          ? { supervisor: { connect: { id: supervisorId } } }
          : {}),
        dateOfBirth: date(dateOfBirth, "Date of birth"),
        dateOfRecruitment: dateOfRecruitment
          ? date(dateOfRecruitment, "Date of recruitment")
          : new Date(),
        educationBackground,
        iqamaNumber,
        passportNumber,
        ...(regionIds?.length
          ? { regions: { connect: regionIds.map((id) => ({ id })) } }
          : {}),
        ...(subRegionId ? { subRegion: { connect: { id: subRegionId } } } : {}),
        ...(Object.keys(resume).length ? { resume } : {}),
        ...(certificates.length ? { certificates: { set: certificates } } : {}),
      },
    });
  } catch (error) {
    await cleanup();
    return next(error);
  }
  const { password: _password, ...safeUser } = newUser;

  res.status(201).json({
    status: "success",
    message: "User created successfully",
    data: safeUser,
  });
};

// Get all users
const getAllUsers = async (req, res, next) => {
  try {
    if (req.query?.id) {
      const user = await prisma.user.findUnique({
        where: { id: req.query.id, AND: userScope(req.user) },
        include: {
          supervisor: { select: { id: true, name: true } },
          manager: { select: { id: true, name: true } },
          subRegion: {
            select: {
              id: true,
              name: true,
              region: { select: { id: true, name: true } },
            },
          },
          appraisalsForRep: { select: { id: true } },
        },
      });

      if (!user) {
        return next(new ApiError("User not found", 404));
      }

      return res.status(200).json({
        status: "success",
        message: "User fetched successfully",
        data: await withVacation([user]),
      });
    }

    // `status` (all | active | on_vacation) is a vacation filter, not a User field.
    const { status: vacationFilter = "all", ...listQuery } = req.query;
    if (!VACATION_FILTERS.has(vacationFilter))
      return next(new ApiError("Invalid status filter", 400));
    const apiFeatures = new ApiFeatures(listQuery, "User");
    const { queryObj, pagination } = apiFeatures.applyFeatures(listQuery);
    const scopeWhere = { ...queryObj.where, AND: [userScope(req.user)] };
    const whereClause = {
      ...scopeWhere,
      AND: [
        ...scopeWhere.AND,
        ...(vacationFilter === "on_vacation"
          ? [onVacationCondition()]
          : vacationFilter === "active"
            ? [{ NOT: onVacationCondition() }]
            : []),
      ],
    };

    const totalDocuments = await prisma.user.count({ where: whereClause });
    // Counts ignore the status filter so the filter chips always show real totals.
    const [onVacationCount, scopeCount] = await Promise.all([
      prisma.user.count({
        where: { ...scopeWhere, AND: [...scopeWhere.AND, onVacationCondition()] },
      }),
      prisma.user.count({ where: scopeWhere }),
    ]);

    const users = await prisma.user.findMany({
      where: whereClause,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        dateOfBirth: true,
        dateOfRecruitment: true,
        department: true,
        location: true,
        bio: true,
        educationBackground: true,
        iqamaNumber: true,
        passportNumber: true,
        resume: true,
        certificates: true,
        lastLogin: true,
        isActive: true,
        profileImage: true,

        leaveStartDate: true,
        leaveEndDate: true,
        leaveDaysCountTotal: true,

        regions: { select: { id: true, name: true } },
        subRegion: {
          select: {
            id: true,
            name: true,
            region: { select: { id: true, name: true } },
          },
        },

        supervisor: { select: { id: true, name: true } },
        manager: { select: { id: true, name: true } },

        createdAt: true,
        updatedAt: true,
      },
      orderBy: queryObj.orderBy || { createdAt: "desc" },
      take: queryObj.take,
      skip: queryObj.skip,
    });

    const paginationData = paginationResults(pagination, totalDocuments);

    res.status(200).json({
      status: "success",
      message: "Users fetched successfully",
      results: totalDocuments,
      pagination: paginationData,
      vacationCounts: {
        all: scopeCount,
        active: scopeCount - onVacationCount,
        onVacation: onVacationCount,
      },
      data: await withVacation(users, { withHistory: true }),
    });
  } catch (error) {
    logError(error);
    next(error);
  }
};

// Get user details
const getUserDetails = async (req, res, next) => {
  try {
    const id = req.params?.id || req.query?.id;

    if (!id) {
      return next(new ApiError("User ID is required", 400));
    }

    // 1. Fetch User with all necessary relations in one go
    const user = await prisma.user.findUnique({
      where: { id, AND: userScope(req.user) },
      include: {
        supervisor: { select: { id: true, name: true } },
        manager: { select: { id: true, name: true } },
        subRegion: {
          select: {
            id: true,
            name: true,
            region: { select: { id: true, name: true } },
          },
        },
        appraisalsForRep: { select: { id: true } }, // Fetching these directly via relation
      },
    });

    if (!user) {
      return next(new ApiError("User not found", 404));
    }

    // 2. Parallelize independent queries for speed
    const [totalVisits, subRegionSales] = await Promise.all([
      // Count completed visits
      prisma.visit.count({
        where: { userId: id, status: "COMPLETED" },
      }),

      // Aggregate sales for the subregion directly in the DB
      // Note: This assumes 'customer' in Sales matches 'name' in Pharmacy
      prisma.sales.aggregate({
        _sum: {
          untaxedTotal: true,
        },
        where: {
          customer: {
            in: await prisma.pharmacy
              .findMany({
                where: { subRegion: user.subRegion?.name },
                select: { name: true },
              })
              .then((pharms) => pharms.map((p) => p.name)),
          },
        },
      }),
    ]);

    // 3. Calculate Years of Experience
    const yearsOfExperience = user.createdAt
      ? new Date().getFullYear() - new Date(user.createdAt).getFullYear()
      : 0;

    const totalSales = subRegionSales._sum.untaxedTotal || 0;

    res.status(200).json({
      status: "success",
      message: "User fetched successfully",
      data: {
        yearsOfExperience,
        lastLogin: user.lastLogin,
        joinDate: user.createdAt,
        reportsTo: user.supervisor,
        totalVisits,
        appraisalsForRep: user.appraisalsForRep,
        totalSales,
        user,
      },
    });
  } catch (error) {
    next(error);
  }
};

// Update one user by id
const updateOneUserById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const exists = await prisma.user.findUnique({
      where: { id },
    });
    if (!exists) {
      return next(new ApiError("User not found", 404));
    }

    if (!canManageUser(req.user, exists))
      return next(new ApiError("You can only edit your team", 403));
    const allowedFields = [
      "name",
      "email",
      "phone",
      "role",
      "isActive",
      "supervisorId",
      "subRegionId",
      "dateOfBirth",
      "dateOfRecruitment",
      "department",
      "location",
      "bio",
      "educationBackground",
      "iqamaNumber",
      "passportNumber",
      "newPassword",
    ];
    if (Object.keys(req.body).some((key) => !allowedFields.includes(key)))
      return next(new ApiError("Unsupported member field", 400));
    if (
      req.body.role !== undefined &&
      !["MEDICAL_REP", "SUPERVISOR", "MANAGER"].includes(req.body.role)
    )
      return next(new ApiError("Invalid role", 400));
    if (
      req.body.isActive !== undefined &&
      typeof req.body.isActive !== "boolean"
    )
      return next(new ApiError("isActive must be a boolean", 400));
    if (
      id === req.user.id &&
      (req.body.isActive === false ||
        (req.body.role && req.body.role !== "MANAGER"))
    )
      return next(
        new ApiError("You cannot disable or demote your own account", 400),
      );
    for (const field of ["name", "email"])
      if (req.body[field] !== undefined)
        req.body[field] = text(req.body[field], field);
    if (req.body.email) req.body.email = req.body.email.toLowerCase();
    for (const field of ["dateOfBirth", "dateOfRecruitment"])
      if (req.body[field] !== undefined)
        req.body[field] = date(req.body[field], field);
    if (req.body.supervisorId) {
      const supervisor = await prisma.user.findUnique({
        where: { id: req.body.supervisorId },
      });
      if (
        supervisor?.role !== "SUPERVISOR" ||
        supervisor.managerId !== req.user.id
      )
        return next(new ApiError("Select a supervisor from your team", 400));
    }

    if (req.body?.newPassword) {
      if (await bcrypt.compare(req?.body?.newPassword, exists?.password)) {
        return next(
          new ApiError(
            "New password cannot be the same as the current password",
            400,
          ),
        );
      }

      const hashedPassword = await bcrypt.hash(req.body?.newPassword, 10);
      req.body.password = hashedPassword;
      delete req.body.newPassword;
    }

    const user = await prisma.user.update({
      where: { id },
      data: req.body,
    });

    let userData = { ...user };
    delete userData.password;

    res.status(200).json({
      status: "success",
      message: "User updated successfully",
      data: userData,
    });
  } catch (error) {
    logError(error);
    next(new ApiError(`Update User Error`, 500));
  }
};

// Delete one user by id
const deleteOneUserById = async (req, res, next) => {
  const { id } = req.params;
  if (id === req.user.id)
    return next(new ApiError("You cannot delete your own account", 400));
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return next(new ApiError("User not found", 404));
  if (!canManageUser(req.user, user))
    return next(new ApiError("You can only delete your team members", 403));

  await prisma.user.delete({
    where: { id },
  });

  res
    .status(200)
    .json({ status: "success", message: "User deleted successfully" });
};

const getManagerTeam = async (req, res, next) => {
  let filter = { isActive: true };
  try {
    const apiFeatures = new ApiFeatures(req.query, "User");
    const { queryObj, pagination } = apiFeatures.applyFeatures(req.query);

    if (
      req.query?.role &&
      ["MEDICAL_REP", "SUPERVISOR"].includes(req.query?.role)
    ) {
      filter.role = req.query?.role;
    }

    const whereClause = {
      ...queryObj.where,
      ...filter,
      managerId: req.user.id,
    };

    const totalDocuments = await prisma.user.count({ where: whereClause });

    const team = await prisma.user.findMany({
      where: whereClause,
      include: {
        subRegion: { include: { region: true } },
        regions: true,
        supervisor: { select: { id: true, name: true } },
        manager: { select: { id: true, name: true } },
      },
      orderBy: queryObj.orderBy || { createdAt: "desc" },
      take: queryObj.take,
      skip: queryObj.skip,
    });

    let supervisorsCount = 0;
    let repsCount = 0;
    team.forEach((user) => {
      if (user.role === "SUPERVISOR") {
        supervisorsCount += 1;
      } else if (user.role === "MEDICAL_REP") {
        repsCount += 1;
      }
    });

    const paginationData = paginationResults(pagination, totalDocuments);

    res.status(200).json({
      status: "success",
      message: "Data fetched successfully",
      results: totalDocuments,
      pagination: paginationData,
      supervisorsCount,
      repsCount,
      data: await withVacation(team),
    });
  } catch (err) {
    logError(err);
    return next(err);
  }
};

const getTeamRequests = async (req, res, next) => {
  try {
    let role = "MEDICAL_REP";

    if (
      req?.query?.role &&
      ["MEDICAL_REP", "SUPERVISOR"].includes(req?.query?.role)
    ) {
      role = req?.query?.role;
    }

    const apiFeatures = new ApiFeatures(
      { ...req.query, role: undefined },
      "Request",
    );
    const { queryObj, pagination } = apiFeatures.applyFeatures(req?.query);

    const users = await prisma.user.findMany({
      where: { managerId: req?.user?.id, role },
      select: { id: true },
    });

    if (users.length === 0) {
      return res.status(200).json({
        status: "success",
        message: "No requests found",
        results: 0,
        pagination: paginationResults(pagination, 0),
        data: [],
      });
    }

    const whereClause = {
      ...queryObj?.where,
      userId: { in: users.map((rep) => rep.id) },
    };

    const totalDocuments = await prisma.request.count({ where: whereClause });

    const data = await prisma.request.findMany({
      where: whereClause,
      include: {
        user: { select: { id: true, name: true } },
        doctors: true,
        leaveRequest: {
          select: {
            id: true,
            leaveStartDate: true,
            leaveEndDate: true,
            leaveType: true,
            leaveDaysCount: true,
            returnedAt: true,
          },
        },
      },
      orderBy: queryObj?.orderBy || { createdAt: "desc" },
      take: queryObj?.take,
      skip: queryObj?.skip,
    });

    const paginationData = paginationResults(pagination, totalDocuments);

    res.status(200).json({
      status: "success",
      message: "Data fetched successfully",
      results: totalDocuments,
      pagination: paginationData,
      data,
    });
  } catch (error) {
    logError(error);
    next(error);
  }
};

// Manager-only: end a rep's vacation early (rep must currently be on vacation).
const reactivateRep = async (req, res, next) => {
  try {
    const rep = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: { id: true, name: true, role: true, managerId: true },
    });
    if (!rep) return next(new ApiError("User not found", 404));
    if (rep.role !== "MEDICAL_REP" || rep.managerId !== req.user.id)
      return next(
        new ApiError("You can only reactivate reps under your management", 403),
      );

    const now = new Date();
    const result = await prisma.$transaction(async (tx) => {
      const closed = await tx.request.updateMany({
        where: { ...activeLeaveWhere(now), userId: rep.id },
        data: {
          returnedAt: now,
          returnedById: req.user.id,
          returnSource: "MANAGER_REACTIVATE",
        },
      });
      if (closed.count === 0)
        throw new ApiError("This rep is not on vacation", 400, {
          code: "NOT_ON_VACATION",
        });
      // A pending return request is now moot: close it so it is not left dangling.
      await tx.request.updateMany({
        where: {
          userId: rep.id,
          type: RETURN_REQUEST_TYPE,
          status: "PENDING",
        },
        data: {
          status: "APPROVED",
          response: "Closed: reactivated by manager",
          responseDate: now,
          handledAt: now,
        },
      });
      return closed.count;
    });

    res.status(200).json({
      status: "success",
      message: `${rep.name} is active again`,
      data: {
        id: rep.id,
        closedLeaves: result,
        vacation: await getVacationStatus(rep.id),
      },
    });
  } catch (error) {
    next(error);
  }
};

export {
  reactivateRep,
  createUser,
  getAllUsers,
  getUserDetails,
  updateOneUserById,
  deleteOneUserById,
  getManagerTeam,
  getTeamRequests,
};
