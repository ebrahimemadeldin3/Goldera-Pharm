"use client";

import { RotateCcw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = {
  title?: string;
  description?: string;
  reset: () => void;
};

export function ErrorFallback({
  title = "Something went wrong",
  description = "An unexpected error occurred while loading this page. Please try again.",
  reset,
}: Props) {
  return (
    <main
      role="alert"
      className="bg-gp-surface-page flex min-h-[60vh] w-full items-center justify-center p-6"
    >
      <section className="border-gp-border-default bg-gp-surface-card shadow-gp-card w-full max-w-lg rounded-[16px] border p-6">
        <div className="flex items-start gap-3">
          <span className="border-gp-danger-border bg-gp-danger-soft text-gp-danger flex size-11 shrink-0 items-center justify-center rounded-[12px] border">
            <ShieldAlert className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="text-gp-navy-900 text-lg font-semibold">{title}</h1>
            <p className="text-gp-text-muted mt-1 text-sm leading-6 font-medium">
              {description}
            </p>
          </div>
        </div>
        <div className="mt-5 flex justify-end">
          <Button
            type="button"
            onClick={reset}
            className="bg-gp-gold-500 shadow-gp-gold-action hover:bg-gp-gold-600 h-10 cursor-pointer gap-2 rounded-[10px] px-4 text-sm font-semibold text-white"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            Try again
          </Button>
        </div>
      </section>
    </main>
  );
}
