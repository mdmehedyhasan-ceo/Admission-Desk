import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { programShortCode } from "@/lib/programs";
import { CourseFeeGenerator, type CourseFeePrefill } from "@/components/leads/CourseFeeGenerator";
import { dbRowToFeeRateRow } from "@/lib/course-fees";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* Course Fee Generator page — inside the admission-lead area          */
/* (/leads/course-fee). Standalone quote tool, usable without a lead;  */
/* with ?leadId=… it prefills from that lead (see the mapping below).  */
/*                                                                     */
/* Per-lead prefill mapping (from the lead's stored fields only):      */
/*  - program: lead.program → short code (e.g. "UG - CSE" → "CSE").   */
/*    "PG - LLM" maps to LLM-1 by the shared default — UNCONFIRMED,   */
/*    check the student's LLB before quoting (programs.ts note 4).     */
/*  - background: lead.qualification_type when it is HSC / Diploma /   */
/*    General; otherwise inferred from the stored results (a stored    */
/*    Diploma CGPA → Diploma, a stored HSC GPA → HSC); otherwise left  */
/*    blank.                                                           */
/*  - resultSum: the sheet's Sum of Result is SSC+HSC combined for an  */
/*    HSC background (each out of 5, max 10) and SSC+Diploma for a     */
/*    Diploma background (max 9). Prefilled ONLY when both components  */
/*    are stored; otherwise left blank and editable — never guessed.   */
/*    LIMITS: the lead stores no Hons/Bachelor CGPA, so a PG          */
/*    (General) lead's "2.50–14.00" combined sum cannot be prefilled;  */
/*    stored values may be incomplete or wrong (e.g. a Diploma 5.00   */
/*    stored verbatim), in which case the generator simply shows      */
/*    "Not Match" until the inputs are corrected.                      */
/*  - batch / institute / offer / semester / quota / credit transfer:  */
/*    NOT stored on the lead — defaults (Morning / Others Institute /  */
/*    Policy-1 / Spring-2027 / none / off), all editable.             */
/*                                                                     */
/* Rates: public.fee_rate_rows, best-effort. A missing table shows     */
/* the honest empty state in the component; nothing is invented.       */
/* ------------------------------------------------------------------ */

const DEFAULT_PREFILL: CourseFeePrefill = {
  program: "",
  resultSum: "",
  background: "",
  batch: "Morning",
  institute: "Others Institute",
  offer: "Policy-1",
  quota: ".",
  semester: "Spring-2027",
  creditTransfer: false,
  approxCredits: "",
};

function buildPrefill(lead: {
  program?: string | null;
  qualification_type?: string | null;
  ssc_gpa?: number | null;
  hsc_gpa?: number | null;
  diploma_cgpa?: number | null;
}): CourseFeePrefill {
  const prefill: CourseFeePrefill = { ...DEFAULT_PREFILL };
  if (lead.program) prefill.program = programShortCode(lead.program);

  const qual = (lead.qualification_type ?? "").trim();
  let background = "";
  if (qual === "HSC" || qual === "Diploma" || qual === "General") {
    background = qual;
  } else if (typeof lead.diploma_cgpa === "number") {
    background = "Diploma";
  } else if (typeof lead.hsc_gpa === "number") {
    background = "HSC";
  }
  prefill.background = background;

  const ssc = typeof lead.ssc_gpa === "number" ? lead.ssc_gpa : null;
  if (background === "HSC" && ssc !== null && typeof lead.hsc_gpa === "number") {
    prefill.resultSum = String(ssc + lead.hsc_gpa);
  } else if (background === "Diploma" && ssc !== null && typeof lead.diploma_cgpa === "number") {
    prefill.resultSum = String(ssc + lead.diploma_cgpa);
  }
  return prefill;
}

export default async function CourseFeePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const sp = await searchParams;
  const leadId = (sp.leadId ?? "").trim() || null;
  const supabase = await createServerSupabase();

  /* fee_rate_rows lives in the proposal-only course-fee migration (NOT
     run yet): a missing table returns an error here, so the generator
     shows its honest "not set up yet" state instead of crashing. */
  const { data: rows, error: rowsError } = await supabase.from("fee_rate_rows").select("*");
  const rowsMissing = Boolean(rowsError);

  let leadName: string | null = null;
  let prefill: CourseFeePrefill = { ...DEFAULT_PREFILL };
  if (leadId) {
    const { data: lead } = await supabase
      .from("leads")
      .select("id, name, program, qualification_type, ssc_gpa, hsc_gpa, diploma_cgpa")
      .eq("id", leadId)
      .maybeSingle();
    if (lead) {
      leadName = String(lead.name ?? "");
      prefill = buildPrefill(
        lead as {
          program?: string | null;
          qualification_type?: string | null;
          ssc_gpa?: number | null;
          hsc_gpa?: number | null;
          diploma_cgpa?: number | null;
        }
      );
    }
  }

  return (
    <CourseFeeGenerator
      rows={rowsMissing ? [] : (rows ?? []).map((r) => dbRowToFeeRateRow(r as Record<string, unknown>))}
      rowsMissing={rowsMissing}
      leadId={leadId}
      leadName={leadName}
      prefill={prefill}
      writable={canWrite(session)}
      userKey={session.authId}
    />
  );
}
