"use client";

import { useState, useTransition } from "react";
import type { CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Award, CheckCircle2, Loader2, Printer, X } from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/lib/utils/toast";
import { cn } from "@/lib/utils";
import { BAND_TONES, bandForScore, formatScore } from "../lib/bands";
import type { Review } from "../lib/types";
import { approveAppraisalAction } from "../api";
import { AppraisalPaperView } from "./AppraisalPaperView";

type Props = {
  review: Review;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export const STATUS_LABELS: Record<Review["status"], string> = {
  LEGACY: "Recorded",
  SUBMITTED: "Awaiting employee",
  ACKNOWLEDGED: "Awaiting approval",
  APPROVED: "Approved",
};

// Marks the page as "printing an appraisal" so only the scoped print CSS applies.
function printAppraisal() {
  const body = document.body;
  body.dataset.appraisalPrint = "true";
  window.addEventListener(
    "afterprint",
    () => {
      delete body.dataset.appraisalPrint;
    },
    { once: true },
  );
  window.print();
}

export function AppraisalDetailDialog({ review, open, onOpenChange }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const band = bandForScore(review.overallCurrent);
  const roleLabel =
    review.role === "Medical Rep" ? "Medical Representative" : "Supervisor";
  const canApprove = review.status === "ACKNOWLEDGED";

  function approve() {
    startTransition(async () => {
      const result = await approveAppraisalAction(review.id);
      if (result.success) {
        toast.success({ title: "Appraisal approved" });
        setConfirming(false);
        router.refresh();
      } else if (result.error?.statusCode === 409) {
        // Stale view: someone else already changed this appraisal.
        toast.error({
          title: "This appraisal was already updated",
          description: result.error?.message,
        });
        setConfirming(false);
        onOpenChange(false);
        router.refresh();
      } else {
        toast.error({
          title: "Couldn't approve appraisal",
          description: result.error?.message,
        });
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setConfirming(false);
        onOpenChange(next);
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="appraisal-dialog border-gp-border-default shadow-gp-dialog z-[60] flex max-h-[calc(100dvh-16px)] w-[calc(100vw-16px)] max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-[16px] border bg-white p-0 sm:max-h-[calc(100dvh-32px)] sm:w-[min(900px,calc(100vw-32px))] sm:rounded-[18px]"
      >
        <div className="appraisal-print-hide bg-gp-navy-900 shrink-0 px-5 py-5 text-white sm:px-6">
          <DialogHeader className="gap-3 pr-10 text-left">
            <div className="flex min-w-0 items-start gap-3.5">
              <span className="border-gp-gold-500/35 bg-gp-gold-500/15 text-gp-gold-500 flex size-11 shrink-0 items-center justify-center rounded-[12px] border">
                <Award className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <DialogTitle className="truncate text-[20px] leading-tight font-semibold text-white">
                  {review.name}
                </DialogTitle>
                <DialogDescription className="mt-1.5 flex flex-wrap items-center gap-2 text-sm leading-6 text-[#C8D2E1]">
                  <span>{roleLabel}</span>
                  <span aria-hidden="true">/</span>
                  <span>{review.period}</span>
                  <span aria-hidden="true">/</span>
                  <span>{formatScore(review.overallCurrent)}</span>
                  <span
                    className={cn(
                      "inline-flex min-h-6 items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                      BAND_TONES[band.code],
                    )}
                  >
                    {band.label}
                  </span>
                  <span className="rounded-full border border-white/25 px-2.5 py-0.5 text-xs font-semibold text-white/90">
                    {STATUS_LABELS[review.status]}
                  </span>
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <DialogClose asChild>
            <button
              type="button"
              aria-label="Close appraisal details"
              className="text-white/70 hover:bg-white/10 hover:text-white focus-visible:ring-gp-gold-500/40 absolute top-4 right-4 flex size-9 items-center justify-center rounded-[10px] transition-[background-color,color,transform] duration-[160ms] hover:-translate-y-px focus-visible:ring-2 focus-visible:outline-none motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </DialogClose>
        </div>

        <div
          className="appraisal-dialog-body bg-gp-surface-subtle min-h-0 flex-1 overflow-y-auto p-4 sm:p-5"
          style={{ "--appraisal-dialog-delay": "0ms" } as CSSProperties}
        >
          <p className="appraisal-print-only mb-3 text-lg font-bold">
            Performance Appraisal Review — {review.name} ({review.period})
          </p>
          <AppraisalPaperView review={review} />
        </div>

        <DialogFooter className="appraisal-dialog-footer appraisal-print-hide border-gp-border-subtle flex-row flex-wrap items-center justify-end gap-2.5 border-t bg-white px-4 py-3.5 sm:px-5">
          <button
            type="button"
            onClick={printAppraisal}
            className="appraisal-btn border-gp-border-control bg-gp-surface-card text-gp-text-secondary hover:border-gp-navy-900/20 hover:bg-gp-navy-900/5 hover:text-gp-navy-900 focus-visible:ring-gp-gold-500/25 mr-auto inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[10px] border px-4 text-sm font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-[170ms] focus-visible:ring-3 focus-visible:outline-none"
          >
            <Printer className="size-4" aria-hidden="true" />
            Print / Save as PDF
          </button>
          {canApprove &&
            (confirming ? (
              <>
                <span className="text-gp-text-muted text-xs font-medium">
                  Approve as Country Manager?
                </span>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setConfirming(false)}
                  className="appraisal-btn border-gp-border-control bg-gp-surface-card text-gp-text-secondary inline-flex h-10 cursor-pointer items-center justify-center rounded-[10px] border px-4 text-sm font-semibold focus-visible:ring-3 focus-visible:outline-none disabled:opacity-65"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={approve}
                  className="appraisal-btn bg-gp-navy-900 hover:bg-gp-navy-850 focus-visible:ring-gp-gold-500/30 inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-semibold text-white focus-visible:ring-3 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-65"
                >
                  {isPending ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <CheckCircle2
                      className="text-gp-gold-500 size-4"
                      aria-hidden="true"
                    />
                  )}
                  Confirm approval
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="appraisal-btn bg-gp-navy-900 hover:bg-gp-navy-850 focus-visible:ring-gp-gold-500/30 inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-semibold text-white focus-visible:ring-3 focus-visible:outline-none"
              >
                <CheckCircle2
                  className="text-gp-gold-500 size-4"
                  aria-hidden="true"
                />
                Approve
              </button>
            ))}
          <DialogClose asChild>
            <button
              type="button"
              className="appraisal-btn border-gp-border-control bg-gp-surface-card text-gp-text-secondary hover:border-gp-navy-900/20 hover:bg-gp-navy-900/5 hover:text-gp-navy-900 focus-visible:ring-gp-gold-500/25 inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[10px] border px-5 text-sm font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-[170ms] focus-visible:ring-3 focus-visible:outline-none"
            >
              Close
            </button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
