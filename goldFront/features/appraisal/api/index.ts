"use server";

import { ApiError } from "@/services/api-error";
import { apiFetch } from "@/services/http";
import { buildPaginationQuery } from "@/lib/utils";
import { mapAppraisalToReview, periodToFilter } from "../lib/utils";
import type {
  Review,
  AppraisalApiResponse,
  AppraisalListCounts,
  AppraisalListStats,
  GetAppraisalsResponse,
  CreateAppraisalDto,
  CreateAppraisalResponse,
} from "../lib/types";

export type AppraisalListFilters = {
  // Review-list period option ("all", "current-quarter", "Q4 2026", ...)
  period?: string;
  location?: string;
  tab?: "all" | "supervisors" | "reps";
  query?: string;
};

type ActionError = { message: string; code: string; statusCode?: number };

type AppraisalReviewsResult =
  | {
      success: true;
      reviews: Review[];
      totalCount: number; // size of the filtered set (pagination)
      counts: AppraisalListCounts;
      stats: AppraisalListStats;
      filterOptions: { periods: string[]; locations: string[] };
    }
  | {
      success: false;
      error: ActionError;
      reviews: never[];
      totalCount: number;
      counts: AppraisalListCounts;
      stats: AppraisalListStats;
      filterOptions: { periods: string[]; locations: string[] };
    };

const EMPTY_COUNTS: AppraisalListCounts = { all: 0, supervisors: 0, reps: 0 };
const EMPTY_STATS: AppraisalListStats = {
  totalReviews: 0,
  avgScore: 0,
  outstandingCount: 0,
  needsImprovementCount: 0,
};

/**
 * Get appraisals from the backend. Filters, tab counts and stats are computed
 * on the server over the full set, not just the current page.
 */
export async function getAppraisals(
  page?: number,
  limit?: number,
  filters: AppraisalListFilters = {},
): Promise<GetAppraisalsResponse> {
  const period = periodToFilter(filters.period ?? "all");
  return apiFetch<GetAppraisalsResponse>(
    `/api/appraisals${buildPaginationQuery({
      page,
      limit,
      quarter: period.quarter,
      year: period.year,
      location:
        filters.location && filters.location !== "all"
          ? filters.location
          : undefined,
      tab: filters.tab && filters.tab !== "all" ? filters.tab : undefined,
      keyword: filters.query?.trim() || undefined,
    })}`,
    {
      method: "GET",
    },
  );
}

/**
 * Create a new appraisal
 */
export async function createAppraisal(
  data: CreateAppraisalDto,
): Promise<AppraisalApiResponse> {
  const response = await apiFetch<CreateAppraisalResponse>("/api/appraisals", {
    method: "POST",
    body: JSON.stringify(data),
  });
  return response.data;
}

/**
 * Server action to get appraisal reviews
 */
export async function getAppraisalReviewsAction(
  page?: number,
  limit?: number,
  filters: AppraisalListFilters = {},
): Promise<AppraisalReviewsResult> {
  try {
    const response = await getAppraisals(page, limit, filters);
    const reviews = response.data.map(mapAppraisalToReview);
    const counts = response.counts ?? {
      all: response.results ?? reviews.length,
      supervisors: 0,
      reps: 0,
    };
    return {
      success: true,
      reviews,
      totalCount: response.results ?? reviews.length,
      counts,
      stats: response.stats ?? EMPTY_STATS,
      filterOptions: response.filterOptions ?? { periods: [], locations: [] },
    };
  } catch (error) {
    console.error("Error fetching appraisal reviews:", error);
    const err = error as ApiError;
    return {
      success: false,
      error: {
        code: err.code,
        message: err.message,
        statusCode: err.statusCode,
      },
      reviews: [],
      totalCount: 0,
      counts: EMPTY_COUNTS,
      stats: EMPTY_STATS,
      filterOptions: { periods: [], locations: [] },
    };
  }
}

/**
 * Server action to create a new appraisal
 */
export async function createAppraisalAction(data: CreateAppraisalDto): Promise<{
  success: boolean;
  data?: AppraisalApiResponse;
  error?: ActionError;
}> {
  try {
    const appraisal = await createAppraisal(data);
    return {
      success: true,
      data: appraisal,
    };
  } catch (error) {
    const err = error as ApiError;
    console.error("Failed to create appraisal:", err);

    return {
      success: false,
      error: {
        message: err.message || "Failed to create appraisal",
        code: err.code || "CREATE_ERROR",
        statusCode: err.statusCode,
      },
    };
  }
}

/**
 * Server action: country-manager sign-off (MANAGER only, after acknowledgement)
 */
export async function approveAppraisalAction(appraisalId: string): Promise<{
  success: boolean;
  data?: Review;
  error?: ActionError;
}> {
  try {
    const response = await apiFetch<CreateAppraisalResponse>(
      `/api/appraisals/${appraisalId}/approve`,
      { method: "PATCH" },
    );
    return { success: true, data: mapAppraisalToReview(response.data) };
  } catch (error) {
    const err = error as ApiError;
    return {
      success: false,
      error: {
        message: err.message || "Failed to approve appraisal",
        code: err.code || "APPROVE_ERROR",
        statusCode: err.statusCode,
      },
    };
  }
}

/**
 * Server action: early duplicate check for the New Appraisal form. Uses the same
 * Riyadh-quarter logic (and legacy rows) as the create endpoint.
 */
export async function checkAppraisalExistsAction(
  repId: string,
  period: string,
): Promise<{
  success: boolean;
  exists?: boolean;
  quarter?: string;
  status?: Review["status"];
  error?: ActionError;
}> {
  try {
    const response = await apiFetch<{
      data: {
        exists: boolean;
        quarter: string;
        appraisal: { id: string; status: Review["status"] } | null;
      };
    }>(
      `/api/appraisals/exists${buildPaginationQuery({ repId, period })}`,
      { method: "GET" },
    );
    return {
      success: true,
      exists: response.data.exists,
      quarter: response.data.quarter,
      status: response.data.appraisal?.status,
    };
  } catch (error) {
    const err = error as ApiError;
    return {
      success: false,
      error: {
        message: err.message || "Failed to check existing appraisals",
        code: err.code || "CHECK_ERROR",
        statusCode: err.statusCode,
      },
    };
  }
}
