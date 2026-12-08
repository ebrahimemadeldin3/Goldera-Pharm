"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { formatSaudiDateDisplay } from "@/lib/utils";
import { BAND_TONES, bandByCode, bandForScore, formatScore } from "../lib/bands";
import {
  APPRAISAL_BANDS,
  APPRAISAL_CATEGORIES,
  CAREER_DEVELOPMENT_AREAS,
  POTENTIAL_FOR_OTHER_POSITIONS,
  POTENTIAL_PERIODS,
  labelOf,
} from "../lib/catalog";
import type { Review } from "../lib/types";

type Props = { review: Review; className?: string };

function dateText(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : formatSaudiDateDisplay(date);
}

function Section({
  letter,
  title,
  children,
}: {
  letter: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="appraisal-paper-section border-gp-border-subtle bg-gp-surface-card rounded-[14px] border p-4 sm:p-5">
      <h3 className="text-gp-navy-900 flex items-center gap-2.5 text-sm font-semibold">
        <span className="border-gp-gold-300 bg-gp-gold-50 text-gp-gold-700 flex size-7 shrink-0 items-center justify-center rounded-[8px] border text-xs font-bold">
          {letter}
        </span>
        {title}
      </h3>
      <div className="mt-3.5">{children}</div>
    </section>
  );
}

function Field({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="min-w-0">
      <p className="text-gp-text-muted text-[11px] font-semibold tracking-[0.04em] uppercase">
        {label}
      </p>
      <p
        dir="auto"
        className="text-gp-navy-900 mt-1 text-sm font-semibold break-words"
      >
        {value || "-"}
      </p>
    </div>
  );
}

function TextBlock({ text }: { text: string }) {
  return (
    <p
      dir="auto"
      className="text-gp-text-secondary text-sm leading-6 break-words whitespace-pre-wrap"
    >
      {text}
    </p>
  );
}

function BandChip({ code, className }: { code: string; className?: string }) {
  const band = bandByCode(code);
  if (!band) return null;
  return (
    <span
      className={cn(
        "inline-flex min-h-6 items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        BAND_TONES[band.code],
        className,
      )}
    >
      {band.label}
    </span>
  );
}

/**
 * Read-only render of the paper "Performance Appraisal Review" form.
 * Sections without content are not rendered, so appraisals created before the
 * paper form existed (status LEGACY) show only what they actually contain.
 */
export function AppraisalPaperView({ review, className }: Props) {
  const isLegacy = review.status === "LEGACY";
  const overallBand = bandForScore(review.overallCurrent);
  const header = review.header;
  const pot = review.potentiality;
  const hasPotentiality = Boolean(
    pot.otherPositions ||
      pot.period ||
      pot.careerDevelopment.length > 0 ||
      pot.proposedGrade,
  );
  const careerLabels = pot.careerDevelopment.map((value) =>
    value === "OTHERS" && pot.careerDevelopmentOther
      ? `Others: ${pot.careerDevelopmentOther}`
      : (labelOf(CAREER_DEVELOPMENT_AREAS, value) ?? value),
  );

  return (
    <div
      id="appraisal-paper"
      className={cn("appraisal-paper space-y-4", className)}
    >
      <Section letter="A" title="Employee Information">
        <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Employee Name" value={review.name} />
          <Field label="Grade" value={header.grade} />
          <Field
            label="Direct Manager"
            value={header.directManager ?? review.managerName}
          />
          <Field label="Line" value={header.line} />
          <Field label="Region" value={header.region ?? review.location} />
          <Field label="Review Period" value={review.period} />
          {header.employmentDate && (
            <Field
              label="Employment Date"
              value={dateText(header.employmentDate)}
            />
          )}
          {header.currentPositionDate && (
            <Field
              label="Date of Current Position"
              value={dateText(header.currentPositionDate)}
            />
          )}
        </div>
      </Section>

      {(review.achievements || review.additionalActivities) && (
        <Section letter="B" title={`Achievements (${review.period})`}>
          <div className="space-y-4">
            {review.achievements && (
              <div>
                <p className="text-gp-text-muted mb-1 text-[11px] font-semibold tracking-[0.04em] uppercase">
                  Quarterly achievements
                </p>
                <TextBlock text={review.achievements} />
              </div>
            )}
            {review.additionalActivities && (
              <div>
                <p className="text-gp-text-muted mb-1 text-[11px] font-semibold tracking-[0.04em] uppercase">
                  Additional activities
                </p>
                <TextBlock text={review.additionalActivities} />
              </div>
            )}
          </div>
        </Section>
      )}

      <Section letter="C" title="Rating Bands">
        <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {APPRAISAL_BANDS.map((band) => (
            <li
              key={band.code}
              className="border-gp-border-subtle rounded-[10px] border p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <BandChip code={band.code} />
                <span className="text-gp-navy-900 text-xs font-bold">
                  {band.code === "U" ? "< 60" : `${band.min} – ${band.max}`}
                </span>
              </div>
              <p className="text-gp-text-muted mt-1.5 text-[11px] leading-4 font-medium">
                {band.definition}
              </p>
            </li>
          ))}
        </ul>
      </Section>

      <Section letter="D" title="Performance Criteria">
        <div className="space-y-5">
          {APPRAISAL_CATEGORIES.map((category) => {
            const rows = review.criteria.filter(
              (criterion) => criterion.categoryId === category.id,
            );
            if (rows.length === 0) return null;
            return (
              <div key={category.id} className="appraisal-paper-category">
                <h4 className="text-gp-navy-850 text-[11px] font-bold tracking-[0.08em] uppercase">
                  {category.number}. {category.title}
                </h4>
                <ul className="mt-2 space-y-2.5">
                  {rows.map((criterion) => {
                    const def = category.criteria.find(
                      (item) => item.key === criterion.key,
                    );
                    return (
                      <li
                        key={criterion.key}
                        className="border-gp-border-subtle rounded-[10px] border p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-gp-navy-900 text-sm font-semibold">
                            {criterion.label}
                          </span>
                          <span className="flex items-center gap-2">
                            <span className="text-gp-navy-900 text-sm font-bold">
                              {criterion.value}
                            </span>
                            <BandChip code={criterion.band} />
                          </span>
                        </div>
                        {def?.description && (
                          <p className="text-gp-text-muted mt-1 text-[11px] leading-4 font-medium">
                            {def.description}
                          </p>
                        )}
                        {criterion.comment && (
                          <p
                            dir="auto"
                            className="text-gp-text-secondary border-gp-gold-300 mt-2 border-l-2 pl-2.5 text-xs leading-5 break-words whitespace-pre-wrap"
                          >
                            {criterion.comment}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </Section>

      <Section letter="E" title="Summary and Overall Evaluation">
        {review.feedbackComments && (
          <div className="mb-4">
            <TextBlock text={review.feedbackComments} />
          </div>
        )}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Field label="Total points" value={String(review.totalPoints)} />
          <Field label="Criteria" value={String(review.criteriaCount)} />
          <Field label="Average" value={formatScore(review.overallCurrent)} />
          <div className="min-w-0">
            <p className="text-gp-text-muted text-[11px] font-semibold tracking-[0.04em] uppercase">
              Overall rating
            </p>
            <div className="mt-1">
              <BandChip code={overallBand.code} />
            </div>
          </div>
        </div>
      </Section>

      {hasPotentiality && (
        <Section letter="F" title="Potentiality">
          <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            <Field
              label="Potential for other positions"
              value={labelOf(POTENTIAL_FOR_OTHER_POSITIONS, pot.otherPositions)}
            />
            <Field
              label="Period"
              value={labelOf(POTENTIAL_PERIODS, pot.period)}
            />
            <Field
              label="Career development"
              value={careerLabels.join(", ") || null}
            />
            <Field label="Proposed grade" value={pot.proposedGrade} />
          </div>
        </Section>
      )}

      {review.futureGoals && (
        <Section letter="G" title="Future Goals">
          <TextBlock text={review.futureGoals} />
        </Section>
      )}

      {!isLegacy && (
        <Section letter="H" title="Comments of Employee">
          {review.employeeComment ? (
            <TextBlock text={review.employeeComment} />
          ) : (
            <p className="text-gp-text-muted text-sm font-medium">
              {review.status === "SUBMITTED"
                ? "Waiting for the employee to acknowledge this appraisal."
                : "No comment was added."}
            </p>
          )}
        </Section>
      )}

      {!isLegacy && (
        <Section letter="I" title="Approvals">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <SignatureBox
              role="District Manager"
              name={review.managerName}
              at={review.appraiserSignedAt}
            />
            <SignatureBox
              role="Employee"
              name={review.status === "SUBMITTED" ? null : review.name}
              at={review.acknowledgedAt}
            />
            <SignatureBox
              role="Country Manager"
              name={review.approvedByName}
              at={review.approvedAt}
            />
          </div>
        </Section>
      )}
    </div>
  );
}

function SignatureBox({
  role,
  name,
  at,
}: {
  role: string;
  name?: string | null;
  at?: string | null;
}) {
  const stamp = dateText(at);
  return (
    <div className="border-gp-border-subtle rounded-[10px] border p-3">
      <p className="text-gp-text-muted text-[11px] font-semibold tracking-[0.04em] uppercase">
        {role}
      </p>
      {name && stamp ? (
        <>
          <p dir="auto" className="text-gp-navy-900 mt-1.5 text-sm font-semibold">
            {name}
          </p>
          <p className="text-gp-text-muted mt-0.5 text-xs font-medium">
            {stamp}
          </p>
        </>
      ) : (
        <p className="text-gp-text-placeholder mt-1.5 text-sm font-medium">
          Pending
        </p>
      )}
    </div>
  );
}
