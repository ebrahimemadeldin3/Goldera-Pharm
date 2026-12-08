import { z } from "zod";
import {
  MAX_COACHING_DOCTORS,
  MAX_COACHING_DOCTOR_NOTE_LENGTH,
} from "../constants";

export const coachingReviewSchema = z.object({
  repId: z.string().min(1, "Medical representative is required"),
  doctors: z
    .array(
      z.object({
        doctorId: z.string().min(1),
        note: z
          .string()
          .max(
            MAX_COACHING_DOCTOR_NOTE_LENGTH,
            `Note must be at most ${MAX_COACHING_DOCTOR_NOTE_LENGTH} characters`,
          )
          .optional(),
      }),
    )
    .min(1, "Select at least one doctor")
    .max(
      MAX_COACHING_DOCTORS,
      `A session can cover at most ${MAX_COACHING_DOCTORS} doctors`,
    )
    .refine(
      (items) => new Set(items.map((item) => item.doctorId)).size === items.length,
      "The same doctor was selected more than once",
    ),
  visitDate: z.date({
    message: "Session date is required",
  }),
  visitDuration: z.string().min(1, "Duration is required"),
  // Optional: each doctor's facility is used when left empty.
  visitLocation: z.string().optional(),
  performanceRating: z
    .number()
    .min(1, "Overall coaching rating is required")
    .max(5, "Overall coaching rating must be between 1 and 5"),
  visitPros: z.string().min(1, "What went well is required"),
  visitCons: z.string().min(1, "Areas for improvement is required"),
  recommendations: z.string().min(1, "Recommendations are required"),
  actionItems: z.string().min(1, "Action items are required"),
  notes: z.string().optional(),
});

export type CoachingReviewFormValues = z.infer<typeof coachingReviewSchema>;
