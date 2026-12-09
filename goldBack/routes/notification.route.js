import express from "express";
import { prisma } from "../config/db.js";
import { guard } from "../middlewares/auth.middleware.js";
import { userScope } from "../utils/validation.js";

const router = express.Router();
router.use(guard);
router.get("/", async (req, res, next) => {
  try {
    const reviewing = req.user.role !== "MEDICAL_REP";
    const prefix =
      req.user.role === "MANAGER"
        ? "/manager"
        : req.user.role === "SUPERVISOR"
          ? "/supervisor"
          : "/rep";
    const [requests, plans, forecasts, appraisals, coachings, reactivations] =
      await Promise.all([
        prisma.request.findMany({
          where: reviewing
            ? {
                status: "PENDING",
                // Leave / return requests are decided by the rep's manager only.
                ...(req.user.role === "SUPERVISOR"
                  ? { type: { notIn: ["LEAVE", "RETURN_FROM_VACATION"] } }
                  : {}),
                user: {
                  AND: [userScope(req.user), { id: { not: req.user.id } }],
                },
              }
            : { userId: req.user.id, status: { not: "PENDING" } },
          include: { user: { select: { name: true } } },
          orderBy: { updatedAt: "desc" },
          take: 20,
        }),
        prisma.plan.findMany({
          where: reviewing
            ? {
                status: "PENDING",
                createdBy: {
                  AND: [userScope(req.user), { id: { not: req.user.id } }],
                },
              }
            : { createdById: req.user.id, status: { not: "PENDING" } },
          orderBy: { updatedAt: "desc" },
          take: 20,
        }),
        prisma.forecast.findMany({
          where: reviewing
            ? { status: "PENDING", rep: userScope(req.user) }
            : { repId: req.user.id, status: { in: ["APPROVED", "REJECTED"] } },
          include: reviewing
            ? { rep: { select: { id: true, name: true } } }
            : undefined,
          orderBy: { updatedAt: "desc" },
          take: 20,
        }),
        // Employee: appraisals waiting for their acknowledgement.
        // Manager: acknowledged appraisals waiting for approval.
        // LEGACY (pre-workflow) appraisals never notify.
        reviewing
          ? req.user.role === "MANAGER"
            ? prisma.appraisal.findMany({
                where: {
                  status: "ACKNOWLEDGED",
                  rep: userScope(req.user),
                },
                include: { rep: { select: { name: true } } },
                orderBy: { acknowledgedAt: "desc" },
                take: 10,
              })
            : []
          : prisma.appraisal.findMany({
              where: { repId: req.user.id, status: "SUBMITTED" },
              orderBy: { appraiserSignedAt: "desc" },
              take: 10,
            }),
        reviewing
          ? []
          : prisma.coachingReport.findMany({
              where: { repId: req.user.id },
              orderBy: { updatedAt: "desc" },
              take: 10,
            }),
        // Rep: a manager ended their vacation early (last 7 days only).
        reviewing
          ? []
          : prisma.request.findMany({
              where: {
                userId: req.user.id,
                type: "LEAVE",
                returnSource: "MANAGER_REACTIVATE",
                returnedAt: { gte: new Date(Date.now() - 7 * 86400000) },
              },
              orderBy: { returnedAt: "desc" },
              take: 5,
            }),
      ]);
    // `stamp` pins id/time to the event (e.g. the submit time) so later edits
    // of the record never produce a new notification.
    const item = (
      kind,
      record,
      title,
      message,
      href,
      type = "file",
      stamp = record.updatedAt,
    ) => ({
      id: `${kind}:${record.id}:${stamp.toISOString()}`,
      title,
      message,
      href,
      type,
      time: stamp.toISOString(),
      unread: true,
    });
    const notifications = [
      ...requests.map((r) =>
        item(
          "request",
          r,
          reviewing
            ? "Request awaiting review"
            : `Request ${r.status.toLowerCase()}`,
          reviewing
            ? `${r.user.name}: ${r.title}`
            : `${r.title}${r.response ? ` — ${r.response}` : ""}`,
          `${prefix}/requests`,
          r.status === "APPROVED"
            ? "success"
            : r.status === "REJECTED"
              ? "alert"
              : "file",
        ),
      ),
      ...plans.map((p) =>
        item(
          "plan",
          p,
          reviewing ? "Plan awaiting review" : `Plan ${p.status.toLowerCase()}`,
          p.title,
          `${prefix}/plan`,
          p.status === "APPROVED" ? "success" : "file",
        ),
      ),
      ...forecasts.map((f) => {
        const forecastLabel =
          f.targetType === "PHARMACY"
            ? "Pharmacy Forecast"
            : "Doctor Forecast";
        return item(
          "forecast",
          f,
          reviewing
            ? `${forecastLabel} awaiting review`
            : `${forecastLabel} ${f.status.toLowerCase()}`,
          reviewing
            ? `${f.rep?.name ? `${f.rep.name}: ` : ""}${forecastLabel} (${f.periodType})`
            : f.supervisorFeedback || `Your ${forecastLabel.toLowerCase()} was ${f.status.toLowerCase()}.`,
          `${prefix}/forecast`,
          f.status === "APPROVED"
            ? "success"
            : f.status === "REJECTED"
              ? "alert"
              : "file",
        );
      }),
      ...appraisals.map((a) =>
        reviewing
          ? item(
              "appraisal-ack",
              a,
              "Appraisal awaiting approval",
              `${a.rep?.name ?? "An employee"} acknowledged their performance appraisal.`,
              `${prefix}/appraisal`,
              "file",
              a.acknowledgedAt ?? a.updatedAt,
            )
          : item(
              "appraisal",
              a,
              "Performance appraisal",
              "Your performance appraisal is available to review.",
              `${prefix}/appraisal`,
              "file",
              a.appraiserSignedAt ?? a.updatedAt,
            ),
      ),
      ...reactivations.map((r) =>
        item(
          "reactivated",
          r,
          "Vacation ended",
          "Your manager reactivated your account. You are active again.",
          `${prefix}/requests`,
          "success",
          r.returnedAt,
        ),
      ),
      ...coachings.map((c) =>
        item(
          "coaching",
          c,
          "Coaching review",
          c.recommendations,
          `${prefix}/coaching`,
        ),
      ),
    ]
      .sort((a, b) => b.time.localeCompare(a.time))
      .slice(0, 50);
    res.json({ status: "success", userId: req.user.id, data: notifications });
  } catch (error) {
    next(error);
  }
});
export default router;
