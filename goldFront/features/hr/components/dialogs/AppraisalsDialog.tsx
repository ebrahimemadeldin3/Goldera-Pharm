"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Appraisal } from "../../lib/types";
import { BAND_TONES, bandForScore, formatScore } from "@/features/appraisal/lib/bands";
import type { BandCode } from "@/features/appraisal/lib/catalog";
import { format } from "date-fns";
import { Calendar, TrendingUp } from "lucide-react";

const STATUS_TEXT: Record<NonNullable<Appraisal["status"]>, string> = {
  LEGACY: "Recorded",
  SUBMITTED: "Awaiting employee",
  ACKNOWLEDGED: "Awaiting approval",
  APPROVED: "Approved",
};

type AppraisalsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appraisals: Appraisal[];
  userName: string;
};

export function AppraisalsDialog({
  open,
  onOpenChange,
  appraisals,
  userName,
}: AppraisalsDialogProps) {
  // Same five bands and colours as the appraisal form (90/80/70/60).
  const BAR_COLORS: Record<BandCode, string> = {
    O: "bg-gp-success",
    V: "bg-gp-success",
    G: "bg-gp-gold-500",
    I: "bg-gp-warning",
    U: "bg-gp-danger",
  };
  const TEXT_COLORS: Record<BandCode, string> = {
    O: "text-gp-success",
    V: "text-gp-success",
    G: "text-gp-gold-700",
    I: "text-gp-warning",
    U: "text-gp-danger",
  };
  const getScoreColor = (score: number) =>
    TEXT_COLORS[bandForScore(score).code];
  const getScoreBgColor = (score: number) =>
    BAR_COLORS[bandForScore(score).code];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Appraisals - {userName}</DialogTitle>
          <DialogDescription>
            Total appraisals: {appraisals.length}
          </DialogDescription>
        </DialogHeader>
        <div className="mt-4 space-y-4">
          {appraisals.length === 0 ? (
            <div className="rounded-md border border-dashed border-slate-200 bg-white/60 p-6 text-center text-sm text-slate-500">
              No appraisals found
            </div>
          ) : (
            appraisals.map((appraisal, idx) => {
              const avgScore = Math.round(
                (appraisal.salesPerformance +
                  appraisal.customerRelationships +
                  appraisal.productKnowledge +
                  appraisal.complianceAndRegulations +
                  appraisal.teamworkAndCollaboration) /
                  5,
              );

              // Paper-form appraisals (anything but LEGACY) carry a server-computed
              // overall result; the 5 old columns are 0 for them, so show it instead.
              if (
                appraisal.status &&
                appraisal.status !== "LEGACY" &&
                typeof appraisal.overallScore === "number"
              ) {
                const band = bandForScore(appraisal.overallScore);
                return (
                  <div
                    key={`${appraisal.id}-${idx}`}
                    className="rounded-lg border border-slate-200 bg-white p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-slate-500" />
                        <span className="font-medium text-black">
                          {format(new Date(appraisal.period), "MMMM yyyy")}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-lg font-bold ${getScoreColor(appraisal.overallScore)}`}
                        >
                          {formatScore(appraisal.overallScore)}
                        </span>
                        <span
                          className={`inline-flex min-h-6 items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${BAND_TONES[band.code]}`}
                        >
                          {band.label}
                        </span>
                        <span className="rounded-full border border-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                          {STATUS_TEXT[appraisal.status]}
                        </span>
                      </div>
                    </div>
                    {appraisal.feedbackComments && (
                      <div className="bg-gp-navy-900/5 mt-3 rounded-md p-3">
                        <p className="font-medium text-black">
                          Summary and overall evaluation:
                        </p>
                        <p dir="auto" className="text-sm">
                          {appraisal.feedbackComments}
                        </p>
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <div
                  key={`${appraisal.id}-${idx}`}
                  className="rounded-lg border border-slate-200 bg-white p-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-slate-500" />
                        <span className="font-medium text-black">
                          {format(new Date(appraisal.period), "MMMM yyyy")}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <TrendingUp className="h-4 w-4" />
                        <span
                          className={`text-lg font-bold ${getScoreColor(avgScore)}`}
                        >
                          {avgScore}%
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                      <div>
                        <p className="mb-1 text-xs text-slate-500">
                          Sales Performance
                        </p>
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 rounded-full bg-slate-100">
                            <div
                              className={`h-2 rounded-full ${getScoreBgColor(appraisal.salesPerformance)}`}
                              style={{
                                width: `${appraisal.salesPerformance}%`,
                              }}
                            />
                          </div>
                          <span className="text-xs font-medium">
                            {appraisal.salesPerformance}%
                          </span>
                        </div>
                      </div>

                      <div>
                        <p className="mb-1 text-xs text-slate-500">
                          Customer Relationships
                        </p>
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 rounded-full bg-slate-100">
                            <div
                              className={`h-2 rounded-full ${getScoreBgColor(appraisal.customerRelationships)}`}
                              style={{
                                width: `${appraisal.customerRelationships}%`,
                              }}
                            />
                          </div>
                          <span className="text-xs font-medium">
                            {appraisal.customerRelationships}%
                          </span>
                        </div>
                      </div>

                      <div>
                        <p className="mb-1 text-xs text-slate-500">
                          Product Knowledge
                        </p>
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 rounded-full bg-slate-100">
                            <div
                              className={`h-2 rounded-full ${getScoreBgColor(appraisal.productKnowledge)}`}
                              style={{
                                width: `${appraisal.productKnowledge}%`,
                              }}
                            />
                          </div>
                          <span className="text-xs font-medium">
                            {appraisal.productKnowledge}%
                          </span>
                        </div>
                      </div>

                      <div>
                        <p className="mb-1 text-xs text-slate-500">
                          Compliance & Regulations
                        </p>
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 rounded-full bg-slate-100">
                            <div
                              className={`h-2 rounded-full ${getScoreBgColor(appraisal.complianceAndRegulations)}`}
                              style={{
                                width: `${appraisal.complianceAndRegulations}%`,
                              }}
                            />
                          </div>
                          <span className="text-xs font-medium">
                            {appraisal.complianceAndRegulations}%
                          </span>
                        </div>
                      </div>

                      <div className="col-span-2">
                        <p className="mb-1 text-xs text-slate-500">
                          Teamwork & Collaboration
                        </p>
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 rounded-full bg-slate-100">
                            <div
                              className={`h-2 rounded-full ${getScoreBgColor(appraisal.teamworkAndCollaboration)}`}
                              style={{
                                width: `${appraisal.teamworkAndCollaboration}%`,
                              }}
                            />
                          </div>
                          <span className="text-xs font-medium">
                            {appraisal.teamworkAndCollaboration}%
                          </span>
                        </div>
                      </div>
                    </div>

                    {appraisal.feedbackComments && (
                      <div className="bg-gp-navy-900/5 mt-2 rounded-md p-3">
                        <p className="font-medium text-black">Feedback:</p>
                        <p className="text-sm">{appraisal.feedbackComments}</p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
