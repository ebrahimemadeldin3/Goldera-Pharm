"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  BriefcaseMedical,
  ClipboardList,
  Plus,
  RotateCcw,
  SearchX,
  UserCog,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { TablePaginationFooter } from "@/components/ui/table-pagination-footer";
import { cn } from "@/lib/utils";
import { getSaudiDateParts } from "@/lib/utils";
import type { AppraisalListCounts, Review } from "../lib/types";
import type { AppraisalListFilters } from "../api";
import { openAppraisalDialog } from "../lib/events";
import { AppraisalToolbar } from "./AppraisalToolbar";
import AppraisalCard from "./AppraisalCard";

type TabId = "all" | "supervisors" | "reps";

type PeriodFilterOption = {
  value: string;
  label: string;
  group: "quick" | "actual";
};

type AppraisalReviewsListProps = {
  reviews: Review[];
  page?: number;
  limit?: number;
  totalCount?: number;
  counts?: AppraisalListCounts;
  filterOptions?: { periods: string[]; locations: string[] };
  filters?: AppraisalListFilters;
};

// "Q4 2026" -> "2026-4" so the newest quarter sorts first.
function sortKey(label: string) {
  const [quarter = "", year = ""] = label.split(" ");
  return `${year}-${quarter.replace("Q", "")}`;
}

const emptyStates: Record<
  TabId,
  { icon: LucideIcon; title: string; description: string }
> = {
  all: {
    icon: ClipboardList,
    title: "No appraisals found",
    description:
      "No reviews match the current filters. Try adjusting your filters or create a new appraisal.",
  },
  supervisors: {
    icon: UserCog,
    title: "No supervisor appraisals",
    description:
      "Supervisor reviews will appear here once they are recorded.",
  },
  reps: {
    icon: BriefcaseMedical,
    title: "No representative appraisals",
    description:
      "Medical representative reviews will appear here once they are recorded.",
  },
};

export function AppraisalReviewsList({
  reviews,
  page = 1,
  limit = 10,
  totalCount = 0,
  counts = { all: 0, supervisors: 0, reps: 0 },
  filterOptions = { periods: [], locations: [] },
  filters = {},
}: AppraisalReviewsListProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();

  // Filters live in the URL; the server filters and counts the full set.
  const period = filters.period ?? "all";
  const location = filters.location ?? "all";
  const tab: TabId = filters.tab ?? "all";
  const urlQuery = filters.query ?? "";
  const [query, setQuery] = useState(urlQuery);
  // Re-sync the box when the URL param changes from outside (Back/Forward).
  // A URL change caused by our own debounced push is skipped, so characters
  // typed while that navigation was in flight are never overwritten.
  const [prevUrlQuery, setPrevUrlQuery] = useState(urlQuery);
  const [lastPushed, setLastPushed] = useState<string | null>(null);
  if (prevUrlQuery !== urlQuery) {
    setPrevUrlQuery(urlQuery);
    if (lastPushed !== null && urlQuery.trim() === lastPushed) {
      setLastPushed(null);
    } else {
      setLastPushed(null);
      if (query.trim() !== urlQuery.trim()) setQuery(urlQuery);
    }
  }
  const [revealed, setRevealed] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);

  function pushParams(updates: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (value === null || value === "" || value === "all") next.delete(key);
      else next.set(key, value);
    }
    next.delete("page"); // any filter change returns to the first page
    const qs = next.toString();
    startTransition(() => {
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    });
  }

  // Debounced search -> URL
  useEffect(() => {
    if (query.trim() === urlQuery.trim()) return;
    const timer = setTimeout(() => {
      setLastPushed(query.trim());
      pushParams({ q: query.trim() });
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const periodOptions = useMemo<PeriodFilterOption[]>(() => {
    const { year, month } = getSaudiDateParts(new Date());
    const currentYear = Number(year);
    const currentQuarter = Math.ceil(Number(month) / 3);
    const previousQuarter = currentQuarter === 1 ? 4 : currentQuarter - 1;
    const previousQuarterYear =
      currentQuarter === 1 ? currentYear - 1 : currentYear;

    return [
      { value: "all", label: "All Periods", group: "quick" },
      {
        value: "current-quarter",
        label: `Current Quarter (Q${currentQuarter} ${currentYear})`,
        group: "quick",
      },
      {
        value: "previous-quarter",
        label: `Previous Quarter (Q${previousQuarter} ${previousQuarterYear})`,
        group: "quick",
      },
      {
        value: "current-year",
        label: `Current Year (${currentYear})`,
        group: "quick",
      },
      {
        value: "previous-year",
        label: `Previous Year (${currentYear - 1})`,
        group: "quick",
      },
      ...[...filterOptions.periods]
        .sort((a, b) => sortKey(b).localeCompare(sortKey(a)))
        .map((periodLabel) => ({
          value: periodLabel,
          label: periodLabel,
          group: "actual" as const,
        })),
    ];
  }, [filterOptions.periods]);

  const locationOptions = filterOptions.locations;

  const selectedPeriodLabel =
    periodOptions.find((option) => option.value === period)?.label ?? period;

  const selectedLocationLabel = location === "all" ? "All Locations" : location;

  const visible = reviews;

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (period !== "all") count += 1;
    if (location !== "all") count += 1;
    if (tab !== "all") count += 1;
    if (urlQuery.trim().length > 0) count += 1;
    return count;
  }, [period, location, tab, urlQuery]);

  useEffect(() => {
    const node = sectionRef.current;
    if (!node || revealed) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setRevealed(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.08 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [revealed]);

  function resetFilters() {
    setQuery("");
    pushParams({ period: null, location: null, tab: null, q: null });
  }

  const emptyState = emptyStates[tab];
  const EmptyIcon = activeFilterCount > 0 ? SearchX : emptyState.icon;
  const totalReviewCount = counts.all;

  return (
    <section
      ref={(element) => {
        sectionRef.current = element;
      }}
      aria-label="Appraisals list"
      className={cn(
        "appraisal-reveal border-gp-border-default bg-gp-surface-card shadow-gp-card overflow-hidden rounded-[16px] border",
        revealed && "is-revealed",
      )}
    >
      <header className="border-gp-border-subtle border-b px-4 py-4 sm:px-5">
        <AppraisalToolbar
          period={period}
          location={location}
          tab={tab}
          query={query}
          counts={counts}
          activeFilterCount={activeFilterCount}
          visibleCount={totalCount}
          totalCount={totalReviewCount}
          periodOptions={periodOptions}
          selectedPeriodLabel={selectedPeriodLabel}
          locationOptions={locationOptions}
          selectedLocationLabel={selectedLocationLabel}
          onChangePeriod={(value) => pushParams({ period: value })}
          onChangeLocation={(value) => pushParams({ location: value })}
          onChangeTab={(value) => pushParams({ tab: value })}
          onChangeQuery={setQuery}
          onResetFilters={resetFilters}
        />
      </header>

      <div
        key={`${period}-${location}-${tab}-${urlQuery}`}
        id="appraisal-results-panel"
        role="tabpanel"
        aria-labelledby={`appraisal-tab-${tab}`}
        className="appraisal-results-transition p-4 sm:p-5"
      >
        {visible.length > 0 ? (
          <div className="flex flex-col gap-3.5">
            {visible.map((review, index) => (
              <AppraisalCard
                key={review.id}
                review={review}
                animationIndex={index}
              />
            ))}
          </div>
        ) : (
          <div className="appraisal-empty-state border-gp-border-control bg-gp-surface-subtle rounded-[14px] border border-dashed px-5 py-10 text-center">
            <span className="bg-gp-gold-50 text-gp-gold-700 mx-auto flex size-10 items-center justify-center rounded-[10px]">
              <EmptyIcon className="size-5" aria-hidden="true" />
            </span>
            <h3 className="text-gp-navy-900 mt-4 text-[15px] font-semibold">
              {activeFilterCount > 0 ? "No reviews found" : emptyState.title}
            </h3>
            <p className="text-gp-text-muted mx-auto mt-1.5 max-w-md text-sm leading-6 font-medium">
              {activeFilterCount > 0
                ? "Try changing your filters or search."
                : emptyState.description}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="appraisal-btn border-gp-border-control bg-gp-surface-card text-gp-text-secondary hover:border-gp-gold-300 hover:bg-gp-gold-50 hover:text-gp-gold-700 focus-visible:ring-gp-gold-500/25 inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[10px] border px-4 text-sm font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-[170ms] focus-visible:ring-3 focus-visible:outline-none"
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                  Clear Filters
                </button>
              )}
              <button
                type="button"
                onClick={openAppraisalDialog}
                className="appraisal-btn border-gp-gold-500 bg-gp-gold-500 inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[10px] border px-4 text-sm font-semibold text-white shadow-gp-gold-action transition-[background-color,box-shadow,transform] duration-[170ms] hover:-translate-y-px hover:bg-gp-gold-600 hover:shadow-[0_10px_24px_rgba(201,164,76,0.22)] focus-visible:ring-[3px] focus-visible:ring-[#C9A44C]/25 focus-visible:outline-none active:translate-y-0 active:scale-[0.98]"
              >
                <Plus className="size-4" aria-hidden="true" />
                New Appraisal
              </button>
            </div>
          </div>
        )}
      </div>

      <TablePaginationFooter
        page={page}
        limit={limit}
        totalCount={totalCount}
        itemLabel="reviews"
        ariaLabel="Appraisals pagination"
        pageNavAriaLabel="Appraisal pages"
        tone="navy"
      />
    </section>
  );
}
