import {
  formatSaudiDateDisplay,
  getSaudiYearMonthKey,
  parseDateValue,
} from "@/lib/utils";
import type { CoachingDoctor, CoachingReport } from "./types";

// API shapes shared by the manager, rep and supervisor coaching actions.
export type CoachingDoctorApi = {
  id: string;
  nameAR?: string | null;
  nameEN?: string | null;
  email?: string | null;
  phone?: string | null;
  specialty?: string | null;
  accountName?: string | null;
  note?: string | null;
};

export type CoachingReportApiResponse = {
  id: string;
  visitDate: string;
  visitDuration: string;
  visitLocation: string | null;
  performanceRating: number;
  visitPros: string[];
  visitCons: string[];
  recommendations: string;
  actionItems: string[];
  notes: string | null;
  repComment: string | null;
  repAccepted: boolean | null;
  createdAt: string;
  rep: { id: string; name: string; email: string; phone: string };
  // Legacy single doctor (kept by the API for old clients / old reports).
  doctor?: CoachingDoctorApi | null;
  // Session doctors (join table, falls back to the legacy doctor on the API).
  doctors?: CoachingDoctorApi[];
  createdBy: { id: string; name: string; email: string; phone: string };
};

export function getDoctorDisplayName(doctor: CoachingDoctorApi) {
  return doctor.nameEN || doctor.nameAR || "Unknown doctor";
}

// Prefer the doctors list; fall back to the legacy single doctor.
export function getReportDoctors(
  report: Pick<CoachingReportApiResponse, "doctor" | "doctors">,
): CoachingDoctor[] {
  const source = report.doctors?.length
    ? report.doctors
    : report.doctor
      ? [report.doctor]
      : [];
  return source.map((doctor) => ({
    id: doctor.id,
    name: getDoctorDisplayName(doctor),
    specialty: doctor.specialty || undefined,
    facility: doctor.accountName || undefined,
    note: doctor.note?.trim() || undefined,
  }));
}

export function getInitials(name: string) {
  return name
    .split(" ")
    .map((word) => word[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

export function mapCoachingReport(
  report: CoachingReportApiResponse,
): CoachingReport {
  const doctors = getReportDoctors(report);
  const facilities = Array.from(
    new Set(doctors.map((d) => d.facility).filter((f): f is string => !!f)),
  );

  return {
    id: report.id,
    rep: { name: report.rep.name, initials: getInitials(report.rep.name) },
    supervisor: report.createdBy.name,
    doctors,
    doctor: doctors[0]?.name ?? "Unknown doctor",
    facilities,
    // Session location is optional; the card falls back to the doctors' facilities.
    hospital: report.visitLocation?.trim() ?? "",
    date: formatSaudiDateDisplay(parseDateValue(report.visitDate)),
    visitType: "Joint Visit",
    status: report.repAccepted ? "Completed" : "Pending Feedback",
    rating: report.performanceRating,
    strengths: report.visitPros,
    improvements: report.visitCons,
    actionPlan: report.actionItems.join(", "),
    supervisorComments: report.recommendations,
    repResponse: report.repComment || "Accepted without comment",
  };
}

export function calculateCoachingStats(reports: CoachingReportApiResponse[]) {
  const totalReports = reports.length;
  const currentMonth = getSaudiYearMonthKey(new Date());
  return {
    totalReports,
    pendingCount: reports.filter((report) => !report.repAccepted).length,
    averageRating:
      totalReports > 0
        ? reports.reduce((sum, report) => sum + report.performanceRating, 0) /
          totalReports
        : 0,
    thisMonth: reports.filter(
      (report) => getSaudiYearMonthKey(new Date(report.createdAt)) === currentMonth,
    ).length,
  };
}

export type CoachingStatusFilter = "all" | "pending" | "completed";

export function parseCoachingStatus(value: unknown): CoachingStatusFilter {
  return value === "pending" || value === "completed" ? value : "all";
}
