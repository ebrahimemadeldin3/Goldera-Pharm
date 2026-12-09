"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck2, Clock, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/lib/utils/toast";
import { sendReturnRequestAction } from "@/features/requests/api";
import type { VacationStatus } from "@/features/auth/lib/types";
import { formatDateKey, todayRiyadhKey } from "../lib/dates";

type Props = {
  vacation: VacationStatus;
};

/**
 * The return-request card. Enabled whenever the rep is on vacation and has no
 * pending return request (also before the planned end date). State comes from
 * `vacation.returnRequest`, the same source the banner uses.
 */
export function ReturnFromVacationPanel({ vacation }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [note, setNote] = useState("");

  const latest = vacation.returnRequest;
  const hasPending = latest?.status === "PENDING";
  const wasRejected = latest?.status === "REJECTED";
  const early =
    vacation.endDate !== null && todayRiyadhKey() < vacation.endDate;
  const disabled = isPending || hasPending;

  function send() {
    startTransition(async () => {
      const result = await sendReturnRequestAction(note);
      if (result.success) {
        toast.success({
          title: "Return request sent",
          description: "Your manager will review it shortly.",
        });
        setNote("");
        router.refresh();
      } else {
        toast.error({
          title: "Couldn't send the return request",
          description: result.error.message,
        });
      }
    });
  }

  return (
    <section
      id="return-card"
      aria-labelledby="return-vacation-title"
      className="border-gp-border-subtle scroll-mt-24 space-y-4 rounded-[14px] border bg-white p-5 shadow-sm"
    >
      <div className="flex items-start gap-3">
        <span className="bg-gp-rep-primary/10 text-gp-rep-primary flex size-10 shrink-0 items-center justify-center rounded-full">
          <CalendarCheck2 className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2
            id="return-vacation-title"
            className="text-gp-navy-900 text-base font-semibold"
          >
            Return from Vacation
          </h2>
          <p className="text-gp-text-muted mt-1 text-sm font-medium">
            Vacation: {formatDateKey(vacation.startDate)} to{" "}
            {formatDateKey(vacation.endDate)}. Your account stays locked until
            your manager approves your return.
          </p>
        </div>
      </div>

      {hasPending ? (
        <p
          role="status"
          className="border-gp-warning-border bg-gp-warning-soft text-gp-warning flex items-center gap-2 rounded-[10px] border px-3 py-2.5 text-sm font-semibold"
        >
          <Clock className="size-4 shrink-0" aria-hidden="true" />
          Your return request is waiting for manager approval.
        </p>
      ) : null}

      {wasRejected ? (
        <p
          role="alert"
          className="border-gp-danger-border bg-gp-danger-soft text-gp-danger rounded-[10px] border px-3 py-2.5 text-sm font-semibold"
        >
          Your last return request was rejected
          {latest?.response ? `: ${latest.response}` : "."} You are still on
          vacation and can send a new request.
        </p>
      ) : null}

      {early && !hasPending ? (
        <p className="text-gp-text-muted flex items-start gap-2 text-sm font-medium">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Your planned return date is {formatDateKey(vacation.endDate)}. Your
          manager will review your early return.
        </p>
      ) : null}

      {!hasPending ? (
        <div className="space-y-2">
          <label htmlFor="return-note" className="text-sm font-medium">
            Note (optional)
          </label>
          <Textarea
            id="return-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            maxLength={1000}
            disabled={disabled}
            className="resize-none"
            placeholder="Anything your manager should know"
          />
        </div>
      ) : null}

      <Button
        type="button"
        onClick={send}
        disabled={disabled}
        className="bg-gp-rep-primary hover:bg-gp-rep-primary-hover text-white"
      >
        {isPending
          ? "Sending..."
          : hasPending
            ? "Return request pending"
            : wasRejected
              ? "Send a new return request"
              : "Send return request"}
      </Button>
    </section>
  );
}
