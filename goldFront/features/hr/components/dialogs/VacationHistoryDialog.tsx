"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { formatDateKey } from "@/features/vacation/lib/dates";
import type { VacationHistoryItem } from "@/features/auth/lib/types";
import type { HRMember } from "../../lib/types";

type Props = {
  member: HRMember;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const STATE: Record<VacationHistoryItem["state"], { label: string; className: string }> = {
  UPCOMING: {
    label: "Upcoming",
    className: "border-gp-gold-300 bg-gp-gold-50 text-gp-gold-700",
  },
  ON_VACATION: {
    label: "On vacation",
    className: "border-gp-warning-border bg-gp-warning-soft text-gp-warning",
  },
  RETURNED_EARLY: {
    label: "Returned early",
    className: "border-gp-success-border bg-gp-success-soft text-gp-success",
  },
  RETURNED: {
    label: "Returned",
    className: "border-gp-success-border bg-gp-success-soft text-gp-success",
  },
  LEGACY: {
    label: "Legacy",
    className: "border-gp-border-control bg-gp-surface-control text-gp-text-secondary",
  },
};

export function VacationHistoryDialog({ member, open, onOpenChange }: Props) {
  const history = member.vacation?.history ?? [];
  const total = member.vacation?.vacationDaysTaken ?? 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Vacation history</DialogTitle>
          <DialogDescription>
            Approved leaves for {member.name}. {total}{" "}
            {total === 1 ? "day" : "days"} taken in total. Actual days exclude
            the return day.
          </DialogDescription>
        </DialogHeader>

        {history.length === 0 ? (
          <p className="text-gp-text-muted py-6 text-center text-sm font-medium">
            No approved leave yet.
          </p>
        ) : (
          <ul className="max-h-[60vh] space-y-2 overflow-y-auto">
            {history.map((item) => {
              const state = STATE[item.state];
              return (
                <li
                  key={item.id}
                  className="border-gp-border-subtle bg-gp-surface-subtle grid gap-x-4 gap-y-1 rounded-[10px] border p-3 text-[13px] sm:grid-cols-[1fr_auto]"
                >
                  <div className="min-w-0">
                    <p className="text-gp-navy-900 font-semibold">
                      {item.leaveType || "Leave"}
                    </p>
                    <p className="text-gp-text-muted">
                      {formatDateKey(item.startDate)} →{" "}
                      {formatDateKey(item.endDate)}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "inline-flex h-6 items-center self-start rounded-full border px-2.5 text-xs font-semibold",
                      state.className,
                    )}
                  >
                    {state.label}
                  </span>
                  <p className="text-gp-text-muted sm:col-span-2">
                    Planned{" "}
                    <strong className="text-gp-navy-900">
                      {item.plannedDays}
                    </strong>{" "}
                    · Actual{" "}
                    <strong className="text-gp-navy-900">
                      {item.actualDays}
                    </strong>
                    {item.returnedDate && (
                      <> · Returned {formatDateKey(item.returnedDate)}</>
                    )}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
