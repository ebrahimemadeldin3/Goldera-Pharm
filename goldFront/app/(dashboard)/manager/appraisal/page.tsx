import { CircleAlert } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { getAppraisalReviewsAction } from "@/features/appraisal/api";
import { AppraisalHeader } from "@/features/appraisal/components/AppraisalHeader";
import { AppraisalReviewsList } from "@/features/appraisal/components/AppraisalReviewsList";
import { AppraisalStats } from "@/features/appraisal/components/AppraisalStats";

export const dynamic = "force-dynamic";

export default async function Page({
  searchParams,
}: {
  searchParams?: Promise<{
    page?: string;
    limit?: string;
    period?: string;
    location?: string;
    tab?: string;
    q?: string;
  }>;
}) {
  const params = await searchParams;

  const page: number = params?.page ? parseInt(params.page, 10) || 1 : 1;
  const limit: number = params?.limit ? parseInt(params.limit, 10) || 10 : 10;

  const tab =
    params?.tab === "supervisors" || params?.tab === "reps"
      ? params.tab
      : "all";
  const filters = {
    period: params?.period || "all",
    location: params?.location || "all",
    tab,
    query: params?.q || "",
  } as const;

  const result = await getAppraisalReviewsAction(page, limit, filters);

  if (!result.success) {
    return (
      <PageContainer className="bg-gp-surface-page flex min-h-[calc(100vh-80px)] flex-col gap-5 overflow-x-hidden">
        <div className="border-gp-danger-border bg-gp-danger-soft text-gp-danger flex items-start gap-3 rounded-[12px] border px-4 py-3.5">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold">Failed to load appraisals</p>
            <p className="text-gp-danger/80 mt-0.5 text-sm">
              {result.error?.message}
            </p>
          </div>
        </div>
      </PageContainer>
    );
  }

  const reviews = result.reviews ?? [];
  const totalCount = result.totalCount ?? reviews.length;
  const stats = result.stats;

  return (
    <PageContainer className="bg-gp-surface-page flex min-h-[calc(100vh-80px)] flex-col gap-5 overflow-x-hidden">
      <AppraisalHeader />
      <AppraisalStats
        avgScore={stats.avgScore}
        outstandingCount={stats.outstandingCount}
        needsImprovementCount={stats.needsImprovementCount}
        totalReviews={stats.totalReviews}
      />
      <AppraisalReviewsList
        reviews={reviews}
        page={page}
        limit={limit}
        totalCount={totalCount}
        counts={result.counts}
        filterOptions={result.filterOptions}
        filters={filters}
      />
    </PageContainer>
  );
}