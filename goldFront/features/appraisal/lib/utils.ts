import {
  formatSaudiDateDisplay,
  getInitials,
  getSaudiDateParts,
  parseDateValue,
} from "@/lib/utils";
import { bandForScore } from "./bands";
import { APPRAISAL_CRITERIA } from "./catalog";
import type { AppraisalApiResponse, Review } from "./types";

function overallOf(appraisal: AppraisalApiResponse, values: number[]) {
  if (typeof appraisal.overallScore === "number") {
    return {
      overallScore: appraisal.overallScore,
      totalPoints: appraisal.totalPoints ?? values.reduce((a, b) => a + b, 0),
      criteriaCount: appraisal.criteriaCount ?? values.length,
    };
  }
  // Legacy rows without a stored result: exact average of the 18 scores.
  const totalPoints = values.reduce((a, b) => a + b, 0);
  return {
    overallScore: values.length ? totalPoints / values.length : 0,
    totalPoints,
    criteriaCount: values.length,
  };
}

function dateOrNull(value?: string | null) {
  return value ? value : null;
}

export function mapAppraisalToReview(appraisal: AppraisalApiResponse): Review {
  const criteria = APPRAISAL_CRITERIA.map((criterion) => {
    const value = Number(
      (appraisal as unknown as Record<string, number | null | undefined>)[
        criterion.key
      ] ?? 0,
    );
    return {
      key: criterion.key,
      label: criterion.label,
      categoryId: criterion.categoryId,
      value,
      band: bandForScore(value).code,
      comment: appraisal.criterionComments?.[criterion.key]?.trim() || undefined,
    };
  });
  const overall = overallOf(
    appraisal,
    criteria.map((criterion) => criterion.value),
  );

  const periodDate = parseDateValue(appraisal.period);
  const { year, month } = getSaudiDateParts(periodDate);
  const quarter =
    appraisal.quarter ?? `Q${Math.ceil(Number(month) / 3)} ${year}`;

  const status = appraisal.status ?? "LEGACY";

  return {
    id: appraisal.id,
    repId: appraisal.repId,
    managerId: appraisal.managerId,
    name: appraisal.rep?.name || "Unknown",
    initials: getInitials(appraisal.rep?.name || "Unknown"),
    role: appraisal.rep?.role === "SUPERVISOR" ? "Supervisor" : "Medical Rep",
    email: appraisal.rep?.email || "N/A",
    department: appraisal.rep?.department || undefined,
    location: appraisal.rep?.location || undefined,
    period: quarter,
    statusBadge: bandForScore(overall.overallScore).code,
    lastReview: formatSaudiDateDisplay(new Date(appraisal.createdAt)),
    overallCurrent: overall.overallScore,
    totalPoints: overall.totalPoints,
    criteriaCount: overall.criteriaCount,
    kpis: criteria.map((criterion) => ({
      label: criterion.label,
      value: criterion.value,
    })),
    criteria,
    feedbackComments: appraisal.feedbackComments || undefined,
    managerName: appraisal.manager?.name || "Manager",
    status,
    // Legacy rows keep their old boolean; the workflow drives new ones.
    acknowledged:
      status === "LEGACY"
        ? Boolean(appraisal.acknowledged ?? appraisal.acknowledgedAt)
        : status === "ACKNOWLEDGED" || status === "APPROVED",
    acknowledgedAt: appraisal.acknowledgedAt ?? null,
    appraiserSignedAt: appraisal.appraiserSignedAt ?? null,
    approvedAt: appraisal.approvedAt ?? null,
    approvedByName: appraisal.approvedBy?.name ?? null,
    // One field: the backend sends employeeComment (= acknowledgementComment).
    employeeComment:
      appraisal.employeeComment ?? appraisal.acknowledgementComment ?? null,
    header: {
      grade: appraisal.employeeGrade || undefined,
      directManager: appraisal.directManagerName || undefined,
      line: appraisal.employeeLine || undefined,
      region: appraisal.employeeRegion || undefined,
      employmentDate: dateOrNull(appraisal.employmentDate),
      currentPositionDate: dateOrNull(appraisal.currentPositionDate),
    },
    achievements: appraisal.achievements || undefined,
    additionalActivities: appraisal.additionalActivities || undefined,
    futureGoals: appraisal.futureGoals || undefined,
    potentiality: {
      otherPositions: appraisal.potentialForOtherPositions ?? null,
      period: appraisal.potentialPeriod ?? null,
      careerDevelopment: appraisal.careerDevelopment ?? [],
      careerDevelopmentOther: appraisal.careerDevelopmentOther ?? null,
      proposedGrade: appraisal.proposedGrade ?? null,
    },
  };
}

/** Quarter filter value ("2026-Q4") from a review-list period option. */
export type PeriodFilter = { quarter?: string; year?: string };

export function periodToFilter(period: string, now = new Date()): PeriodFilter {
  if (!period || period === "all") return {};
  const { year, month } = getSaudiDateParts(now);
  const currentYear = Number(year);
  const currentQuarter = Math.ceil(Number(month) / 3);
  if (period === "current-quarter")
    return { quarter: `${currentYear}-Q${currentQuarter}` };
  if (period === "previous-quarter") {
    return currentQuarter === 1
      ? { quarter: `${currentYear - 1}-Q4` }
      : { quarter: `${currentYear}-Q${currentQuarter - 1}` };
  }
  if (period === "current-year") return { year: String(currentYear) };
  if (period === "previous-year") return { year: String(currentYear - 1) };
  const match = /^Q([1-4]) (\d{4})$/.exec(period);
  return match ? { quarter: `${match[2]}-Q${match[1]}` } : {};
}

/** Quarters a new appraisal can be created for: current back to Q1 of last year. */
export function selectableQuarters(now = new Date()) {
  const { year, month } = getSaudiDateParts(now);
  const currentYear = Number(year);
  const currentQuarter = Math.ceil(Number(month) / 3);
  const options: { value: string; label: string }[] = [];
  for (let y = currentYear; y >= currentYear - 1; y--) {
    for (let q = y === currentYear ? currentQuarter : 4; q >= 1; q--) {
      options.push({ value: `${y}-Q${q}`, label: `Q${q} ${y}` });
    }
  }
  return options;
}
