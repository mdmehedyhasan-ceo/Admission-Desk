"use client";

import Link from "next/link";
import { useState } from "react";
import { PROGRAMS } from "@/lib/constants";
import { programShortCode } from "@/lib/programs";
import { STAGE_FILTER_OPTIONS } from "./StagePill";

export interface OfficerOption {
  id: string;
  full_name: string;
}

export interface LeadFilterValues {
  q: string;
  stage: string;
  program: string;
  source: string;
  status: string;
  officer: string;
  studentType: string;
  campus: string;
  sort: string;
  followupStatus: string;
  lastContact: string;
  minAttempts: string;
  leadType: string;
  referrer: string;
}

const MORE_FILTER_KEYS: (keyof LeadFilterValues)[] = [
  "officer",
  "studentType",
  "campus",
  "sort",
  "followupStatus",
  "lastContact",
  "minAttempts",
  "leadType",
  "referrer",
];

const selectCls = "rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm";
const labelCls = "block text-xs font-semibold text-slate-500 mb-1";

/**
 * Filter bar for Lead Contacts. All filters submit via GET searchParams so
 * they survive refresh and can be shared as a link. Submitting resets to page 1.
 *
 * Source display mapping (DB has only 5 source values; several DataBrandix
 * display sources map onto them): Meta Ads -> facebook, Google Ads -> web,
 * WhatsApp -> phone. The duplicate-value options below are intentional.
 */
export function LeadsFilterForm({
  values,
  officers,
}: {
  values: LeadFilterValues;
  officers: OfficerOption[];
}) {
  const [showMore, setShowMore] = useState(() =>
    MORE_FILTER_KEYS.some((k) => values[k] !== "")
  );

  return (
    <form method="get" action="/leads" className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex-1 min-w-52">
          <label className={labelCls} htmlFor="leads-q">Search</label>
          <input
            id="leads-q"
            name="q"
            defaultValue={values.q}
            placeholder="Search by name, email or mobile"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="leads-stage">Stage</label>
          <select id="leads-stage" name="stage" defaultValue={values.stage} className={selectCls}>
            <option value="">All Stages</option>
            {STAGE_FILTER_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls} htmlFor="leads-program">Program</label>
          <select id="leads-program" name="program" defaultValue={values.program} className={selectCls}>
            <option value="">All Programs</option>
            {PROGRAMS.map((p) => (
              <option key={p} value={p}>{programShortCode(p)}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls} htmlFor="leads-source">Source</label>
          <select id="leads-source" name="source" defaultValue={values.source} className={selectCls}>
            <option value="">All Sources</option>
            <option value="web">Website</option>
            <option value="facebook">Facebook</option>
            <option value="referral">Referral</option>
            <option value="walk_in">Walk-in</option>
            <option value="phone">Phone Call</option>
            <option value="facebook">Meta Ads</option>
            <option value="web">Google Ads</option>
            <option value="phone">WhatsApp</option>
          </select>
        </div>
        <div>
          <label className={labelCls} htmlFor="leads-status">Status</label>
          <select id="leads-status" name="status" defaultValue={values.status} className={selectCls}>
            <option value="">All Status</option>
            <option value="active">Active</option>
            <option value="not_started">Not Started</option>
          </select>
        </div>
        <button
          type="button"
          onClick={() => setShowMore((v) => !v)}
          aria-expanded={showMore}
          className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
        >
          {showMore ? "Fewer Filters" : "More Filters"}
        </button>
        <button
          type="submit"
          className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-bold text-white hover:bg-blue-700"
        >
          Filter
        </button>
        <Link
          href="/leads"
          className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
        >
          Reset
        </Link>
      </div>

      {showMore && (
        <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
          <div>
            <label className={labelCls} htmlFor="leads-officer">Assigned Officer</label>
            <select id="leads-officer" name="officer" defaultValue={values.officer} className={selectCls}>
              <option value="">All Officers</option>
              {officers.map((o) => (
                <option key={o.id} value={o.id}>{o.full_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="leads-student-type">Student Type</label>
            <select id="leads-student-type" name="student_type" defaultValue={values.studentType} className={selectCls}>
              <option value="">All Student Types</option>
              <option value="fresh">Fresh</option>
              <option value="referral">Referral</option>
              <option value="walk_in">Walk-in</option>
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="leads-campus">Campus</label>
            <select id="leads-campus" name="campus" defaultValue={values.campus} className={selectCls}>
              <option value="">All Campuses</option>
              <option value="mohakhali">Mohakhali</option>
              <option value="panthapath">Panthapath</option>
              <option value="uttara">Uttara</option>
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="leads-sort">Sort</label>
            <select id="leads-sort" name="sort" defaultValue={values.sort} className={selectCls}>
              <option value="">Newest</option>
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="followup_soonest">Follow-up Soonest first</option>
              <option value="followup_latest">Follow-up Latest first</option>
              <option value="last_contact_newest">Last Contact Newest first</option>
              <option value="last_contact_oldest">Last Contact Oldest first</option>
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="leads-followup-status">Follow-up Status</label>
            <select id="leads-followup-status" name="followup_status" defaultValue={values.followupStatus} className={selectCls}>
              <option value="">All Follow-ups</option>
              <option value="overdue">Overdue</option>
              <option value="today">Today</option>
              <option value="tomorrow">Tomorrow</option>
              <option value="no_followup">No Follow-up</option>
              <option value="has_followup">Has Follow-up</option>
              <option value="next_7_days">In the Next 7 Days</option>
              <option value="next_30_days">In the Next 30 Days</option>
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="leads-last-contact">Last Contact</label>
            <select id="leads-last-contact" name="last_contact" defaultValue={values.lastContact} className={selectCls}>
              <option value="">All</option>
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="last_7_days">Last 7 Days</option>
              <option value="last_30_days">Last 30 Days</option>
              <option value="never">Never Contacted</option>
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="leads-min-attempts">Min. Attempts</label>
            <select id="leads-min-attempts" name="min_attempts" defaultValue={values.minAttempts} className={selectCls}>
              <option value="">Any</option>
              {Array.from({ length: 11 }, (_, i) => (
                <option key={i} value={String(i)}>{i}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="leads-lead-type">Lead Type</label>
            <select id="leads-lead-type" name="lead_type" defaultValue={values.leadType} className={selectCls}>
              <option value="">All Lead Types</option>
              <option value="fresh">Fresh</option>
              <option value="re_inquiry">Re-inquiry</option>
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="leads-referrer">Referrers</label>
            <select id="leads-referrer" name="referrer" defaultValue={values.referrer} className={selectCls}>
              <option value="">All Referrers</option>
              <option value="no_referrer">No Referrer</option>
            </select>
          </div>
        </div>
      )}
    </form>
  );
}
