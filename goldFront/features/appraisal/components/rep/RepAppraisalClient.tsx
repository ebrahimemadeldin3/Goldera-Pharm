"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  FileCheck2,
  SearchX,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { TablePaginationFooter } from "@/components/ui/table-pagination-footer";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/lib/utils/toast";
import { cn } from "@/lib/utils";
import { BAND_TONES, bandForScore, formatScore, scoreHex } from "../../lib/bands";
import { EMPLOYEE_COMMENT_MAX } from "../../lib/catalog";
import type { Review } from "../../lib/types";
import { AppraisalPaperView } from "../AppraisalPaperView";
import { acknowledgeAppraisalAction } from "../../api/rep";

type FilterKey = "all" | "pending" | "acknowledged";

type RepAppraisalClientProps = {
  reviews: Review[];
  page?: number;
  limit?: number;
  totalCount?: number;
  stats: {
    totalAppraisals: number;
    latestScore: number | null;
    pendingAcknowledgement: number;
    acknowledged: number;
  };
  backendIntegrationPending?: boolean;
};

type MetricCardProps = {
  label: string;
  value: string;
  helper: string;
  icon: LucideIcon;
  tone: "green" | "navy" | "gold";
};

const filterOptions: Array<{ id: FilterKey; label: string }> = [
  { id: "all", label: "All" },
  { id: "pending", label: "Pending Acknowledgement" },
  { id: "acknowledged", label: "Acknowledged" },
];

function MetricCard({
  label,
  value,
  helper,
  icon: Icon,
  tone,
}: MetricCardProps) {
  const toneClass =
    tone === "green"
      ? "border-[#CBEFDD] bg-[#E9F8F1] text-[#168557]"
      : tone === "gold"
        ? "border-[#E9DDB8] bg-[#FFF8E5] text-[#8A6515]"
        : "border-[#D8DEE9] bg-[#F6F8FB] text-[#182033]";

  return (
    <div className="rounded-[14px] border border-[#E5E8EF] bg-white p-4 shadow-none">
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-[10px] border",
            toneClass,
          )}
        >
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#667085]">{label}</p>
          <p className="mt-1 text-2xl leading-none font-bold text-[#182033]">
            {value}
          </p>
          <p className="mt-1.5 truncate text-xs font-medium text-[#98A2B3]">
            {helper}
          </p>
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ review }: { review: Review }) {
  if (review.status === "SUBMITTED") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E9DDB8] bg-[#FFF8E5] px-2.5 py-1 text-xs font-bold text-[#8A6515]">
        <Clock3 className="size-3.5" aria-hidden="true" />
        Pending Acknowledgement
      </span>
    );
  }
  if (review.status === "LEGACY" && !review.acknowledged) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E8EF] bg-[#F9FAFB] px-2.5 py-1 text-xs font-bold text-[#667085]">
        <FileCheck2 className="size-3.5" aria-hidden="true" />
        Recorded
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#CBEFDD] bg-[#E9F8F1] px-2.5 py-1 text-xs font-bold text-[#168557]">
      <CheckCircle2 className="size-3.5" aria-hidden="true" />
      {review.status === "APPROVED" ? "Approved" : "Acknowledged"}
    </span>
  );
}

function AppraisalCard({
  review,
  onOpen,
}: {
  review: Review;
  onOpen: (review: Review) => void;
}) {
  const score = Math.min(100, Math.max(0, review.overallCurrent));

  return (
    <article className="flex flex-col gap-4 rounded-[14px] border border-[#E5E8EF] bg-white p-4 shadow-none transition-colors hover:border-[#CBEFDD] sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-[0.08em] text-[#168557] uppercase">
            Performance Appraisal
          </p>
          <h3 className="mt-1 text-lg leading-6 font-bold text-[#182033]">
            {review.period}
          </h3>
          <p className="mt-1 text-sm font-medium text-[#667085]">
            Reviewed by {review.managerName}
          </p>
          <p className="mt-0.5 text-xs font-medium text-[#98A2B3]">
            {review.lastReview}
          </p>
        </div>
        <StatusBadge review={review} />
      </div>

      <div className="rounded-[12px] border border-[#EEF1F6] bg-[#FBFCFE] p-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#667085]">
              Overall Score
            </p>
            <p className="mt-1 text-3xl leading-none font-bold text-[#182033]">
              {formatScore(score)}
              <span className="ml-1 text-sm font-semibold text-[#667085]">
                / 100
              </span>
            </p>
          </div>
          <span
            className={`rounded-full border px-2.5 py-1 text-xs font-bold ${BAND_TONES[bandForScore(score).code]}`}
          >
            {bandForScore(score).label}
          </span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#E5E8EF]">
          <div
            className="h-full rounded-full"
            style={{ width: `${score}%`, backgroundColor: scoreHex(score) }}
          />
        </div>
        <p className="mt-2 text-xs font-medium text-[#667085]">
          {review.criteriaCount} performance criteria assessed
        </p>
      </div>

      <button
        type="button"
        onClick={() => onOpen(review)}
        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-[#168557] px-4 text-sm font-semibold text-white shadow-[0_4px_14px_rgba(22,133,87,0.18)] transition-[background-color,transform,box-shadow] duration-[170ms] hover:-translate-y-px hover:bg-[#107349] focus-visible:ring-2 focus-visible:ring-[#168557]/25 focus-visible:outline-none active:translate-y-0 sm:w-fit"
      >
        <FileCheck2 className="size-4" aria-hidden="true" />
        View Appraisal
      </button>
    </article>
  );
}

function AppraisalDetailsDialog({
  review,
  open,
  onOpenChange,
  onAcknowledged,
  onStale,
}: {
  review: Review | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAcknowledged: (review: Review) => void;
  onStale: () => void;
}) {
  const [comment, setComment] = useState(() => review?.employeeComment?.trim() ?? "");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  if (!review) return null;

  // Only a SUBMITTED appraisal can be acknowledged (once).
  const canAcknowledge = review.status === "SUBMITTED";

  function handleConfirmAccept() {
    if (!review || !canAcknowledge || isPending) return;

    startTransition(async () => {
      const result = await acknowledgeAppraisalAction(review.id, comment);

      if (result.success && result.review) {
        onAcknowledged(result.review);
        setConfirmOpen(false);
        toast.success({
          title: "Appraisal acknowledged",
          description: "Your response was submitted with the acknowledgement.",
        });
        return;
      }

      toast.error({
        title: "Unable to acknowledge appraisal",
        description: result.error?.message,
      });
      setConfirmOpen(false);
      if (result.error?.statusCode === 409) {
        // Stale view: already acknowledged elsewhere. Close and reload data.
        onOpenChange(false);
        onStale();
      }
    });
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          showCloseButton={false}
          className="z-[60] flex max-h-[calc(100dvh-16px)] w-[calc(100vw-16px)] max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-[16px] border border-[#E5E8EF] bg-white p-0 shadow-[0_20px_48px_rgba(16,29,54,0.18)] sm:max-h-[calc(100dvh-32px)] sm:w-[min(880px,calc(100vw-32px))]"
        >
          <div className="shrink-0 bg-[#101D36] px-5 py-5 text-white">
            <DialogHeader className="pr-10 text-left">
              <DialogTitle className="text-xl font-semibold text-white">
                Performance Appraisal
              </DialogTitle>
              <DialogDescription className="mt-1.5 text-sm text-[#C8D2E1]">
                {review.period} reviewed by {review.managerName}
              </DialogDescription>
            </DialogHeader>
            <DialogClose asChild>
              <button
                type="button"
                aria-label="Close appraisal details"
                className="absolute top-4 right-4 flex size-9 items-center justify-center rounded-[10px] text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-[#168557]/40 focus-visible:outline-none"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </DialogClose>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-[#F6F8FB] p-4 sm:p-5">
            <AppraisalPaperView review={review} />

            {canAcknowledge && (
            <section className="rounded-[14px] border border-[#E5E8EF] bg-white p-4">
              <div className="mb-3 flex items-center gap-2">
                <UserRound
                  className="size-4 text-[#168557]"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-bold text-[#182033]">
                  Your Response
                </h3>
              </div>

                              <>
                  <label
                    htmlFor="rep-appraisal-comment"
                    className="text-xs font-semibold text-[#667085]"
                  >
                    Add a comment about this appraisal
                  </label>
                  <Textarea
                    id="rep-appraisal-comment"
                    dir="auto"
                    maxLength={EMPLOYEE_COMMENT_MAX}
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                    placeholder="Share your feedback or acknowledgement..."
                    className="mt-2 min-h-28 rounded-[10px] border-[#E5E8EF] bg-[#FBFCFE] text-sm shadow-none focus-visible:border-[#168557] focus-visible:ring-[#168557]/15"
                  />
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-medium text-[#667085]">
                      By accepting, you confirm that you have reviewed this
                      appraisal.
                    </p>
                    <span className="text-xs font-semibold text-[#98A2B3]">
                      {comment.length} / {EMPLOYEE_COMMENT_MAX}
                    </span>
                  </div>
                </>
            </section>
            )}
          </div>

          <DialogFooter className="border-t border-[#E5E8EF] bg-white px-4 py-3.5 sm:px-5">
            <DialogClose asChild>
              <button
                type="button"
                className="inline-flex h-10 items-center justify-center rounded-[10px] border border-[#E5E8EF] bg-white px-4 text-sm font-semibold text-[#344054] transition-colors hover:bg-[#F9FAFB] focus-visible:ring-2 focus-visible:ring-[#168557]/20 focus-visible:outline-none"
              >
                Close
              </button>
            </DialogClose>
            {canAcknowledge && (
              <button
                type="button"
                disabled={isPending}
                onClick={() => setConfirmOpen(true)}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-[#168557] px-4 text-sm font-semibold text-white shadow-[0_4px_14px_rgba(22,133,87,0.18)] transition-colors hover:bg-[#107349] focus-visible:ring-2 focus-visible:ring-[#168557]/25 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-65"
              >
                <ShieldCheck className="size-4" aria-hidden="true" />
                Accept Appraisal
              </button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent className="rounded-[14px] border border-[#E5E8EF] bg-white">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[#182033]">
              Acknowledge Appraisal?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-[#667085]">
              You are confirming that you have reviewed this performance
              appraisal. Your comment will be submitted with your
              acknowledgement.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-[10px] border-[#E5E8EF] text-[#344054]">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isPending}
              onClick={(event) => {
                event.preventDefault();
                handleConfirmAccept();
              }}
              className="rounded-[10px] bg-[#168557] text-white hover:bg-[#107349] focus-visible:ring-[#168557]/25"
            >
              {isPending ? "Submitting..." : "Accept Appraisal"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function RepAppraisalClient({
  reviews: initialReviews,
  page = 1,
  limit = 10,
  totalCount = 0,
  stats,
  backendIntegrationPending = false,
}: RepAppraisalClientProps) {
  const [filter, setFilter] = useState<FilterKey>("all");
  const router = useRouter();
  const [reviews, setReviews] = useState(initialReviews);
  // Re-sync from the server after router.refresh() (e.g. stale 409).
  const [syncedFrom, setSyncedFrom] = useState(initialReviews);
  if (syncedFrom !== initialReviews) {
    setSyncedFrom(initialReviews);
    setReviews(initialReviews);
  }
  const [selectedReview, setSelectedReview] = useState<Review | null>(null);
  const [acknowledgedDelta, setAcknowledgedDelta] = useState(0);

  const counts = useMemo(
    () => ({
      all: reviews.length,
      pending: reviews.filter((review) => review.status === "SUBMITTED").length,
      acknowledged: reviews.filter((review) => review.acknowledged).length,
    }),
    [reviews],
  );

  const displayStats = useMemo(
    () => ({
      totalAppraisals: stats.totalAppraisals,
      latestScore: stats.latestScore,
      pendingAcknowledgement: Math.max(
        0,
        stats.pendingAcknowledgement - acknowledgedDelta,
      ),
      acknowledged: stats.acknowledged + acknowledgedDelta,
    }),
    [acknowledgedDelta, stats],
  );

  const visibleReviews = useMemo(() => {
    if (filter === "pending") {
      return reviews.filter((review) => review.status === "SUBMITTED");
    }
    if (filter === "acknowledged") {
      return reviews.filter((review) => review.acknowledged);
    }
    return reviews;
  }, [filter, reviews]);

  function handleAcknowledged(updatedReview: Review) {
    const previousReview = reviews.find(
      (review) => review.id === updatedReview.id,
    );
    setReviews((current) =>
      current.map((review) =>
        review.id === updatedReview.id ? updatedReview : review,
      ),
    );
    if (previousReview && !previousReview.acknowledged) {
      setAcknowledgedDelta((current) => current + 1);
    }
    setSelectedReview(updatedReview);
  }

  const emptyTitle = backendIntegrationPending
    ? "Backend integration pending"
    : filter === "all"
      ? "No appraisals yet"
      : "No appraisals found";
  const emptyDescription = backendIntegrationPending
    ? "The Medical Rep appraisal page is ready, but the rep retrieval endpoint is not available yet."
    : filter === "all"
      ? "Your performance appraisals will appear here after they are shared by your manager."
      : "Try another acknowledgement filter.";

  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="flex items-center gap-2 text-[11px] font-bold tracking-[0.08em] text-[#168557] uppercase">
          <span className="inline-block h-px w-6 bg-[#168557]" />
          Management / Appraisal
        </p>
        <h1 className="mt-2 text-[26px] leading-tight font-semibold text-[#182033] sm:text-[30px]">
          Performance Appraisals
        </h1>
        <p className="mt-1 max-w-2xl text-sm leading-6 font-medium text-[#667085]">
          Review your performance evaluations, feedback, and development
          recommendations.
        </p>
      </header>

      <section
        className="grid grid-cols-1 gap-4 sm:grid-cols-3"
        aria-label="Appraisal summary"
      >
        <MetricCard
          label="Total Appraisals"
          value={String(displayStats.totalAppraisals)}
          helper="Shared with you"
          icon={ClipboardCheck}
          tone="green"
        />
        <MetricCard
          label="Latest Score"
          value={
            displayStats.latestScore === null
              ? "-"
              : `${displayStats.latestScore}%`
          }
          helper="Most recent appraisal"
          icon={Award}
          tone="navy"
        />
        <MetricCard
          label="Pending Acknowledgement"
          value={String(displayStats.pendingAcknowledgement)}
          helper={`${displayStats.acknowledged} acknowledged`}
          icon={Clock3}
          tone="gold"
        />
      </section>

      <section className="overflow-hidden rounded-[14px] border border-[#E5E8EF] bg-white">
        <div className="border-b border-[#EEF1F6] p-4 sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-[#182033]">
                My Appraisals
              </h2>
              <p className="mt-1 text-sm font-medium text-[#667085]">
                {visibleReviews.length} of {reviews.length} shown
              </p>
            </div>
            <div
              role="tablist"
              aria-label="Filter appraisals"
              className="flex w-full flex-wrap items-center gap-1 rounded-[12px] border border-[#E5E8EF] bg-[#F6F8FB] p-1 sm:w-fit"
            >
              {filterOptions.map((option) => {
                const isActive = filter === option.id;
                const count = counts[option.id];

                return (
                  <button
                    key={option.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setFilter(option.id)}
                    className={cn(
                      "inline-flex min-h-9 flex-1 items-center justify-center gap-2 rounded-[9px] px-3 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-[#168557]/25 focus-visible:outline-none sm:flex-none",
                      isActive
                        ? "border border-[#CBEFDD] bg-[#E9F8F1] text-[#168557]"
                        : "border border-transparent bg-white text-[#667085] hover:text-[#182033]",
                    )}
                  >
                    <span>{option.label}</span>
                    <span
                      className={cn(
                        "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                        isActive
                          ? "bg-[#168557] text-white"
                          : "bg-[#F6F8FB] text-[#344054]",
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          {visibleReviews.length === 0 ? (
            <div className="rounded-[14px] border border-dashed border-[#DDE3EE] bg-[#FBFCFE] px-5 py-10 text-center">
              <span className="mx-auto flex size-12 items-center justify-center rounded-[12px] bg-[#E9F8F1] text-[#168557]">
                {backendIntegrationPending ? (
                  <ShieldCheck className="size-5" aria-hidden="true" />
                ) : (
                  <SearchX className="size-5" aria-hidden="true" />
                )}
              </span>
              <h3 className="mt-4 text-base font-bold text-[#182033]">
                {emptyTitle}
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-sm leading-6 font-medium text-[#667085]">
                {emptyDescription}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {visibleReviews.map((review) => (
                <AppraisalCard
                  key={review.id}
                  review={review}
                  onOpen={setSelectedReview}
                />
              ))}
            </div>
          )}
        </div>

        <TablePaginationFooter
          page={page}
          limit={limit}
          totalCount={totalCount}
          itemLabel="appraisals"
          ariaLabel="Appraisals pagination"
          pageNavAriaLabel="Appraisal pages"
        />
      </section>

      <AppraisalDetailsDialog
        key={selectedReview?.id ?? "no-review-selected"}
        review={selectedReview}
        open={Boolean(selectedReview)}
        onOpenChange={(open) => {
          if (!open) setSelectedReview(null);
        }}
        onAcknowledged={handleAcknowledged}
        onStale={() => router.refresh()}
      />
    </div>
  );
}
