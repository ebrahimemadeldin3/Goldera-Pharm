"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/lib/utils/toast";
import { formatDateKey } from "@/features/vacation/lib/dates";
import { reactivateRepAction } from "../../api";
import type { HRMember } from "../../lib/types";

type Props = {
  member: HRMember;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function ReactivateRepDialog({ member, open, onOpenChange }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const until = formatDateKey(member.vacation?.endDate);

  function confirm() {
    startTransition(async () => {
      const result = await reactivateRepAction(member.id);
      if (result.success) {
        toast.success({
          title: "Rep reactivated",
          description: `${member.name} is active again.`,
        });
        onOpenChange(false);
        router.refresh();
      } else {
        toast.error({
          title: "Couldn't reactivate",
          description: result.error.message,
        });
      }
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Reactivate {member.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            {member.name} is on vacation until {until}. Reactivating ends the
            vacation now: the account is unlocked immediately and the rep is
            notified. Any pending return request is closed.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <Button
            type="button"
            onClick={confirm}
            disabled={isPending}
            className="bg-gp-navy-900 hover:bg-gp-navy-900/90 text-white"
          >
            {isPending ? "Reactivating..." : "Reactivate"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
