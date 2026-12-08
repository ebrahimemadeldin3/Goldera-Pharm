"use server";

import { apiFetch } from "@/services/http";
import type { Pagination } from "@/lib/types";
import { ApiError } from "@/services/api-error";
import { CoachingReport } from "../lib/types";
import { buildPaginationQuery } from "@/lib/utils";
import {
  calculateCoachingStats,
  mapCoachingReport,
  type CoachingReportApiResponse,
  type CoachingStatusFilter,
} from "../lib/mappers";

export type { CoachingReportApiResponse } from "../lib/mappers";

type GetAllCoachingReportsResponse = {
  status: string;
  message: string;
  // Size of the (status-filtered) set: used for pagination.
  results: number;
  // Counts over the whole scope, independent of page and status filter.
  totalCount: number;
  pendingCount: number;
  completedCount: number;
  pagination: Pagination;
  data: CoachingReportApiResponse[];
};

type CoachingReportsActionResult =
  | {
      success: true;
      reports: CoachingReport[];
      totalCount: number;
      counts: { all: number; pending: number; completed: number };
      stats: {
        totalReports: number;
        awaitingRepFeedback: number;
        averageRating: number;
        thisMonth: number;
      };
      error?: ApiError;
    }
  | {
      success: false;
      error: ApiError;
    };

async function getManagerCoachingStatsSource(
  response: GetAllCoachingReportsResponse,
  status: CoachingStatusFilter,
) {
  if (status === "all" && response.totalCount <= response.data.length) {
    return response.data;
  }
  if (response.totalCount === 0) return [];

  // Average rating / this-month need the whole (unfiltered) scope.
  const statsResponse = await getAllCoachingReports(1, response.totalCount);
  return statsResponse.data;
}

/**
 * Fetch coaching reports for manager (optionally filtered by status on the server)
 */
export async function getAllCoachingReports(
  page?: number,
  limit?: number,
  status: CoachingStatusFilter = "all",
): Promise<GetAllCoachingReportsResponse> {
  return apiFetch<GetAllCoachingReportsResponse>(
    `/api/coaching-reports/all${buildPaginationQuery({
      page,
      limit,
      status: status === "all" ? undefined : status,
    })}`,
    {
      method: "GET",
    },
  );
}

/**
 * Server action to get all coaching reports for manager
 * ! This action is used in the manager coaching dashboard
 */
export async function getAllCoachingReportsAction(
  page?: number,
  limit?: number,
  status: CoachingStatusFilter = "all",
): Promise<CoachingReportsActionResult> {
  try {
    const response = await getAllCoachingReports(page, limit, status);
    const statsSource = await getManagerCoachingStatsSource(response, status);
    const stats = calculateCoachingStats(statsSource);

    return {
      success: true,
      reports: response.data.map(mapCoachingReport),
      totalCount: response.results,
      counts: {
        all: response.totalCount,
        pending: response.pendingCount,
        completed: response.completedCount,
      },
      stats: {
        totalReports: response.totalCount,
        awaitingRepFeedback: response.pendingCount,
        averageRating: stats.averageRating,
        thisMonth: stats.thisMonth,
      },
    };
  } catch (error) {
    console.error("Get all coaching reports error:", error);
    const err = error as ApiError;

    return {
      success: false,
      error: {
        code: err.code || "FETCH_REPORTS_ERROR",
        message: err.message || "Failed to fetch coaching reports",
        statusCode: err.statusCode || 500,
      },
    };
  }
}
