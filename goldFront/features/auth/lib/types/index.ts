import { UserRole } from "@/lib/types";

export interface CloudinaryImage {
  url: string;
  public_id: string;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

/** Vacation state computed by the backend (utils/vacation.js). Reps only. */
export interface VacationStatus {
  status: "ACTIVE" | "ON_VACATION";
  onVacation: boolean;
  leaveRequestId: string | null;
  /** YYYY-MM-DD (Asia/Riyadh calendar date) */
  startDate: string | null;
  endDate: string | null;
  returnOverdue: boolean;
  /** Latest return request for the current leave (any status), or null. */
  returnRequest: {
    id: string;
    status: "PENDING" | "APPROVED" | "REJECTED";
    response: string | null;
  } | null;
  /** Manager HR/team lists only. Sum of approved-leave days actually taken. */
  vacationDaysTaken?: number;
  /** Present only while ON_VACATION (manager lists). */
  currentVacation?: {
    dayNumber: number;
    plannedDays: number;
    overdueDays: number;
  } | null;
  /** HR list only, newest first. */
  history?: VacationHistoryItem[];
}

export interface VacationHistoryItem {
  id: string;
  leaveType: string | null;
  startDate: string | null;
  endDate: string | null;
  plannedDays: number;
  actualDays: number;
  returnedDate: string | null;
  state: "UPCOMING" | "ON_VACATION" | "RETURNED_EARLY" | "RETURNED" | "LEGACY";
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  dateOfBirth: string;
  dateOfRecruitment: string;
  department: string | null;
  location: string | null;
  bio: string | null;
  educationBackground: string | null;
  iqamaNumber: string | null;
  passportNumber: string | null;
  resume: string | null;
  certificates: string[];
  lastLogin: string | null;
  isActive: boolean;
  profileImage: CloudinaryImage | null;
  leaveStartDate: string | null;
  leaveEndDate: string | null;
  leaveDaysCountTotal: number;
  subRegionId: string | null;
  supervisorId: string | null;
  managerId: string | null;
  createdAt: string;
  updatedAt: string;
  vacation?: VacationStatus | null;
}

export type NotificationItem = {
  id: string;
  type: "alert" | "drop" | "success" | "file";
  title: string;
  message: string;
  time: string;
  unread?: boolean;
  href?: string;
};
