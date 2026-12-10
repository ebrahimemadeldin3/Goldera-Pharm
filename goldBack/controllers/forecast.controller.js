import { prisma } from "../config/db.js";
import { ApiError } from "../utils/apiError.js";
import { ApiFeatures, paginationResults } from "../utils/apiFeatures.js";
import {
  date,
  number,
  userScope,
  canManageUser,
  normalizeForecastPeriodType,
} from "../utils/validation.js";
import { computeForecastCardSummary } from "../utils/forecast-summary.js";
import { logError } from "../utils/logger.js";

const normalizeTerritory = (value) =>
  String(value || "")
    .trim()
    .toLowerCase();

const createForecast = async (req, res, next) => {
  const {
    periodType,
    periodDate,
    productForecasts,
    notes,
    status,
    targetType: rawTargetType,
  } = req.body;

  try {
    const normalizedPeriodType = normalizeForecastPeriodType(periodType);
    const targetType = rawTargetType
      ? String(rawTargetType).trim().toUpperCase()
      : "DOCTOR";
    if (!["DOCTOR", "PHARMACY"].includes(targetType)) {
      return next(new ApiError("Invalid forecast target type", 400));
    }

    if (status && !["DRAFT", "PENDING"].includes(String(status).toUpperCase()))
      return next(
        new ApiError("Forecasts must be submitted for approval", 400),
      );
    if (!Array.isArray(productForecasts) || !productForecasts.length)
      return next(new ApiError("Add at least one product forecast", 400));
    for (const item of productForecasts)
      number(item.productUnits ?? item.quantity, "Forecast units", {
        min: 1,
        integer: true,
      });
    const productIds = [
      ...new Set(
        productForecasts.map((item) => item.productId).filter(Boolean),
      ),
    ];
    const productNames = [
      ...new Set(
        productForecasts
          .filter((item) => !item.productId)
          .map((item) => item.productName)
          .filter(Boolean),
      ),
    ];
    if (!productIds.length && !productNames.length) {
      return next(
        new ApiError("Each forecast row must include a product", 400),
      );
    }
    const activeProducts = await prisma.products.findMany({
      where: {
        isArchived: false,
        OR: [
          ...(productIds.length ? [{ id: { in: productIds } }] : []),
          ...(productNames.length ? [{ name: { in: productNames } }] : []),
        ],
      },
      select: { id: true, name: true },
    });
    const activeProductIds = new Set(
      activeProducts.map((product) => product.id),
    );
    const activeProductNames = new Set(
      activeProducts.map((product) => product.name),
    );
    if (
      productIds.some((productId) => !activeProductIds.has(productId)) ||
      productNames.some((productName) => !activeProductNames.has(productName))
    ) {
      return next(
        new ApiError("One or more selected products are unavailable", 400),
      );
    }

    let pharmacyById = new Map();
    if (targetType === "PHARMACY") {
      const pharmacyIds = [
        ...new Set(
          productForecasts
            .map((item) => item.pharmacyId || item.targetId)
            .filter(Boolean),
        ),
      ];
      if (!pharmacyIds.length || productForecasts.some((i) => !(i.pharmacyId || i.targetId))) {
        return next(
          new ApiError("Each pharmacy forecast row must include a valid pharmacy", 400),
        );
      }

      const [repUser, pharmacies] = await Promise.all([
        prisma.user.findUnique({
          where: { id: req.user.id },
          include: { subRegion: true },
        }),
        prisma.pharmacy.findMany({
          where: { id: { in: pharmacyIds } },
          select: {
            id: true,
            name: true,
            city: true,
            region: true,
            subRegion: true,
          },
        }),
      ]);

      if (pharmacies.length !== pharmacyIds.length) {
        return next(
          new ApiError("One or more selected pharmacies no longer exist", 400),
        );
      }

      const repSubRegion = normalizeTerritory(repUser?.subRegion?.name);
      if (repSubRegion) {
        const outOfTerritory = pharmacies.find(
          (p) => normalizeTerritory(p.subRegion) !== repSubRegion,
        );
        if (outOfTerritory) {
          return next(
            new ApiError(
              "Selected pharmacy is outside your assigned territory",
              403,
            ),
          );
        }
      }

      pharmacyById = new Map(pharmacies.map((p) => [p.id, p]));
    }

    const forecast = await prisma.forecast.create({
      data: {
        targetType,
        periodType: normalizedPeriodType,
        periodDate: date(periodDate, "Forecast period"),
        productForecasts: productForecasts.map((item) => {
          const resolvedProductId =
            item.productId ||
            activeProducts.find((product) => product.name === item.productName)
              ?.id;
          if (targetType === "PHARMACY") {
            const pId = item.pharmacyId || item.targetId;
            const pharmacy = pharmacyById.get(pId);
            const pharmacyName = pharmacy?.name || item.pharmacyName || item.targetName || "Unassigned pharmacy";
            return {
              ...item,
              productId: resolvedProductId,
              productUnits: Number(item.productUnits ?? item.quantity),
              targetType: "PHARMACY",
              targetId: pId,
              targetName: pharmacyName,
              pharmacyId: pId,
              pharmacyName,
              city: pharmacy?.city || item.city || "",
              subRegion: pharmacy?.subRegion || item.subRegion || "",
              doctorName: pharmacyName,
            };
          }
          return {
            ...item,
            productId: resolvedProductId,
            productUnits: Number(item.productUnits ?? item.quantity),
            targetType: "DOCTOR",
            targetId: item.doctorId || item.targetId || undefined,
            targetName: item.doctorName || item.targetName || "Unassigned doctor",
            doctorName: item.doctorName || item.targetName || "Unassigned doctor",
          };
        }),
        notes,
        status: status ? String(status).toUpperCase() : "PENDING",
        isApproved: false,
        repId: req.user.id,
      },
    });

    res.status(201).json({
      status: "success",
      message: "Data created successfully",
      data: forecast,
    });
  } catch (err) {
    logError(err);
    return next(err);
  }
};

const getForecasts = async (req, res, next) => {
  try {
    const apiFeatures = new ApiFeatures(req.query, "forecast");
    const { queryObj, pagination } = apiFeatures.applyFeatures(req.query);

    const whereClause = {
      ...queryObj.where,
      repId: req.user.id,
    };

    const totalDocuments = await prisma.forecast.count({ where: whereClause });

    const forecasts = await prisma.forecast.findMany({
      where: whereClause,
      include: {
        rep: {
          select: {
            id: true,
            name: true,
            email: true,
            location: true,
            subRegion: {
              select: {
                id: true,
                name: true,
                region: { select: { name: true } },
              },
            },
            manager: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: queryObj.orderBy || { createdAt: "desc" },
      take: queryObj.take,
      skip: queryObj.skip,
    });

    // Batched lookups (zero N+1) for product prices & previous comparable forecasts
    const productIds = new Set();
    const productNames = new Set();
    const repIds = new Set();
    for (const f of forecasts) {
      repIds.add(f.repId);
      for (const row of f.productForecasts || []) {
        if (row.productId) productIds.add(row.productId);
        if (row.productName) productNames.add(String(row.productName));
      }
    }

    const [products, historicalForecasts] = await Promise.all([
      productIds.size || productNames.size
        ? prisma.products.findMany({
            where: {
              OR: [
                ...(productIds.size ? [{ id: { in: [...productIds] } }] : []),
                ...(productNames.size ? [{ name: { in: [...productNames] } }] : []),
              ],
            },
            select: { id: true, name: true, salesPrice: true },
          })
        : [],
      repIds.size
        ? prisma.forecast.findMany({
            where: { repId: { in: [...repIds] } },
            select: {
              id: true,
              repId: true,
              targetType: true,
              periodType: true,
              periodDate: true,
              productForecasts: true,
            },
            orderBy: { periodDate: "desc" },
          })
        : [],
    ]);

    const priceByProductId = new Map();
    const priceByProductName = new Map();
    for (const p of products) {
      priceByProductId.set(p.id, p.salesPrice);
      priceByProductName.set(String(p.name).toLowerCase(), p.salesPrice);
    }

    const enrichedForecasts = forecasts.map((f) => {
      const fTime = new Date(f.periodDate).getTime();
      const previousForecast = historicalForecasts.find(
        (h) =>
          h.id !== f.id &&
          h.repId === f.repId &&
          h.targetType === f.targetType &&
          h.periodType === f.periodType &&
          new Date(h.periodDate).getTime() < fTime,
      );

      return {
        ...f,
        summary: computeForecastCardSummary(f, {
          priceByProductId,
          priceByProductName,
          previousForecast: previousForecast || null,
        }),
      };
    });

    const paginationData = paginationResults(pagination, totalDocuments);

    res.status(200).json({
      status: "success",
      message: "Data fetched successfully",
      results: totalDocuments,
      pagination: paginationData,
      data: enrichedForecasts,
    });
  } catch (err) {
    logError(err);
    return next(err);
  }
};

const getForecastById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const forecast = await prisma.forecast.findUnique({
      where: { id, rep: userScope(req.user) },
      include: { rep: { select: { id: true, name: true, email: true } } },
    });

    if (!forecast) {
      return next(new ApiError("Forecast not found", 404));
    }

    res.status(200).json({
      status: "success",
      data: forecast,
    });
  } catch (error) {
    next(error);
  }
};

const getAllForecasts = async (req, res, next) => {
  try {
    const apiFeatures = new ApiFeatures(req.query, "forecast");
    const { queryObj, pagination } = apiFeatures.applyFeatures(req.query);
    const whereClause = { ...queryObj.where, rep: userScope(req.user) };

    const totalDocuments = await prisma.forecast.count({ where: whereClause });

    const forecasts = await prisma.forecast.findMany({
      where: whereClause,
      include: {
        rep: {
          select: {
            id: true,
            name: true,
            email: true,
            location: true,
            subRegion: {
              select: {
                id: true,
                name: true,
                region: { select: { name: true } },
              },
            },
            manager: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: queryObj.orderBy || { createdAt: "desc" },
      take: queryObj.take,
      skip: queryObj.skip,
    });

    // Batched lookups (zero N+1) for product prices & previous comparable forecasts
    const productIds = new Set();
    const productNames = new Set();
    const repIds = new Set();
    for (const f of forecasts) {
      repIds.add(f.repId);
      for (const row of f.productForecasts || []) {
        if (row.productId) productIds.add(row.productId);
        if (row.productName) productNames.add(String(row.productName));
      }
    }

    const [products, historicalForecasts] = await Promise.all([
      productIds.size || productNames.size
        ? prisma.products.findMany({
            where: {
              OR: [
                ...(productIds.size ? [{ id: { in: [...productIds] } }] : []),
                ...(productNames.size ? [{ name: { in: [...productNames] } }] : []),
              ],
            },
            select: { id: true, name: true, salesPrice: true },
          })
        : [],
      repIds.size
        ? prisma.forecast.findMany({
            where: { repId: { in: [...repIds] } },
            select: {
              id: true,
              repId: true,
              targetType: true,
              periodType: true,
              periodDate: true,
              productForecasts: true,
            },
            orderBy: { periodDate: "desc" },
          })
        : [],
    ]);

    const priceByProductId = new Map();
    const priceByProductName = new Map();
    for (const p of products) {
      priceByProductId.set(p.id, p.salesPrice);
      priceByProductName.set(String(p.name).toLowerCase(), p.salesPrice);
    }

    const enrichedForecasts = forecasts.map((f) => {
      const fTime = new Date(f.periodDate).getTime();
      const previousForecast = historicalForecasts.find(
        (h) =>
          h.id !== f.id &&
          h.repId === f.repId &&
          h.targetType === f.targetType &&
          h.periodType === f.periodType &&
          new Date(h.periodDate).getTime() < fTime,
      );

      return {
        ...f,
        summary: computeForecastCardSummary(f, {
          priceByProductId,
          priceByProductName,
          previousForecast: previousForecast || null,
        }),
      };
    });

    const paginationData = paginationResults(pagination, totalDocuments);

    res.status(200).json({
      status: "success",
      message: "Data fetched successfully",
      results: totalDocuments,
      pagination: paginationData,
      data: enrichedForecasts,
    });
  } catch (err) {
    logError(err);
    return next(err);
  }
};

const updateForecast = async (req, res, next) => {
  const { id } = req.params;
  const {
    isApproved,
    status,
    supervisorFeedback,
    notes,
    periodDate,
    productForecasts,
  } = req.body;
  try {
    const existing = await prisma.forecast.findUnique({
      where: { id },
      include: { rep: true },
    });
    if (!existing) return next(new ApiError("Forecast not found", 404));
    if (
      !canManageUser(req.user, existing.rep) ||
      existing.repId === req.user.id
    )
      return next(
        new ApiError("You can only review forecasts from your team", 403),
      );
    const nextStatus =
      status !== undefined
        ? String(status).toUpperCase()
        : isApproved === true
          ? "APPROVED"
          : isApproved === false
            ? "REJECTED"
            : existing.status;
    if (!["APPROVED", "REJECTED", "PENDING", "DRAFT"].includes(nextStatus))
      return next(new ApiError("Invalid forecast status", 400));
    if (productForecasts !== undefined) {
      return next(
        new ApiError("Forecast product rows cannot be changed here", 400),
      );
    }
    const forecast = await prisma.forecast.update({
      where: { id },
      data: {
        status: nextStatus,
        isApproved: nextStatus === "APPROVED",
        ...(supervisorFeedback !== undefined ? { supervisorFeedback } : {}),
        ...(notes !== undefined ? { notes } : {}),
        ...(periodDate !== undefined
          ? { periodDate: new Date(periodDate) }
          : {}),
      },
    });
    res.status(200).json({
      status: "success",
      message: "Data updated successfully",
      data: forecast,
    });
  } catch (err) {
    logError(err);
    return next(err);
  }
};

export {
  createForecast,
  getForecasts,
  getForecastById,
  updateForecast,
  getAllForecasts,
};
