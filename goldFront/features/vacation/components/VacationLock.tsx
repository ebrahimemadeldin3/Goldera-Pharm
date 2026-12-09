"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Plane } from "lucide-react";
import { useRoleUI } from "@/core/ui/role-ui-context";
import { formatDateKey } from "../lib/dates";

const ALLOWED_PREFIX = "/rep/requests";

/**
 * Rendered for every dashboard page. While a medical rep is on vacation it
 * keeps them on /rep/requests (client-side navigations; hard loads are
 * redirected by the dashboard layout) and shows the vacation banner.
 */
export function VacationLock() {
  const { vacation } = useRoleUI();
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const blocked = Boolean(vacation?.onVacation) && !pathname.startsWith(ALLOWED_PREFIX);

  useEffect(() => {
    if (blocked) router.replace(ALLOWED_PREFIX);
  }, [blocked, router]);

  if (!vacation?.onVacation) return null;

  return (
    <div
      role="status"
      className="border-gp-warning-border bg-gp-warning-soft mx-4 mt-4 flex flex-wrap items-center gap-3 rounded-[12px] border px-4 py-3 sm:mx-6"
    >
      <Plane className="text-gp-warning size-5 shrink-0" aria-hidden="true" />
      <p className="text-gp-navy-900 min-w-0 flex-1 text-sm font-semibold">
        You are on vacation until {formatDateKey(vacation.endDate)}. Send a
        return request when you are back.
        {vacation.returnRequest?.status === "REJECTED" ? (
          <span className="text-gp-danger ml-1 font-bold">
            Your last return request was rejected.
          </span>
        ) : null}
        {vacation.returnOverdue ? (
          <span className="text-gp-danger ml-1 font-bold">
            Your return is overdue.
          </span>
        ) : null}
      </p>
      {vacation.returnRequest?.status === "PENDING" ? (
        <span
          aria-disabled="true"
          className="bg-gp-border-subtle text-gp-text-muted inline-flex h-9 cursor-not-allowed items-center rounded-[10px] px-3.5 text-xs font-semibold"
        >
          Return request pending
        </span>
      ) : (
        // Same enabled state as the card button: it only goes to the card.
        <Link
          href="/rep/requests/new#return-card"
          className="bg-gp-rep-primary hover:bg-gp-rep-primary-hover inline-flex h-9 items-center rounded-[10px] px-3.5 text-xs font-semibold text-white"
        >
          Return from vacation
        </Link>
      )}
    </div>
  );
}
