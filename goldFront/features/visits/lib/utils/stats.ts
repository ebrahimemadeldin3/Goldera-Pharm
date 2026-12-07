import { getSaudiCalendarDate } from "@/lib/utils";
import { Visit } from "../types/ui";

export type VisitStats = {
  total: number;
  completed: number;
  today: number;
};

/**
 * Calculate visit statistics from visits array
 */
export function calculateVisitStats(visits: Visit[] = []): VisitStats {
  // "Today" is the Asia/Riyadh calendar day, not the browser/server clock.
  // Visit.date is also a Riyadh calendar day (see transformVisitApiResponse),
  // so both sides are local-midnight dates for the same calendar day.
  const today = getSaudiCalendarDate(new Date());

  if (visits.length === 0) {
    return {
      total: 0,
      completed: 0,
      today: 0,
    };
  }

  return {
    total: visits.length,
    completed: visits.filter((v) => v.status === "COMPLETED").length,
    today: visits.filter((v) => {
      const visitDate = new Date(v.date);
      visitDate.setHours(0, 0, 0, 0);
      return visitDate.getTime() === today.getTime();
    }).length,
  };
}
