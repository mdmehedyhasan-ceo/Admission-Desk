// Leads CSV export — shared by the leads list page and /leads/export.
// Column set decided by the coordinator (owner correction, 2026-12-27):
// exactly SEVEN columns — "Student Name, Mobile Number, SSC, HSC, Diploma,
// Hons, Interested Program". The screenshot's repeated "SSC" header was NOT
// three separate columns; there is ONE SSC column.
//
// COLUMN MAPPING (decided from evidence — do not re-decide):
//   Student Name       -> leads.name
//   Mobile Number      -> leads.mobile
//   SSC                -> leads.ssc_gpa   (single SSC column = SSC GPA;
//                                          SSC Board and SSC Year are NOT
//                                          exported)
//   HSC                -> leads.hsc_gpa
//   Diploma            -> leads.diploma_cgpa
//   Hons               -> leads.hons_gpa  (NO column exists yet — the
//                                          proposal-only migration is being
//                                          written separately; export empty
//                                          until it runs)
//   Interested Program -> programShortCode(leads.program), using the existing
//                          helper in src/lib/counseling-fees.ts
//
// ASSUMPTIONS to flag to the owner (evidence does not settle them):
//   - The single SSC column means SSC GPA. The deep-dive spec lists SSC GPA,
//     SSC Board and SSC Year as separate overview fields, but the owner said
//     there is only one SSC column, so GPA was chosen and Board/Year dropped.
//   - HSC means HSC GPA, Diploma means Diploma CGPA, Hons means Hons GPA —
//     no screenshot or spec text pins these to GPA/CGPA rather than e.g.
//     board/year/institution.
//   - programShortCode lives in src/lib/counseling-fees.ts (NOT the central
//     src/lib/programs.ts / src/lib/constants.ts, which another task owns).
//     Swapping it to the central module is a follow-up, not done here.
//
// ACADEMIC COLUMNS ARE PROPOSAL-ONLY: ssc_gpa / hsc_gpa / ssc_board /
// ssc_year / diploma_cgpa exist only in the NOT-RUN migration
// 20261225-databrandix-parity.sql (and 20261226-lead-detail-parity.sql);
// hons_gpa exists in NO migration yet. The export therefore selects them
// best-effort: if the live database rejects the academic columns, the whole
// export falls back to the base columns and those cells export empty — the
// export never crashes because a proposal-only column is missing.
//
// ROLE SCOPING: the export runs through the same server Supabase client as
// the list page, so the leads RLS policy ("owner, unassigned or coordinator
// can read") applies unchanged — Super Admin / Coordinator see all leads,
// Officer / Counselor see only their own + unassigned. No extra scoping is
// coded here; the list and the export cannot disagree.

import { csvCell } from "@/app/(app)/monitor/monitor-lib";
import { programShortCode } from "@/lib/counseling-fees";
import type { LeadFilterValues } from "@/components/leads/LeadsFilterForm";

/** Header colours from the owner's screenshot (approximations). A CSV cannot
 *  carry colours — these are used ONLY by the in-app preview table. */
export const EXPORT_HEADER_COLORS = {
  purple: "#7B2F8E",
  teal: "#4E8CA0",
  orange: "#F39C12",
} as const;

export type ExportHeaderGroup = keyof typeof EXPORT_HEADER_COLORS;

export interface LeadExportColumn {
  header: string;
  /** leads table field, or null when the value is derived. */
  field: string | null;
  /** Header colour group in the in-app preview (purple = Student Name /
   *  Mobile Number / SSC; teal = HSC / Diploma / Hons; orange =
   *  Interested Program). */
  group: ExportHeaderGroup;
  /** Where the value comes from — kept as documentation of the mapping. */
  source: string;
}

export const LEAD_EXPORT_COLUMNS: LeadExportColumn[] = [
  { header: "Student Name", field: "name", group: "purple", source: "leads.name" },
  { header: "Mobile Number", field: "mobile", group: "purple", source: "leads.mobile" },
  // Single SSC column = SSC GPA (owner correction 2026-12-27). SSC Board and
  // SSC Year are NOT exported. ASSUMPTION: GPA is what the SSC column means.
  { header: "SSC", field: "ssc_gpa", group: "purple", source: "leads.ssc_gpa (proposal-only)" },
  // ASSUMPTION: HSC column means HSC GPA.
  { header: "HSC", field: "hsc_gpa", group: "teal", source: "leads.hsc_gpa (proposal-only)" },
  // ASSUMPTION: Diploma column means Diploma CGPA.
  { header: "Diploma", field: "diploma_cgpa", group: "teal", source: "leads.diploma_cgpa (proposal-only)" },
  // No hons_gpa column exists yet (migration being written separately).
  // ASSUMPTION: Hons column means Hons GPA. Exports empty until it runs.
  { header: "Hons", field: "hons_gpa", group: "teal", source: "leads.hons_gpa (no column yet — exports empty)" },
  { header: "Interested Program", field: null, group: "orange", source: "programShortCode(leads.program)" },
];

export const LEAD_EXPORT_HEADER = LEAD_EXPORT_COLUMNS.map((c) => c.header).join(",");

/** One row of the export, after mapping. Academic fields are null when the
 *  proposal-only column does not exist in the live database. */
export interface LeadExportRow {
  name: string;
  mobile: string;
  ssc_gpa: number | string | null;
  hsc_gpa: number | string | null;
  diploma_cgpa: number | string | null;
  hons_gpa: number | string | null;
  program: string;
}

/** Builds the CSV body (no BOM — the route adds it). Header + one row per
 *  lead, in the exact 7-column order above. */
export function buildLeadsCsv(rows: LeadExportRow[]): string {
  const lines = [LEAD_EXPORT_HEADER];
  for (const r of rows) {
    lines.push(
      [
        r.name,
        r.mobile,
        r.ssc_gpa ?? "",
        r.hsc_gpa ?? "",
        r.diploma_cgpa ?? "",
        r.hons_gpa ?? "",
        programShortCode(r.program ?? ""),
      ]
        .map(csvCell)
        .join(",")
    );
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Filters — the SAME filters as the leads list page, shared so the export
// and the list can never drift apart. (Moved here verbatim from
// src/app/(app)/leads/page.tsx.)
// ---------------------------------------------------------------------------

export interface LeadFilterCtx {
  q: string;
  stage: string;
  program: string;
  source: string;
  status: string;
  officer: string;
  studentType: string;
  campus: string;
  followupStatus: string;
  lastContact: string;
  minAttempts: number;
  leadType: string;
  attemptLeadIds: string[] | null;
}

/** Parses the leads list query params into filter values (same mapping as
 *  the list page). */
export function parseLeadFilterValues(
  params: Record<string, string | undefined>
): LeadFilterValues {
  return {
    q: (params.q ?? "").trim(),
    stage: params.stage ?? "",
    program: params.program ?? "",
    source: params.source ?? "",
    status: params.status ?? "",
    officer: params.officer ?? "",
    studentType: params.student_type ?? "",
    campus: params.campus ?? "",
    sort: params.sort ?? "",
    followupStatus: params.followup_status ?? "",
    lastContact: params.last_contact ?? "",
    minAttempts: params.min_attempts ?? "",
    leadType: params.lead_type ?? "",
    referrer: params.referrer ?? "",
  };
}

function dayStart(offsetDays: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(0, 0, 0, 0);
  return d;
}

function escapeIlike(value: string): string {
  return value.replace(/[\\%_]/g, (m) => `\\${m}`);
}

/**
 * Applies every list filter to a Supabase leads query. The builder is typed
 * as any: the same filters run against the count query and the page query,
 * whose PostgREST builder types differ.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applyLeadFilters(query: any, f: LeadFilterCtx): any {
  const now = new Date();
  if (f.q) {
    const safe = escapeIlike(f.q);
    const digits = f.q.replace(/\D/g, "");
    const parts = [
      `name.ilike.%${safe}%`,
      `email.ilike.%${safe}%`,
      `mobile.ilike.%${safe}%`,
    ];
    if (digits.length >= 3) parts.push(`mobile_digits.ilike.%${digits}%`);
    query = query.or(parts.join(","));
  }
  if (f.stage) query = query.eq("stage", f.stage);
  if (f.program) query = query.eq("program", f.program);
  if (f.source) query = query.eq("source", f.source);
  if (f.campus) query = query.eq("campus", f.campus);
  if (f.officer) query = query.eq("owner_id", f.officer);
  if (f.studentType === "walk_in") query = query.eq("source", "walk_in");
  if (f.studentType === "referral") query = query.eq("source", "referral");
  if (f.studentType === "fresh") query = query.not("source", "in", "(walk_in,referral)");
  if (f.status === "active") query = query.not("last_contact_at", "is", null);
  if (f.status === "not_started") query = query.is("last_contact_at", null);
  if (f.leadType === "fresh") query = query.eq("re_enquiry_count", 0);
  if (f.leadType === "re_inquiry") query = query.gt("re_enquiry_count", 0);
  // Referrers: the leads table has no referrer column, so "No Referrer" cannot
  // exclude anything — every lead is effectively without a referrer. No-op.
  if (f.followupStatus === "overdue") query = query.lt("next_followup_at", now.toISOString());
  if (f.followupStatus === "today")
    query = query.gte("next_followup_at", dayStart(0).toISOString()).lt("next_followup_at", dayStart(1).toISOString());
  if (f.followupStatus === "tomorrow")
    query = query.gte("next_followup_at", dayStart(1).toISOString()).lt("next_followup_at", dayStart(2).toISOString());
  if (f.followupStatus === "no_followup") query = query.is("next_followup_at", null);
  if (f.followupStatus === "has_followup") query = query.not("next_followup_at", "is", null);
  if (f.followupStatus === "next_7_days")
    query = query.gte("next_followup_at", now.toISOString()).lte("next_followup_at", new Date(now.getTime() + 7 * 86400000).toISOString());
  if (f.followupStatus === "next_30_days")
    query = query.gte("next_followup_at", now.toISOString()).lte("next_followup_at", new Date(now.getTime() + 30 * 86400000).toISOString());
  if (f.lastContact === "today") query = query.gte("last_contact_at", dayStart(0).toISOString());
  if (f.lastContact === "yesterday")
    query = query.gte("last_contact_at", dayStart(-1).toISOString()).lt("last_contact_at", dayStart(0).toISOString());
  if (f.lastContact === "last_7_days") query = query.gte("last_contact_at", new Date(now.getTime() - 7 * 86400000).toISOString());
  if (f.lastContact === "last_30_days") query = query.gte("last_contact_at", new Date(now.getTime() - 30 * 86400000).toISOString());
  if (f.lastContact === "never") query = query.is("last_contact_at", null);
  if (f.attemptLeadIds) query = query.in("id", f.attemptLeadIds);
  return query;
}

/** Same sort switch as the list page. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applyLeadSort(query: any, sort: string): any {
  switch (sort) {
    case "oldest":
      return query.order("created_at", { ascending: true });
    case "followup_soonest":
      return query.order("next_followup_at", { ascending: true, nullsFirst: false });
    case "followup_latest":
      return query.order("next_followup_at", { ascending: false, nullsFirst: false });
    case "last_contact_newest":
      return query.order("last_contact_at", { ascending: false, nullsFirst: false });
    case "last_contact_oldest":
      return query.order("last_contact_at", { ascending: true, nullsFirst: false });
    default:
      return query.order("created_at", { ascending: false });
  }
}

/**
 * Min. Attempts: there is no attempts column. Attempts are derived from the
 * count of call-kind lead_notes for the lead. (Every created lead also gets
 * one system note, which is deliberately NOT counted.) Returns null when the
 * filter is off, so applyLeadFilters skips it.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function resolveAttemptLeadIds(supabase: any, minAttempts: number): Promise<string[] | null> {
  if (minAttempts <= 0) return null;
  const { data: callNotes } = await supabase
    .from("lead_notes")
    .select("lead_id")
    .eq("kind", "call")
    .limit(10000);
  const counts = new Map<string, number>();
  for (const n of callNotes ?? []) {
    counts.set(n.lead_id, (counts.get(n.lead_id) ?? 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, c]) => c >= minAttempts)
    .map(([id]) => id);
}

const EXPORT_BASE_COLS = "id, name, mobile, program, created_at";
const EXPORT_ACADEMIC_COLS = "ssc_gpa, hsc_gpa, diploma_cgpa, hons_gpa";
const EXPORT_FULL_COLS = `${EXPORT_BASE_COLS}, ${EXPORT_ACADEMIC_COLS}`;
const EXPORT_PAGE_SIZE = 1000;

/**
 * Fetches ALL leads matching the current list filters (no pagination cap),
 * in the list's sort order, through the viewer's own session so RLS scopes
 * the result exactly like the list. Academic columns are selected
 * best-effort: if the live database does not have them yet (proposal-only
 * migrations not run), the query is retried with base columns only and the
 * academic cells come back empty — the export never fails on a missing
 * column.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function fetchFilteredExportLeads(
  supabase: any,
  ctx: LeadFilterCtx,
  sort: string
): Promise<LeadExportRow[]> {
  const rows: LeadExportRow[] = [];
  // null = untested, true = academic columns exist, false = they don't.
  let academicAvailable: boolean | null = null;
  let offset = 0;
  for (;;) {
    const cols = academicAvailable === false ? EXPORT_BASE_COLS : EXPORT_FULL_COLS;
    let query = applyLeadSort(
      applyLeadFilters(supabase.from("leads").select(cols), ctx),
      sort
    );
    let { data, error } = await query.range(offset, offset + EXPORT_PAGE_SIZE - 1);
    if (error && academicAvailable !== false) {
      // Most likely a missing proposal-only column (PostgREST 42703) — retry
      // this chunk with base columns only. If that fails too, it is a real
      // error and is thrown below.
      academicAvailable = false;
      query = applyLeadSort(
        applyLeadFilters(supabase.from("leads").select(EXPORT_BASE_COLS), ctx),
        sort
      );
      ({ data, error } = await query.range(offset, offset + EXPORT_PAGE_SIZE - 1));
    }
    if (error) throw new Error(`Leads export failed: ${error.message}`);
    if (academicAvailable === null) academicAvailable = true;
    const chunk = (data ?? []) as Record<string, unknown>[];
    for (const r of chunk) {
      rows.push({
        name: String(r.name ?? ""),
        mobile: String(r.mobile ?? ""),
        ssc_gpa: (r.ssc_gpa as number | string | null) ?? null,
        hsc_gpa: (r.hsc_gpa as number | string | null) ?? null,
        diploma_cgpa: (r.diploma_cgpa as number | string | null) ?? null,
        hons_gpa: (r.hons_gpa as number | string | null) ?? null,
        program: String(r.program ?? ""),
      });
    }
    if (chunk.length < EXPORT_PAGE_SIZE) break;
    offset += EXPORT_PAGE_SIZE;
  }
  return rows;
}
