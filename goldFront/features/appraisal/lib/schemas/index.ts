import { z } from "zod";
import {
  APPRAISAL_CRITERIA_KEYS,
  APPRAISAL_SHORT_TEXT_MAX,
  APPRAISAL_TEXT_MAX,
  CAREER_DEVELOPMENT_AREAS,
  CRITERION_COMMENT_MAX,
  POTENTIAL_FOR_OTHER_POSITIONS,
  POTENTIAL_PERIODS,
  PROPOSED_GRADES,
} from "../catalog";

// A criterion must be rated explicitly: `undefined` means "not rated yet".
const scoreField = z
  .number({ error: "Rate this criterion (0–100)" })
  .int("Use a whole number")
  .min(0, "Minimum is 0")
  .max(100, "Maximum is 100");

const shortText = z
  .string()
  .max(APPRAISAL_SHORT_TEXT_MAX, `Max ${APPRAISAL_SHORT_TEXT_MAX} characters`);
const longText = z
  .string()
  .max(APPRAISAL_TEXT_MAX, `Max ${APPRAISAL_TEXT_MAX} characters`);
const dateText = z
  .string()
  .refine((value) => value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value), {
    message: "Use a valid date",
  });

const CRITERION_SHAPE = Object.fromEntries(
  APPRAISAL_CRITERIA_KEYS.map((key) => [key, scoreField]),
) as Record<string, typeof scoreField>;

const COMMENT_SHAPE = Object.fromEntries(
  APPRAISAL_CRITERIA_KEYS.map((key) => [
    key,
    z
      .string()
      .max(CRITERION_COMMENT_MAX, `Max ${CRITERION_COMMENT_MAX} characters`)
      .optional(),
  ]),
);

const choice = (values: readonly string[]) =>
  z.union([z.literal(""), z.enum(values as [string, ...string[]])]);

/**
 * Create-appraisal form (paper "Performance Appraisal Review").
 * `scores` holds the 18 criteria; the overall result is computed by the server.
 */
export const createAppraisalSchema = z
  .object({
    repId: z.string().uuid("Choose an employee"),
    period: z.string().regex(/^\d{4}-Q[1-4]$/, "Choose a review quarter"),
    // A) header snapshot (editable, prefilled from HR data)
    employeeGrade: shortText,
    directManagerName: shortText,
    employeeLine: shortText,
    employeeRegion: shortText,
    employmentDate: dateText,
    currentPositionDate: dateText,
    // B)
    achievements: longText,
    additionalActivities: longText,
    // D)
    scores: z.object(CRITERION_SHAPE),
    criterionComments: z.object(COMMENT_SHAPE),
    // E)
    feedbackComments: longText,
    // F)
    potentialForOtherPositions: choice(
      POTENTIAL_FOR_OTHER_POSITIONS.map((o) => o.value),
    ),
    potentialPeriod: choice(POTENTIAL_PERIODS.map((o) => o.value)),
    careerDevelopment: z.array(
      z.enum(CAREER_DEVELOPMENT_AREAS.map((o) => o.value) as [string, ...string[]]),
    ),
    careerDevelopmentOther: shortText,
    proposedGrade: choice(PROPOSED_GRADES),
    // G)
    futureGoals: longText,
  })
  .refine(
    (values) =>
      values.careerDevelopmentOther.trim() === "" ||
      values.careerDevelopment.includes("OTHERS"),
    {
      path: ["careerDevelopmentOther"],
      message: "Select 'Others' to describe another area",
    },
  );

export type CreateAppraisalFormValues = z.input<typeof createAppraisalSchema>;
