"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Controller,
  useForm,
  useWatch,
  type Control,
  type FieldErrors,
  type UseFormRegister,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FormDrawer } from "@/components/shared/FormDrawer";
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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  CalendarDays,
  CircleAlert,
  ClipboardCheck,
  Loader2,
  Star,
  UserPlus,
  UserRound,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  createAppraisalSchema,
  type CreateAppraisalFormValues,
} from "../lib/schemas";
import { checkAppraisalExistsAction, createAppraisalAction } from "../api";
import { getManagerTeamAction } from "@/features/team/api";
import type { User } from "@/features/team/lib/types";
import { toast } from "@/lib/utils/toast";
import { OPEN_APPRAISAL_DIALOG_EVENT } from "../lib/events";
import {
  APPRAISAL_BANDS,
  APPRAISAL_CATEGORIES,
  APPRAISAL_CRITERIA_KEYS,
  APPRAISAL_SHORT_TEXT_MAX,
  CAREER_DEVELOPMENT_AREAS,
  POTENTIAL_FOR_OTHER_POSITIONS,
  POTENTIAL_PERIODS,
  PROPOSED_GRADES,
} from "../lib/catalog";
import {
  BAND_TONES,
  averageOf,
  bandForScore,
  formatScore,
  scoreHex,
} from "../lib/bands";
import { selectableQuarters } from "../lib/utils";
import { STATUS_LABELS } from "./AppraisalDetailDialog";
import type {
  AppraisalStatus,
  CreateAppraisalDto,
  CriterionScores,
} from "../lib/types";

// ─── Static config ────────────────────────────────────────────────────────────

const TOTAL_CRITERIA = APPRAISAL_CRITERIA_KEYS.length;

const STEP_NAMES = [
  { number: "01", label: "Context" },
  { number: "02", label: "Criteria" },
  { number: "03", label: "Summary" },
  { number: "04", label: "Potentiality" },
];

function buildDefaults(): CreateAppraisalFormValues {
  return {
    repId: "",
    period: selectableQuarters()[0]?.value ?? "",
    employeeGrade: "",
    directManagerName: "",
    employeeLine: "",
    employeeRegion: "",
    employmentDate: "",
    currentPositionDate: "",
    achievements: "",
    additionalActivities: "",
    scores: {},
    criterionComments: {},
    feedbackComments: "",
    potentialForOtherPositions: "",
    potentialPeriod: "",
    careerDevelopment: [],
    careerDevelopmentOther: "",
    proposedGrade: "",
    futureGoals: "",
  };
}

const selectTriggerBase =
  "h-11 w-full cursor-pointer rounded-[10px] border border-gp-border-control bg-white px-3 text-sm font-medium text-gp-text-primary shadow-none transition-[border-color,background-color,box-shadow,color] duration-[160ms] hover:border-gp-border-default hover:bg-gp-surface-hover focus:border-gp-gold-500 focus:ring-[3px] focus:ring-gp-gold-500/10 data-[state=open]:border-gp-gold-500 data-[state=open]:bg-gp-surface-hover disabled:cursor-not-allowed disabled:opacity-70";
const selectItemClass =
  "text-gp-text-secondary focus:bg-gp-gold-50 focus:text-gp-gold-700 data-[state=checked]:text-gp-text-primary cursor-pointer rounded-[8px] text-sm font-medium";
const selectContentClass =
  "border-gp-border-default shadow-gp-popover text-gp-text-primary max-h-72 rounded-[12px] bg-white";
const fieldLabel =
  "text-gp-navy-800 flex items-center gap-1.5 text-xs font-semibold";
const inputClass =
  "border-gp-border-control bg-gp-surface-control text-gp-navy-900 placeholder:text-gp-text-placeholder hover:border-gp-gold-300 focus-visible:border-gp-gold-500 focus-visible:ring-gp-gold-500/15 h-11 rounded-[10px] px-3.5 text-sm shadow-none";
const textareaClass =
  "appraisal-textarea border-gp-border-control bg-gp-surface-control text-gp-navy-900 placeholder:text-gp-text-placeholder hover:border-gp-gold-300 focus-visible:border-gp-gold-500 focus-visible:ring-gp-gold-500/15 w-full rounded-[10px] px-3.5 py-2.5 text-sm leading-5 shadow-none";

const HEADER_FIELDS = [
  ["employeeGrade", "Grade", "e.g. Grade 5"],
  ["directManagerName", "Direct Manager", "Defaults to you"],
  ["employeeLine", "Line", ""],
  ["employeeRegion", "Region", ""],
] as const;

// ─── Small pieces ─────────────────────────────────────────────────────────────

function StepCard({
  index,
  number,
  title,
  hint,
  headingId,
  setRef,
  children,
}: {
  index: number;
  number: string;
  title: string;
  hint: string;
  headingId: string;
  setRef: (index: number, element: HTMLElement | null) => void;
  children: React.ReactNode;
}) {
  return (
    <section
      ref={(element) => setRef(index, element)}
      aria-labelledby={headingId}
      className="appraisal-form-section border-gp-border-default shadow-gp-card scroll-mt-24 rounded-[16px] border bg-white p-4 sm:p-5"
    >
      <div className="mb-4 flex min-w-0 items-start gap-3">
        <span className="border-gp-gold-300 bg-gp-gold-50 text-gp-gold-700 flex size-8 shrink-0 items-center justify-center rounded-[9px] border text-xs font-bold">
          {number}
        </span>
        <div className="min-w-0">
          <h3
            id={headingId}
            className="text-gp-navy-850 text-[11px] font-bold tracking-[0.08em] uppercase"
          >
            {title}
          </h3>
          <p className="text-gp-text-muted mt-0.5 text-xs leading-5 font-medium">
            {hint}
          </p>
        </div>
      </div>
      {children}
    </section>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-gp-danger text-xs font-medium">
      {message}
    </p>
  );
}

function BandChip({ score }: { score: number | undefined }) {
  if (score === undefined)
    return (
      <span className="border-gp-border-control bg-gp-surface-subtle text-gp-text-muted inline-flex min-h-6 items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold">
        Not rated
      </span>
    );
  const band = bandForScore(score);
  return (
    <span
      className={cn(
        "inline-flex min-h-6 items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        BAND_TONES[band.code],
      )}
    >
      {band.label}
    </span>
  );
}

function CriterionRow({
  control,
  name,
  label,
  description,
  error,
  commentError,
}: {
  control: Control<CreateAppraisalFormValues>;
  name: string;
  label: string;
  description: string;
  error?: string;
  commentError?: string;
}) {
  return (
    <div
      data-field={`scores.${name}`}
      className={cn(
        "border-gp-border-subtle space-y-2.5 rounded-[10px] border bg-white p-3",
        error && "border-gp-danger-border",
      )}
    >
      <div>
        <p className="text-gp-navy-800 text-[13px] font-semibold">{label}</p>
        {description && (
          <p className="text-gp-text-muted mt-0.5 text-[11px] leading-4 font-medium">
            {description}
          </p>
        )}
      </div>
      <Controller
        control={control}
        name={`scores.${name}`}
        render={({ field }) => {
          const value = field.value as number | undefined;
          return (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <input
                type="range"
                min={0}
                max={100}
                value={value ?? 50}
                onChange={(event) => field.onChange(+event.target.value)}
                // A click on the thumb without moving it still counts as rating.
                onPointerUp={(event) => {
                  if (value === undefined)
                    field.onChange(+event.currentTarget.value);
                }}
                onKeyDown={(event) => {
                  if (value === undefined && event.key.startsWith("Arrow"))
                    field.onChange(50);
                }}
                className={cn(
                  "appraisal-slider min-w-32 flex-1 cursor-pointer",
                  value === undefined && "opacity-50",
                )}
                style={{
                  background:
                    value === undefined
                      ? "var(--gp-border-subtle)"
                      : `linear-gradient(90deg,${scoreHex(value)} ${value}%, var(--gp-border-subtle) ${value}%)`,
                }}
                aria-label={`${label} score`}
              />
              <Input
                type="number"
                min={0}
                max={100}
                step={1}
                inputMode="numeric"
                placeholder="–"
                value={value ?? ""}
                onChange={(event) => {
                  const raw = event.target.value;
                  if (raw === "") return field.onChange(undefined);
                  const n = Math.round(Number(raw));
                  field.onChange(
                    Number.isFinite(n)
                      ? Math.min(100, Math.max(0, n))
                      : undefined,
                  );
                }}
                onBlur={field.onBlur}
                className="border-gp-border-control text-gp-navy-900 focus-visible:border-gp-gold-500 focus-visible:ring-gp-gold-500/10 w-16 text-center text-sm font-semibold shadow-none"
                aria-label={`${label} score value`}
                aria-invalid={Boolean(error)}
              />
              <BandChip score={value} />
            </div>
          );
        }}
      />
      <FieldError message={error} />
      <Controller
        control={control}
        name={`criterionComments.${name}`}
        render={({ field }) => (
          <Textarea
            dir="auto"
            rows={2}
            value={(field.value as string | undefined) ?? ""}
            onChange={field.onChange}
            onBlur={field.onBlur}
            placeholder="Comment (optional)"
            aria-label={`${label} comment`}
            className={cn(textareaClass, "min-h-14 text-[13px]")}
          />
        )}
      />
      <FieldError message={commentError} />
    </div>
  );
}

function useScores(control: Control<CreateAppraisalFormValues>) {
  const scores = useWatch({ control, name: "scores" }) as Record<
    string,
    number | undefined
  >;
  return APPRAISAL_CRITERIA_KEYS.map((key) => scores?.[key]).filter(
    (value): value is number => typeof value === "number",
  );
}

/** Live overall preview. The server recomputes the stored result on save. */
function LiveOverall({
  control,
}: {
  control: Control<CreateAppraisalFormValues>;
}) {
  const rated = useScores(control);
  const complete = rated.length === TOTAL_CRITERIA;
  const total = rated.reduce((sum, value) => sum + value, 0);
  const average = averageOf(rated);
  const band = bandForScore(average);

  return (
    <div className="border-gp-border-subtle bg-gp-surface-subtle/50 rounded-[14px] border p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Star
            className="text-gp-gold-600 size-4 shrink-0"
            aria-hidden="true"
          />
          <p className="text-gp-navy-900 text-sm font-semibold">
            Overall Evaluation
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-gp-navy-900 text-2xl leading-none font-bold">
            {rated.length ? formatScore(average) : "–"}
          </span>
          {rated.length > 0 && (
            <span
              className={cn(
                "rounded-full border px-3 py-0.5 text-xs font-semibold",
                BAND_TONES[band.code],
              )}
            >
              {band.label}
            </span>
          )}
        </div>
      </div>
      <div
        className="bg-gp-border-subtle mt-4 h-2.5 w-full overflow-hidden rounded-full"
        aria-hidden="true"
      >
        <div
          className="h-full rounded-full"
          style={{
            width: `${Math.min(100, average)}%`,
            background: scoreHex(average),
          }}
        />
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-3 text-center">
        <div>
          <dt className="text-gp-text-muted text-[11px] font-semibold uppercase">
            Total points
          </dt>
          <dd className="text-gp-navy-900 text-sm font-bold">{total}</dd>
        </div>
        <div>
          <dt className="text-gp-text-muted text-[11px] font-semibold uppercase">
            Rated
          </dt>
          <dd className="text-gp-navy-900 text-sm font-bold">
            {rated.length}/{TOTAL_CRITERIA}
          </dd>
        </div>
        <div>
          <dt className="text-gp-text-muted text-[11px] font-semibold uppercase">
            Average
          </dt>
          <dd className="text-gp-navy-900 text-sm font-bold">
            {rated.length ? formatScore(average) : "–"}
          </dd>
        </div>
      </dl>
      {!complete && (
        <p className="text-gp-warning mt-3 text-xs font-medium">
          Rate all {TOTAL_CRITERIA} criteria to submit.
        </p>
      )}
    </div>
  );
}

function RatedCounter({
  control,
}: {
  control: Control<CreateAppraisalFormValues>;
}) {
  const rated = useScores(control).length;
  return (
    <p className="text-gp-text-muted text-xs font-medium" aria-live="polite">
      <span
        className={cn(
          "font-bold",
          rated === TOTAL_CRITERIA ? "text-gp-success" : "text-gp-navy-900",
        )}
      >
        {rated}/{TOTAL_CRITERIA}
      </span>{" "}
      criteria rated
    </p>
  );
}

function CareerOther({
  control,
  register,
  error,
}: {
  control: Control<CreateAppraisalFormValues>;
  register: UseFormRegister<CreateAppraisalFormValues>;
  error?: string;
}) {
  const selected = useWatch({ control, name: "careerDevelopment" });
  if (!selected?.includes("OTHERS")) return null;
  return (
    <div className="space-y-1.5">
      <Input
        dir="auto"
        maxLength={APPRAISAL_SHORT_TEXT_MAX}
        placeholder="Describe the other area"
        aria-label="Other career development area"
        className={inputClass}
        {...register("careerDevelopmentOther")}
      />
      <FieldError message={error} />
    </div>
  );
}

function ChoiceSelect({
  control,
  name,
  options,
}: {
  control: Control<CreateAppraisalFormValues>;
  name: "potentialForOtherPositions" | "potentialPeriod" | "proposedGrade";
  options: readonly { value: string; label: string }[];
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Select
          value={field.value || "none"}
          onValueChange={(v) => field.onChange(v === "none" ? "" : v)}
        >
          <SelectTrigger className={selectTriggerBase}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent className={selectContentClass}>
            <SelectItem value="none" className={selectItemClass}>
              Not specified
            </SelectItem>
            {options.map((o) => (
              <SelectItem
                key={o.value}
                value={o.value}
                className={selectItemClass}
              >
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    />
  );
}

function firstErrorPath(errors: unknown, prefix = ""): string | null {
  if (!errors || typeof errors !== "object") return null;
  const record = errors as Record<string, unknown>;
  if (typeof record.message === "string" && "type" in record) return prefix;
  for (const key of Object.keys(record)) {
    if (key === "ref") continue;
    const found = firstErrorPath(record[key], prefix ? `${prefix}.${key}` : key);
    if (found) return found;
  }
  return null;
}

function dateOnly(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function clean(value: string) {
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function NewAppraisalDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [activeStep, setActiveStep] = useState(0);
  const [reps, setReps] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  // Existing appraisal for the selected employee + quarter (early duplicate check)
  const [duplicate, setDuplicate] = useState<{
    key: string;
    quarter: string;
    status: AppraisalStatus;
  } | null>(null);

  const bodyRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLSpanElement>(null);
  const activeStepRef = useRef(0);
  const stepRefs = useRef<(HTMLElement | null)[]>([]);
  const setStepRef = (index: number, element: HTMLElement | null) => {
    stepRefs.current[index] = element;
  };

  const {
    control,
    handleSubmit,
    reset,
    register,
    setValue,
    getValues,
    formState: { errors, isDirty },
  } = useForm<CreateAppraisalFormValues>({
    resolver: zodResolver(createAppraisalSchema),
    defaultValues: buildDefaults(),
  });

  const watchedRepId = useWatch({ control, name: "repId" });
  const watchedPeriod = useWatch({ control, name: "period" });
  const selectionKey = `${watchedRepId}|${watchedPeriod}`;
  // The warning only counts while it belongs to the current selection, so it
  // clears at once when the employee or quarter changes.
  const activeDuplicate =
    duplicate && duplicate.key === selectionKey ? duplicate : null;

  useEffect(() => {
    if (!watchedRepId || !watchedPeriod) return;
    let cancelled = false;
    checkAppraisalExistsAction(watchedRepId, watchedPeriod).then((result) => {
      if (cancelled) return;
      setDuplicate(
        result.success && result.exists && result.status
          ? {
              key: `${watchedRepId}|${watchedPeriod}`,
              quarter: result.quarter ?? "",
              status: result.status,
            }
          : null,
      );
    });
    return () => {
      cancelled = true;
    };
  }, [watchedRepId, watchedPeriod]);

  const scoreErrors = (errors.scores ?? {}) as Record<
    string,
    { message?: string } | undefined
  >;
  const commentErrors = (errors.criterionComments ?? {}) as Record<
    string,
    { message?: string } | undefined
  >;

  function handleBodyScroll() {
    const body = bodyRef.current;
    const bar = progressRef.current;
    if (!body || !bar) return;
    const maxScroll = body.scrollHeight - body.clientHeight;
    const ratio = maxScroll > 0 ? Math.min(1, body.scrollTop / maxScroll) : 0;
    bar.style.width = `${Math.round(ratio * 100)}%`;

    let active = 0;
    for (let i = 0; i < stepRefs.current.length; i++) {
      const el = stepRefs.current[i];
      if (el && el.offsetTop - body.scrollTop <= 96) active = i;
    }
    if (active !== activeStepRef.current) {
      activeStepRef.current = active;
      setActiveStep(active);
    }
  }

  function scrollToStep(index: number) {
    if (index > 0 && activeDuplicate) return;
    const body = bodyRef.current;
    const el = stepRefs.current[index];
    if (!body || !el) return;
    body.scrollTo({ top: el.offsetTop - 80, behavior: "smooth" });
  }

  function resetAll() {
    reset(buildDefaults());
    setDuplicate(null);
    activeStepRef.current = 0;
    setActiveStep(0);
  }

  function closeAndReset() {
    setOpen(false);
    resetAll();
  }

  // Closing (X, Esc, overlay, Cancel) asks first when there is unsaved input.
  function requestClose() {
    if (isDirty && !isPending) {
      setConfirmDiscardOpen(true);
      return;
    }
    closeAndReset();
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      requestClose();
      return;
    }
    setOpen(true);
  }

  useEffect(() => {
    function onRequestOpen() {
      setOpen(true);
    }
    window.addEventListener(OPEN_APPRAISAL_DIALOG_EVENT, onRequestOpen);
    return () =>
      window.removeEventListener(OPEN_APPRAISAL_DIALOG_EVENT, onRequestOpen);
  }, []);

  useEffect(() => {
    if (!open) return;
    setIsLoading(true);
    // Load ALL reps (not the default first page of 10).
    getManagerTeamAction("MEDICAL_REP", 1, 1000)
      .then((r) => {
        if (r.success && r.medicalReps) setReps(r.medicalReps);
      })
      .catch(() => toast.error({ title: "Failed to load team" }))
      .finally(() => setIsLoading(false));
  }, [open]);

  function onRepChange(repId: string) {
    setValue("repId", repId, { shouldValidate: true, shouldDirty: true });
    const rep = reps.find((item) => item.id === repId);
    if (!rep) return;
    // Prefill the header from HR data (all fields stay editable).
    setValue("employmentDate", dateOnly(rep.dateOfRecruitment));
    setValue(
      "employeeRegion",
      rep.region?.subRegion?.name || rep.region?.name || "",
    );
  }

  function onInvalid(formErrors: FieldErrors<CreateAppraisalFormValues>) {
    const unrated = APPRAISAL_CRITERIA_KEYS.filter(
      (key) => typeof getValues(`scores.${key}`) !== "number",
    ).length;
    toast.error({
      title: "Please complete the form",
      description:
        unrated > 0
          ? `${unrated} of ${TOTAL_CRITERIA} criteria still need a rating.`
          : "Some fields need attention.",
    });
    const path = firstErrorPath(formErrors);
    if (!path) return;
    const target = bodyRef.current?.querySelector<HTMLElement>(
      `[data-field="${path}"], [name="${path}"]`,
    );
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
    target
      ?.querySelector<HTMLElement>("input,textarea,button")
      ?.focus({ preventScroll: true });
  }

  function onSubmit(values: CreateAppraisalFormValues) {
    if (activeDuplicate) return;
    const scores = Object.fromEntries(
      APPRAISAL_CRITERIA_KEYS.map((key) => [key, values.scores[key]]),
    ) as CriterionScores;
    const criterionComments = Object.fromEntries(
      APPRAISAL_CRITERIA_KEYS.flatMap((key) => {
        const text = clean(values.criterionComments[key] ?? "");
        return text ? [[key, text]] : [];
      }),
    );
    const payload: CreateAppraisalDto = {
      repId: values.repId,
      period: values.period,
      scores,
      criterionComments,
      employeeGrade: clean(values.employeeGrade),
      directManagerName: clean(values.directManagerName),
      employeeLine: clean(values.employeeLine),
      employeeRegion: clean(values.employeeRegion),
      employmentDate: clean(values.employmentDate),
      currentPositionDate: clean(values.currentPositionDate),
      achievements: clean(values.achievements),
      additionalActivities: clean(values.additionalActivities),
      feedbackComments: clean(values.feedbackComments),
      potentialForOtherPositions: clean(values.potentialForOtherPositions),
      potentialPeriod: clean(values.potentialPeriod),
      careerDevelopment: values.careerDevelopment,
      careerDevelopmentOther: values.careerDevelopment.includes("OTHERS")
        ? clean(values.careerDevelopmentOther)
        : undefined,
      proposedGrade: clean(values.proposedGrade),
      futureGoals: clean(values.futureGoals),
    };

    startTransition(async () => {
      const result = await createAppraisalAction(payload);
      if (result.success) {
        toast.success({ title: "Appraisal created successfully" });
        setOpen(false);
        resetAll();
        router.refresh();
      } else {
        toast.error({
          title: "Couldn't create appraisal",
          description: result.error?.message,
        });
      }
    });
  }

  const quarters = selectableQuarters();

  return (
    <>
    <FormDrawer
      open={open}
      onOpenChange={handleOpenChange}
      trigger={
        <Button className="appraisal-add-trigger group bg-gp-navy-900 hover:bg-gp-navy-900/95 focus-visible:ring-gp-gold-500/25 h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-transparent px-4 text-sm font-semibold text-white shadow-[0_8px_18px_rgba(16,29,54,0.18)] transition-[filter,box-shadow,transform] duration-[170ms] hover:-translate-y-px hover:shadow-[0_10px_24px_rgba(16,29,54,0.22)] focus-visible:ring-[3px] focus-visible:outline-none active:translate-y-0 active:scale-[0.98] motion-reduce:transition-none motion-reduce:hover:translate-y-0">
          <UserPlus
            className="appraisal-add-icon text-gp-gold-500 size-4"
            aria-hidden="true"
          />
          New Appraisal
        </Button>
      }
      title="New Performance Appraisal"
      eyebrow="New Appraisal"
      description="Create and document an employee review."
      icon={<ClipboardCheck className="size-5" aria-hidden="true" />}
      width="xl"
      bodyClassName="flex flex-col overflow-hidden bg-white p-0"
      closeLabel="Close new appraisal drawer"
    >
      {isLoading ? (
        <div className="flex min-h-64 flex-col items-center justify-center gap-3 bg-white">
          <span className="bg-gp-gold-50 text-gp-gold-700 flex size-11 items-center justify-center rounded-full">
            <Loader2 className="size-5 animate-spin" aria-hidden="true" />
          </span>
          <p className="text-gp-text-muted text-sm font-medium">
            Loading your team...
          </p>
        </div>
      ) : (
        <>
          <div className="border-gp-border-subtle flex flex-col gap-2.5 border-b bg-white px-5 py-3 sm:px-6">
            <div className="flex items-center justify-between gap-3">
              <p
                className="text-gp-navy-900 text-sm font-semibold"
                aria-live="polite"
              >
                {STEP_NAMES[activeStep].number} · {STEP_NAMES[activeStep].label}
              </p>
              <p className="text-gp-gold-700 text-xs font-bold">
                Step {activeStep + 1} of {STEP_NAMES.length}
              </p>
            </div>
            <div
              className="bg-gp-border-subtle h-1.5 w-full overflow-hidden rounded-full"
              aria-hidden="true"
            >
              <span
                ref={progressRef}
                className="bg-gp-gold-500 block h-full rounded-full transition-[width] duration-[220ms] ease-out motion-reduce:transition-none"
                style={{ width: "0%" }}
              />
            </div>
            <div className="grid grid-cols-4 gap-2">
              {STEP_NAMES.map((step, index) => (
                <button
                  key={step.number}
                  type="button"
                  onClick={() => scrollToStep(index)}
                  disabled={index > 0 && Boolean(activeDuplicate)}
                  aria-current={activeStep === index ? "step" : undefined}
                  aria-label={`Go to step ${step.number} ${step.label}`}
                  className={cn(
                    "h-8 cursor-pointer rounded-[9px] border text-xs font-bold transition-[background-color,border-color,color] duration-[160ms] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none",
                    activeStep === index
                      ? "border-gp-gold-300 bg-gp-gold-50 text-gp-gold-700"
                      : "border-gp-border-subtle bg-gp-surface-control text-gp-text-muted hover:border-gp-gold-300 hover:text-gp-gold-700",
                  )}
                >
                  {step.number} {step.label}
                </button>
              ))}
            </div>
          </div>

          <form
            id="new-appraisal-form"
            // eslint-disable-next-line react-hooks/refs -- the submit handlers only touch refs on events, never during render
            onSubmit={handleSubmit(onSubmit, onInvalid)}
            className="min-h-0 flex-1"
            noValidate
          >
            <div
              ref={bodyRef}
              onScroll={handleBodyScroll}
              className="bg-gp-surface-subtle h-full min-h-0 space-y-4 overflow-y-auto p-4 sm:p-5"
            >
              {/* 01 Context: A) header, B) achievements */}
              <StepCard
                index={0}
                number="01"
                title="Employee & Review Context"
                hint="Employee, review quarter, header details and achievements."
                headingId="appraisal-step-context-heading"
                setRef={setStepRef}
              >
                <div className="grid gap-4 sm:grid-cols-2 sm:items-start">
                  <div className="min-w-0 space-y-1.5" data-field="repId">
                    <label className={fieldLabel}>
                      <UserRound
                        className="text-gp-gold-600 size-4"
                        aria-hidden="true"
                      />
                      Employee Name
                    </label>
                    <Controller
                      control={control}
                      name="repId"
                      render={({ field }) => (
                        <Select
                          onValueChange={onRepChange}
                          value={field.value}
                        >
                          <SelectTrigger
                            className={cn(selectTriggerBase, "pl-10")}
                            aria-invalid={Boolean(errors.repId)}
                          >
                            <UserRound
                              className="text-gp-text-placeholder pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                              aria-hidden="true"
                            />
                            <SelectValue placeholder="Choose an employee..." />
                          </SelectTrigger>
                          <SelectContent className={selectContentClass}>
                            {reps.map((r) => (
                              <SelectItem
                                key={r.id}
                                value={r.id}
                                className={selectItemClass}
                              >
                                {r.name}
                                {r.vacation?.onVacation ? (
                                  <span className="ml-2 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                                    On vacation
                                  </span>
                                ) : null}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                    <FieldError message={errors.repId?.message} />
                  </div>
                  <div className="min-w-0 space-y-1.5" data-field="period">
                    <label className={fieldLabel}>
                      <CalendarDays
                        className="text-gp-gold-600 size-4"
                        aria-hidden="true"
                      />
                      Review Quarter
                    </label>
                    <Controller
                      control={control}
                      name="period"
                      render={({ field }) => (
                        <Select
                          onValueChange={field.onChange}
                          value={field.value}
                        >
                          <SelectTrigger
                            className={cn(selectTriggerBase, "pl-10")}
                          >
                            <CalendarDays
                              className="text-gp-text-placeholder pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                              aria-hidden="true"
                            />
                            <SelectValue placeholder="Choose a quarter..." />
                          </SelectTrigger>
                          <SelectContent className={selectContentClass}>
                            {quarters.map((q) => (
                              <SelectItem
                                key={q.value}
                                value={q.value}
                                className={selectItemClass}
                              >
                                {q.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                    <p className="text-gp-text-muted text-xs">
                      Quarters use Saudi Arabia time (Asia/Riyadh).
                    </p>
                    <FieldError message={errors.period?.message} />
                  </div>

                  {activeDuplicate && (
                    <div
                      role="alert"
                      className="border-gp-warning-border bg-gp-warning-soft text-gp-warning flex items-start gap-2.5 rounded-[10px] border px-3.5 py-3 sm:col-span-2"
                    >
                      <CircleAlert
                        className="mt-0.5 size-4 shrink-0"
                        aria-hidden="true"
                      />
                      <p className="text-sm leading-5 font-medium">
                        <span className="font-semibold">
                          {reps.find((r) => r.id === watchedRepId)?.name ??
                            "This employee"}
                        </span>{" "}
                        already has an appraisal for {activeDuplicate.quarter}{" "}
                        ({STATUS_LABELS[activeDuplicate.status]}). Choose
                        another employee or quarter to continue.
                      </p>
                    </div>
                  )}

                  {HEADER_FIELDS.map(([name, label, placeholder]) => (
                    <div key={name} className="min-w-0 space-y-1.5">
                      <label
                        htmlFor={`appraisal-${name}`}
                        className={fieldLabel}
                      >
                        {label}{" "}
                        <span className="text-gp-text-placeholder font-medium">
                          (optional)
                        </span>
                      </label>
                      <Input
                        id={`appraisal-${name}`}
                        dir="auto"
                        maxLength={APPRAISAL_SHORT_TEXT_MAX}
                        placeholder={placeholder}
                        className={inputClass}
                        {...register(name)}
                      />
                      <FieldError message={errors[name]?.message} />
                    </div>
                  ))}
                  <div className="min-w-0 space-y-1.5">
                    <label
                      htmlFor="appraisal-employmentDate"
                      className={fieldLabel}
                    >
                      Employment Date
                    </label>
                    <Input
                      id="appraisal-employmentDate"
                      type="date"
                      className={inputClass}
                      {...register("employmentDate")}
                    />
                    <FieldError message={errors.employmentDate?.message} />
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <label
                      htmlFor="appraisal-currentPositionDate"
                      className={fieldLabel}
                    >
                      Date of Current Position{" "}
                      <span className="text-gp-text-placeholder font-medium">
                        (optional)
                      </span>
                    </label>
                    <Input
                      id="appraisal-currentPositionDate"
                      type="date"
                      className={inputClass}
                      {...register("currentPositionDate")}
                    />
                    <FieldError message={errors.currentPositionDate?.message} />
                  </div>
                </div>

                <div className="mt-5 space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="appraisal-achievements"
                      className={fieldLabel}
                    >
                      Quarterly achievements{" "}
                      <span className="text-gp-text-placeholder font-medium">
                        (optional)
                      </span>
                    </label>
                    <Textarea
                      id="appraisal-achievements"
                      dir="auto"
                      placeholder="Achievements for the selected quarter..."
                      className={cn(textareaClass, "min-h-24")}
                      {...register("achievements")}
                    />
                    <FieldError message={errors.achievements?.message} />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="appraisal-additionalActivities"
                      className={fieldLabel}
                    >
                      Additional activities{" "}
                      <span className="text-gp-text-placeholder font-medium">
                        (optional)
                      </span>
                    </label>
                    <Textarea
                      id="appraisal-additionalActivities"
                      dir="auto"
                      className={cn(textareaClass, "min-h-20")}
                      {...register("additionalActivities")}
                    />
                    <FieldError
                      message={errors.additionalActivities?.message}
                    />
                  </div>
                </div>
              </StepCard>

              {/* 02 Criteria */}
              <StepCard
                index={1}
                number="02"
                title="Performance Criteria"
                hint={`Rate each of the ${TOTAL_CRITERIA} criteria from 0 to 100. Every criterion must be rated.`}
                headingId="appraisal-step-criteria-heading"
                setRef={setStepRef}
              >
                <ul className="border-gp-border-subtle bg-gp-surface-subtle/50 mb-4 grid gap-1.5 rounded-[12px] border p-3 text-[11px] font-medium sm:grid-cols-2">
                  {APPRAISAL_BANDS.map((band) => (
                    <li key={band.code} className="flex items-center gap-2">
                      <span
                        className={cn(
                          "inline-flex min-w-[7.5rem] justify-center rounded-full border px-2 py-0.5 font-semibold",
                          BAND_TONES[band.code],
                        )}
                      >
                        {band.label}
                      </span>
                      <span className="text-gp-text-muted">
                        {band.code === "U"
                          ? "below 60"
                          : `${band.min}–${band.max}`}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="space-y-4">
                  {APPRAISAL_CATEGORIES.map((category) => (
                    <div
                      key={category.id}
                      className="border-gp-border-subtle bg-gp-surface-subtle/50 space-y-3 rounded-[12px] border p-3.5 sm:p-4"
                    >
                      <div className="flex items-center gap-2">
                        <span className="bg-gp-navy-900 text-gp-gold-500 flex size-6 shrink-0 items-center justify-center rounded-md text-[11px] font-bold">
                          {category.number}
                        </span>
                        <h4 className="text-gp-navy-900 text-[13px] leading-5 font-semibold">
                          {category.title}
                        </h4>
                      </div>
                      {category.criteria.map((criterion) => (
                        <CriterionRow
                          key={criterion.key}
                          control={control}
                          name={criterion.key}
                          label={criterion.label}
                          description={criterion.description}
                          error={scoreErrors[criterion.key]?.message}
                          commentError={commentErrors[criterion.key]?.message}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              </StepCard>

              {/* 03 Summary and overall evaluation */}
              <StepCard
                index={2}
                number="03"
                title="Summary and Overall Evaluation"
                hint="The overall score is the average of all criteria."
                headingId="appraisal-step-summary-heading"
                setRef={setStepRef}
              >
                <LiveOverall control={control} />
                <div className="mt-4 space-y-1.5">
                  <label htmlFor="appraisal-feedback" className={fieldLabel}>
                    Summary and Overall Evaluation{" "}
                    <span className="text-gp-text-placeholder font-medium">
                      (optional)
                    </span>
                  </label>
                  <Textarea
                    id="appraisal-feedback"
                    dir="auto"
                    placeholder="Summarise the employee's performance..."
                    className={cn(textareaClass, "min-h-28")}
                    {...register("feedbackComments")}
                  />
                  <FieldError message={errors.feedbackComments?.message} />
                </div>
              </StepCard>

              {/* 04 Potentiality and future goals */}
              <StepCard
                index={3}
                number="04"
                title="Potentiality & Future Goals"
                hint="All fields in this step are optional."
                headingId="appraisal-step-potential-heading"
                setRef={setStepRef}
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className={fieldLabel}>
                      Potential for other positions
                    </label>
                    <ChoiceSelect
                      control={control}
                      name="potentialForOtherPositions"
                      options={POTENTIAL_FOR_OTHER_POSITIONS}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className={fieldLabel}>Period</label>
                    <ChoiceSelect
                      control={control}
                      name="potentialPeriod"
                      options={POTENTIAL_PERIODS}
                    />
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <p className={fieldLabel}>Career development</p>
                    <Controller
                      control={control}
                      name="careerDevelopment"
                      render={({ field }) => (
                        <div className="flex flex-wrap gap-x-5 gap-y-2.5">
                          {CAREER_DEVELOPMENT_AREAS.map((area) => {
                            const checked = field.value.includes(area.value);
                            return (
                              <label
                                key={area.value}
                                className="text-gp-navy-800 flex cursor-pointer items-center gap-2 text-sm font-medium"
                              >
                                <Checkbox
                                  checked={checked}
                                  onCheckedChange={(next) =>
                                    field.onChange(
                                      next
                                        ? [...field.value, area.value]
                                        : field.value.filter(
                                            (v) => v !== area.value,
                                          ),
                                    )
                                  }
                                />
                                {area.label}
                              </label>
                            );
                          })}
                        </div>
                      )}
                    />
                    <CareerOther
                      control={control}
                      register={register}
                      error={errors.careerDevelopmentOther?.message}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className={fieldLabel}>Proposed grade</label>
                    <ChoiceSelect
                      control={control}
                      name="proposedGrade"
                      options={PROPOSED_GRADES.map((grade) => ({
                        value: grade,
                        label: grade,
                      }))}
                    />
                  </div>
                </div>
                <div className="mt-5 space-y-1.5">
                  <label htmlFor="appraisal-futureGoals" className={fieldLabel}>
                    Future goals and suggested improvements{" "}
                    <span className="text-gp-text-placeholder font-medium">
                      (optional)
                    </span>
                  </label>
                  <Textarea
                    id="appraisal-futureGoals"
                    dir="auto"
                    className={cn(textareaClass, "min-h-28")}
                    {...register("futureGoals")}
                  />
                  <FieldError message={errors.futureGoals?.message} />
                </div>
              </StepCard>
            </div>
          </form>

          <footer className="border-gp-border-subtle sticky bottom-0 z-10 flex flex-col gap-3 border-t bg-white/95 px-4 py-3.5 backdrop-blur sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <RatedCounter control={control} />
            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center">
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                className="border-gp-border-default text-gp-text-secondary hover:border-gp-border-control hover:bg-gp-surface-control hover:text-gp-text-primary focus-visible:ring-gp-gold-500/15 h-11 cursor-pointer rounded-[10px] px-5 text-sm font-semibold transition-[background-color,border-color,color,transform] duration-[160ms] hover:-translate-y-px focus-visible:ring-[3px] focus-visible:outline-none motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                onClick={requestClose}
              >
                Cancel
              </Button>
              <Button
                form="new-appraisal-form"
                type="submit"
                disabled={isPending || Boolean(activeDuplicate)}
                className="appraisal-save gp-primary-action border-gp-navy-900 bg-gp-navy-900 hover:bg-gp-navy-900/95 focus-visible:ring-gp-gold-500/25 h-11 cursor-pointer rounded-[10px] border px-5 text-sm font-semibold text-white shadow-[0_8px_18px_rgba(16,29,54,0.18)] transition-[box-shadow,transform,background-color] duration-[170ms] hover:-translate-y-px hover:shadow-[0_10px_24px_rgba(16,29,54,0.22)] focus-visible:ring-[3px] focus-visible:outline-none active:translate-y-0 active:scale-[0.98] disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-65 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                {isPending ? (
                  <>
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                    Submitting...
                  </>
                ) : (
                  <>
                    <UserPlus className="size-4" aria-hidden="true" />
                    Submit Appraisal
                  </>
                )}
              </Button>
            </div>
          </footer>
        </>
      )}
    </FormDrawer>
    <AlertDialog
      open={confirmDiscardOpen}
      onOpenChange={setConfirmDiscardOpen}
    >
      <AlertDialogContent className="border-gp-border-default shadow-gp-dialog rounded-[14px] border bg-white">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-gp-navy-900">
            Discard this appraisal?
          </AlertDialogTitle>
          <AlertDialogDescription className="text-gp-text-muted">
            You have unsaved changes. If you close now, everything you entered
            will be lost.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="rounded-[10px]">
            Keep editing
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              setConfirmDiscardOpen(false);
              closeAndReset();
            }}
            className="bg-gp-navy-900 hover:bg-gp-navy-900/95 rounded-[10px] text-white"
          >
            Discard
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}
