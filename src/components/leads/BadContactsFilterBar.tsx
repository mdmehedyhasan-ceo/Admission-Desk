"use client";

import { useState } from "react";

export interface BadContactFilterValues {
  duration: string;
  startDate: string;
  endDate: string;
  outcome: string;
  q: string;
}

const DURATION_OPTIONS = [
  { value: "all", label: "All time" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
] as const;

const OUTCOME_OPTIONS = [
  { value: "all", label: "All" },
  { value: "switched_off", label: "Switched Off" },
  { value: "wrong_number", label: "Wrong Number" },
  { value: "unreachable", label: "Unreachable" },
] as const;

/**
 * Filter bar for the Bad Contacts worklist. The form is a plain GET form
 * (all filters live in the URL, like the leads list). The Filters button
 * toggles the bar on small screens; on desktop (md and up) the bar is
 * always visible. Duration and the date range filter by the date of the
 * lead's latest bad call outcome.
 */
export function BadContactsFilterBar({ values }: { values: BadContactFilterValues }) {
  const [open, setOpen] = useState(false);

  const selectCls =
    "rounded-lg border border-slate-300 px-2 py-2 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600";
  const dateCls =
    "rounded-lg border border-slate-300 px-2 py-2 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600";

  return (
    <div>
      <div className="flex items-center justify-end md:hidden">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          ⏷ Filters
        </button>
      </div>

      <form
        method="get"
        action="/bad-contacts"
        className={`${open ? "block" : "hidden"} md:block mt-2 md:mt-0`}
      >
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Duration
            </span>
            <select name="duration" defaultValue={values.duration} className={selectCls}>
              {DURATION_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Start Date
            </span>
            <input
              type="date"
              name="start_date"
              defaultValue={values.startDate}
              className={dateCls}
            />
          </label>
          <span className="text-sm text-slate-500 pb-2">To</span>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              End Date
            </span>
            <input
              type="date"
              name="end_date"
              defaultValue={values.endDate}
              className={dateCls}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Outcome
            </span>
            <select name="outcome" defaultValue={values.outcome} className={selectCls}>
              {OUTCOME_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex min-w-52 flex-1 flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Search
            </span>
            <input
              type="search"
              name="q"
              defaultValue={values.q}
              placeholder="Start typing to search"
              className="rounded-lg border border-slate-300 px-3 py-2 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
            />
          </label>

          <div className="flex items-center gap-2 pb-0.5">
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700"
            >
              Apply
            </button>
            <a
              href="/bad-contacts"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Reset
            </a>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              ⏷ Filters
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
