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

type GetRepCoachingReportsResponse = {
  status: string;
  message: string;
  results: number;
  totalCount: number;
  pendingCount: number;
  completedCount: number;
  pagination: Pagination;
  data: CoachingReportApiResponse[];
};

type RepCoachingReportsActionResult =
  | {
      success: true;
      reports: CoachingReport[];
      totalCount: number;
      counts: { all: number; pending: number; completed: number };
      stats: {
        totalReports: number;
        pendingComments: number;
        averageRating: number;
        thisMonth: number;
      };
      error?: ApiError;
    }
  | {
      success: false;
      error: ApiError;
    };

type AddRepCommentDto = {
  comment?: string;
  accept?: boolean;
};

async function getRepCoachingStatsSource(
  response: GetRepCoachingReportsResponse,
  status: CoachingStatusFilter,
) {
  if (status === "all" && response.totalCount <= response.data.length) {
    return response.data;
  }
  if (response.totalCount === 0) return [];

  const statsResponse = await getRepCoachingReports(1, response.totalCount);
  return statsResponse.data;
}

/**
 * Fetch coaching reports for the logged-in rep
 */
export async function getRepCoachingReports(
  page?: number,
  limit?: number,
  status: CoachingStatusFilter = "all",
): Promise<GetRepCoachingReportsResponse> {
  return apiFetch<GetRepCoachingReportsResponse>(
    `/api/coaching-reports/rep${buildPaginationQuery({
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
 * Add rep comment to a coaching report
 */
export async function addRepComment(
  reportId: string,
  data: AddRepCommentDto,
): Promise<void> {
  return apiFetch<void>(`/api/coaching-reports/${reportId}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

/**
 * Server action to get coaching reports for rep
 * ! This action is used in the rep coaching dashboard
 */
export async function getRepCoachingReportsAction(
  page?: number,
  limit?: number,
  status: CoachingStatusFilter = "all",
): Promise<RepCoachingReportsActionResult> {
  try {
    const response = await getRepCoachingReports(page, limit, status);
    const statsSource = await getRepCoachingStatsSource(response, status);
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
        pendingComments: response.pendingCount,
        averageRating: stats.averageRating,
        thisMonth: stats.thisMonth,
      },
    };
  } catch (error) {
    console.error("Get rep coaching reports error:", error);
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

/**
 * Server action to add rep comment to a coaching report
 */
export async function addRepCommentAction(reportId: string, comment: string) {
  try {
    const trimmed = comment.trim();
    await addRepComment(
      reportId,
      trimmed ? { comment: trimmed } : { accept: true },
    );

    return {
      success: true,
      message: "Comment added successfully",
    };
  } catch (error) {
    console.error("Add rep comment error:", error);
    const err = error as ApiError;

    return {
      success: false,
      error: {
        code: err.code || "ADD_COMMENT_ERROR",
        message: err.message || "Failed to add comment",
        statusCode: err.statusCode || 500,
      },
    };
  }
}
