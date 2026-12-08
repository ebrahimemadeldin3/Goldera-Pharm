import type { PaginatedApiResponse } from "@/lib/types";

export type AppraisalStatus = "LEGACY" | "SUBMITTED" | "ACKNOWLEDGED" | "APPROVED";

/** The 18 criterion scores, keyed by the catalog keys. */
export type CriterionScores = {
  presentationSkills: number;
  sellingSkills: number;
  reporting: number;
  productInformation: number;
  competitorsInformation: number;
  organizationalValueAwareness: number;
  properUtilizationOfResources: number;
  reliabilityAndCredibility: number;
  independenceAndJudgment: number;
  teamSpirit: number;
  personalDrive: number;
  creativityAndInitiative: number;
  broadProspective: number;
  communicationSkills: number;
  planningAndOrganizing: number;
  appearance: number;
  attitude: number;
  timing: number;
};

export type AppraisalDetailsDto = {
  // Header snapshot
  employeeGrade?: string;
  directManagerName?: string;
  employeeLine?: string;
  employeeRegion?: string;
  employmentDate?: string; // YYYY-MM-DD
  currentPositionDate?: string; // YYYY-MM-DD
  // Achievements
  achievements?: string;
  additionalActivities?: string;
  // Summary and Overall Evaluation
  feedbackComments?: string;
  // Potentiality
  potentialForOtherPositions?: string;
  potentialPeriod?: string;
  careerDevelopment?: string[];
  careerDevelopmentOther?: string;
  proposedGrade?: string;
  // Future goals
  futureGoals?: string;
};

/**
 * API response type for a single appraisal
 */
export interface AppraisalApiResponse
  extends Partial<CriterionScores>,
    AppraisalDetailsDto {
  id: string;
  repId: string;
  managerId: string;
  period: string; // ISO date string (quarter end)
  quarter?: string | null; // "Q4 2026" (Riyadh)
  status: AppraisalStatus;
  // Server-computed result
  totalPoints: number | null;
  criteriaCount: number | null;
  overallScore: number | null;
  overallBand: string | null;
  criterionComments?: Record<string, string> | null;
  // Workflow
  appraiserSignedAt?: string | null;
  acknowledged?: boolean;
  acknowledgedAt?: string | null;
  // The employee's own comment (one field, both names kept for older readers)
  employeeComment?: string | null;
  acknowledgementComment?: string | null;
  approvedAt?: string | null;
  approvedById?: string | null;
  approvedBy?: { id: string; name: string; email: string } | null;
  createdAt: string;
  updatedAt: string;
  rep?: {
    id: string;
    name: string;
    email: string;
    role: string;
    phone: string | null;
    department: string | null;
    location: string | null;
    subRegionId: string | null;
    dateOfRecruitment?: string | null;
    subRegion?: {
      id: string;
      name: string;
      region?: { id: string; name: string } | null;
    } | null;
  };
  manager?: {
    id: string;
    name: string;
    email: string;
  };
}

/**
 * Request body for creating a new appraisal. `period` is a quarter ("2026-Q4").
 */
export interface CreateAppraisalDto extends AppraisalDetailsDto {
  repId: string;
  period: string;
  scores: CriterionScores;
  criterionComments?: Record<string, string>;
}

export type AppraisalListCounts = {
  all: number;
  supervisors: number;
  reps: number;
};

export type AppraisalListStats = {
  totalReviews: number;
  avgScore: number;
  outstandingCount: number;
  needsImprovementCount: number;
};

/**
 * Complete API response for GET /api/appraisals
 */
export type GetAppraisalsResponse = PaginatedApiResponse<
  AppraisalApiResponse[]
> & {
  counts?: AppraisalListCounts;
  stats?: AppraisalListStats;
  filterOptions?: { periods: string[]; locations: string[] };
};

/**
 * API response for POST /api/appraisals
 */
export interface CreateAppraisalResponse {
  success?: boolean;
  status?: string;
  data: AppraisalApiResponse;
}

export interface AcknowledgeAppraisalDto {
  comment?: string;
  accept: true;
}

export interface AcknowledgeAppraisalResponse {
  success?: boolean;
  data: AppraisalApiResponse;
}
