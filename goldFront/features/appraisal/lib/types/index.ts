import type { BandCode } from "./../catalog";
import type { AppraisalStatus } from "./api";

export type ReviewCriterion = {
  key: string;
  label: string;
  categoryId: string;
  value: number;
  band: BandCode;
  comment?: string;
};

export type Review = {
  id: string;
  name: string;
  initials: string;
  role: "Supervisor" | "Medical Rep";
  email: string;
  department?: string;
  location?: string;
  period: string; // "Q4 2026"
  statusBadge?: BandCode; // overall band (derived from the exact score)
  lastReview: string;
  overallCurrent: number; // exact average (display with 1 decimal)
  overallPrevious?: number;
  totalPoints: number;
  criteriaCount: number;
  kpis: { label: string; value: number }[];
  criteria: ReviewCriterion[];
  feedbackComments?: string;
  repId: string;
  managerId: string;
  managerName: string;
  // Workflow
  status: AppraisalStatus;
  acknowledged: boolean;
  acknowledgedAt?: string | null;
  appraiserSignedAt?: string | null;
  approvedAt?: string | null;
  approvedByName?: string | null;
  employeeComment?: string | null;
  // Paper-form sections (empty on legacy appraisals)
  header: {
    grade?: string;
    directManager?: string;
    line?: string;
    region?: string;
    employmentDate?: string | null;
    currentPositionDate?: string | null;
  };
  achievements?: string;
  additionalActivities?: string;
  futureGoals?: string;
  potentiality: {
    otherPositions?: string | null;
    period?: string | null;
    careerDevelopment: string[];
    careerDevelopmentOther?: string | null;
    proposedGrade?: string | null;
  };
};

// Export API types
export * from "./api";
