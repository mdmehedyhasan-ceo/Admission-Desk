"use client";

import Link from "next/link";
import type { TeamMember } from "@/lib/team-members";

/* ------------------------------------------------------------------ */
/* TL Admission Desk hero (DataBrandix "TL Admission Desk" header).    */
/* Same visual style as DeskHero — gradient card, blue icon tile.      */
/*                                                                     */
/* "Report Card": HONEST GAP — same handling as DeskHero. No           */
/* report-card generation exists anywhere in this codebase, so the    */
/* button links to the existing /work/report page (the Work Reports    */
/* area) so it never 404s, and the footnote below says plainly the     */
/* card feature is not built yet. It does NOT pretend the feature      */
/* exists.                                                             */
/*                                                                     */
/* Member count: active employees EXCLUDING the logged-in team lead    */
/* (members whose authId !== the lead's authId) — computed by the      */
/* page and passed in as memberCount. The lead's name comes from the   */
/* session profile (never hardcoded). The date is the Dhaka date,      */
/* formatted by the page via dayBounds().todayStr + formatDateDMY.     */
/* ------------------------------------------------------------------ */

/** Desk params the member switch must not reset. */
const PRESERVED_PARAMS = [
  "dview",
  "drange",
  "dfrom",
  "dto",
  "dsource",
  "dprogram",
  "dlevel",
  "dstage",
  "dcampus",
  "dsrctab",
  "dtrend",
  "dtab",
] as const;

interface TlHeroProps {
  leadName: string;
  memberCount: number;
  /** Dhaka date, already formatted "DD-MM-YYYY". */
  todayStr: string;
  members: TeamMember[];
  /** "team" or the selected member's authId. */
  selectedShow: string;
  sp: Record<string, string | string[] | undefined>;
}

export default function TlHero({
  leadName,
  memberCount,
  todayStr,
  members,
  selectedShow,
  sp,
}: TlHeroProps) {
  return (
    <div className="bg-gradient-to-r from-blue-50 via-indigo-50 to-blue-50 rounded-2xl border border-blue-100 shadow-sm p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <span className="shrink-0 w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center text-xl font-bold shadow-sm">
            ▦
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-bold leading-tight text-slate-900">
              TL Admission Desk
            </h1>
            <p className="text-sm text-slate-600 mt-1 max-w-2xl">
              {leadName}&apos;s admission team · {memberCount}{" "}
              {memberCount === 1 ? "member" : "members"} · Today, {todayStr}{" "}
              = 00:00–23:59, Bangladesh time
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-2 shrink-0">
          <form method="get" className="flex flex-col gap-1">
            <label
              htmlFor="tl-show"
              className="text-xs font-semibold text-slate-500"
            >
              Show
            </label>
            <select
              id="tl-show"
              name="show"
              defaultValue={selectedShow}
              onChange={(e) => e.currentTarget.form?.submit()}
              className="rounded-xl border border-blue-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 shadow-sm min-w-[220px]"
            >
              <option value="team">Whole team</option>
              {members.map((m) =>
                m.hasProfile && m.authId ? (
                  <option key={m.authId} value={m.authId}>
                    {m.name}
                    {m.designation ? ` (${m.designation})` : ""}
                  </option>
                ) : (
                  <option
                    key={m.employeeCode ?? m.name}
                    value=""
                    disabled
                  >
                    {m.name} (no CRM login yet)
                  </option>
                )
              )}
            </select>
            {/* Keep the desk's own params when switching member. */}
            {PRESERVED_PARAMS.map((key) => {
              const raw = sp[key];
              const value = Array.isArray(raw) ? raw[0] : raw;
              if (!value) return null;
              return (
                <input key={key} type="hidden" name={key} value={value} />
              );
            })}
          </form>
          <Link
            href="/work/report"
            title="Report Card generation is not built yet — this opens the Work Reports area where the card will live."
            className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg px-4 py-2 text-sm shadow-sm"
          >
            ▤ Report Card
          </Link>
        </div>
      </div>
      <p className="text-xs text-slate-500 mt-3">
        Report Card generation is not available yet — the button above opens
        the Work Reports area, where the daily admission report card will
        live once it is built.
      </p>
    </div>
  );
}
