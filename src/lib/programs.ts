/* ------------------------------------------------------------------ */
/* Programs — SINGLE SOURCE OF TRUTH for the 23 Sonargaon University   */
/* programmes offered through the Admission Desk CRM.                  */
/*                                                                     */
/* SOURCE: the owner's table (screenshot image-84e678cf.png, 23 rows,  */
/* SL order). Names, codes, eligibility ("Programs For") and semester  */
/* types are transcribed from that table exactly — nothing here is      */
/* invented or "fixed". Known quirks in the source table are flagged   */
/* below rather than silently corrected; the owner still has to        */
/* confirm them (see the NOTES at the bottom of this file).            */
/*                                                                     */
/* Stored values: leads store "UG - CSE" / "PG - MBA-1" (level prefix  */
/* + short code). Older DataBrandix values already in the database     */
/* ("UG - Civil", "UG - Textile", "UG - BANGLA", "PG - MBA", ...) use  */
/* different codes — programShortCode() maps those legacy values to    */
/* the canonical short code, so old leads keep matching.               */
/*                                                                     */
/* Fee matching: the Spring 2027 fee sheet (course-fee-spring-2027.csv)*/
/* uses exactly these short codes (TEX, EMBA-1.4, ...), so no separate */
/* fee code is needed — fee_rates rows match by programShortCode().     */
/* The one gap is LLM-2: it has NO rows in the fee sheet, so no fee    */
/* rate can be derived for it from the sheet (see NOTES).              */
/* ------------------------------------------------------------------ */

export interface ProgramInfo {
  code: string;
  name: string;
  level: "Undergraduate" | "Postgraduate";
  programsFor: string;
  semesterType: "Tri-Semester" | "Bi-Semester";
  stored: string;
}

export const PROGRAMS: ProgramInfo[] = [
  {
    code: "CSE",
    name: "B.Sc. in Computer Science & Engineering (CSE)",
    level: "Undergraduate",
    programsFor: "Undergraduate Programs: for (Science & Diploma background)",
    semesterType: "Tri-Semester",
    stored: "UG - CSE",
  },
  {
    code: "NAME",
    name: "B.Sc. in Naval Architecture & Marine Engineering (NAME)",
    level: "Undergraduate",
    programsFor: "Undergraduate Programs: for (Science & Diploma background)",
    semesterType: "Bi-Semester",
    stored: "UG - NAME",
  },
  {
    code: "BARC",
    name: "Bachelor of Architecture (B. Arch.)",
    level: "Undergraduate",
    programsFor: "Undergraduate Programs: for (Science & Diploma background)",
    semesterType: "Bi-Semester",
    stored: "UG - BARC",
  },
  {
    code: "TEX",
    name: "B.Sc. in Textile Engineering (TE)",
    level: "Undergraduate",
    programsFor: "Undergraduate Programs: for (Science & Diploma background)",
    semesterType: "Tri-Semester",
    stored: "UG - TEX",
  },
  {
    code: "EEE",
    name: "B.Sc. in Electrical & Electronics Engineering (EEE)",
    level: "Undergraduate",
    programsFor: "Undergraduate Programs: for (Science & Diploma background)",
    semesterType: "Tri-Semester",
    stored: "UG - EEE",
  },
  {
    code: "ME",
    name: "B.Sc. in Mechanical Engineering (ME)",
    level: "Undergraduate",
    programsFor: "Undergraduate Programs: for (Science & Diploma background)",
    semesterType: "Tri-Semester",
    stored: "UG - ME",
  },
  {
    code: "CE",
    name: "B.Sc. in Civil Engineering (CE)",
    level: "Undergraduate",
    programsFor: "Undergraduate Programs: for (Science & Diploma background)",
    semesterType: "Tri-Semester",
    stored: "UG - CE",
  },
  {
    code: "AMT",
    name: "B.Sc. in Apparel Manufacture & Technology (AMT)",
    level: "Undergraduate",
    programsFor: "Undergraduate Programs: for (Any background)",
    semesterType: "Bi-Semester",
    stored: "UG - AMT",
  },
  {
    code: "FDT",
    name: "B.Sc. in Fashion Design & Technology (FDT)",
    level: "Undergraduate",
    programsFor: "Undergraduate Programs: for (Any background)",
    semesterType: "Bi-Semester",
    stored: "UG - FDT",
  },
  {
    code: "BBA",
    name: "Bachelor of Business Administration (BBA)",
    level: "Undergraduate",
    programsFor: "Undergraduate Programs: for (Any background)",
    semesterType: "Tri-Semester",
    stored: "UG - BBA",
  },
  {
    code: "LLB",
    name: "LLB (Hon's)",
    level: "Undergraduate",
    programsFor: "Undergraduate Programs: for (Any background)",
    semesterType: "Bi-Semester",
    stored: "UG - LLB",
  },
  {
    code: "BAN",
    name: "B.A (Hon's) in Bangla",
    level: "Undergraduate",
    programsFor: "Undergraduate Programs: for (Any background)",
    semesterType: "Bi-Semester",
    stored: "UG - BAN",
  },
  {
    code: "JMS",
    name: "BSS (Hon's) in Journalism and Media Studies",
    level: "Undergraduate",
    programsFor: "Undergraduate Programs: for (Any background)",
    semesterType: "Bi-Semester",
    stored: "UG - JMS",
  },
  {
    code: "MBA-1",
    name: "Master of Business Administration (1 year-MBA)",
    level: "Postgraduate",
    programsFor: "Postgraduate Program for BBA",
    semesterType: "Tri-Semester",
    stored: "PG - MBA-1",
  },
  {
    code: "RMBA-2",
    name: "Regular Masters of Business Administration (RMBA-2 Years)",
    level: "Postgraduate",
    programsFor: "Postgraduate Program for (Any background)",
    semesterType: "Tri-Semester",
    stored: "PG - RMBA-2",
  },
  {
    code: "EMBA-1.4",
    name: "Executive Master of Business Administration (EMBA)",
    level: "Postgraduate",
    programsFor: "Postgraduate Program for (Any background)",
    semesterType: "Tri-Semester",
    stored: "PG - EMBA-1.4",
  },
  {
    code: "MSCM-2",
    name: "MBA in Supply Chain Management (MSCM)",
    level: "Postgraduate",
    programsFor: "Postgraduate Program for (Any background)",
    semesterType: "Tri-Semester",
    stored: "PG - MSCM-2",
  },
  {
    code: "MAMS-1",
    name: "MBA in Apparel Merchandising (1 year–MAM)",
    level: "Postgraduate",
    programsFor: "Postgraduate Program for Tex FDT & amt",
    semesterType: "Bi-Semester",
    stored: "PG - MAMS-1",
  },
  {
    code: "MAM-2",
    name: "MBA in Apparel Merchandising (2 years –MAM)",
    level: "Postgraduate",
    programsFor: "Postgraduate Program for (Any background)",
    semesterType: "Bi-Semester",
    stored: "PG - MAM-2",
  },
  {
    code: "MBM-2",
    name: "Master in Bank Management (MBM)",
    level: "Postgraduate",
    programsFor: "Postgraduate Program for (Any background)",
    semesterType: "Tri-Semester",
    stored: "PG - MBM-2",
  },
  {
    code: "MTFM-2",
    name: "MBA in Textile & Fashion Marketing (MTFM)",
    level: "Postgraduate",
    programsFor: "Postgraduate Program for (Any background)",
    semesterType: "Bi-Semester",
    stored: "PG - MTFM-2",
  },
  {
    code: "LLM-1",
    name: "LLM (1 year)",
    level: "Postgraduate",
    programsFor: "Postgraduate Program For LLB (4 Years Hon's)",
    semesterType: "Bi-Semester",
    stored: "PG - LLM-1",
  },
  {
    code: "LLM-2",
    name: "LLM (2 years)",
    level: "Postgraduate",
    programsFor: "Postgraduate Program For LLB (3 Years Degree)",
    semesterType: "Bi-Semester",
    stored: "PG - LLM-2",
  },
];

export const PROGRAM_BY_CODE: Record<string, ProgramInfo> = Object.fromEntries(
  PROGRAMS.map((p) => [p.code, p])
);

export const PROGRAM_BY_STORED: Record<string, ProgramInfo> =
  Object.fromEntries(PROGRAMS.map((p) => [p.stored, p]));

/**
 * Legacy DataBrandix stored values -> canonical short code. These are
 * the values that already exist on leads in the database (old
 * constants.ts PROGRAMS list) and in fee_rates rows typed from them.
 */
const LEGACY_ALIASES: Record<string, string> = {
  CIVIL: "CE",
  TEXTILE: "TEX",
  /** The "(TE)" in the owner's TEX full name — an admin may type TE. */
  TE: "TEX",
  BANGLA: "BAN",
  MBA: "MBA-1",
  EMBA: "EMBA-1.4",
  RMBA: "RMBA-2",
  MSCM: "MSCM-2",
  MBM: "MBM-2",
  MTFM: "MTFM-2",
  MAM: "MAM-2",
  MAMS: "MAMS-1",
  /**
   * AMBIGUOUS — "PG - LLM" cannot tell LLM-1 (1 year, for LLB 4 Years
   * Hon's) from LLM-2 (2 years, for LLB 3 Years Degree). There is no
   * way to resolve it from the stored value alone; the duration / the
   * student's LLB type decides it. This maps to LLM-1 as the default
   * ONLY because the 1-year LLM is the one DataBrandix listed as plain
   * "LLM" and the fee sheet has rows for LLM-1 and none for LLM-2 —
   * treat any "PG - LLM" lead as UNCONFIRMED and ask the owner / check
   * the student's LLB before quoting fees. Do NOT treat this mapping
   * as proof the student is on LLM-1.
   */
  LLM: "LLM-1",
};

/**
 * Normalise any stored program value or code to the canonical short
 * code. Handles bare codes ("ME"), "UG - ME" style stored values,
 * legacy DataBrandix values ("UG - Civil" -> "CE", "PG - MBA" ->
 * "MBA-1"), and full names containing the code in parentheses
 * ("B.Sc. in Mechanical Engineering (ME)" -> "ME"). Unknown values
 * pass through unchanged (trimmed) so nothing is silently rewritten.
 */
export function programShortCode(value: string): string {
  const input = (value ?? "").trim();
  if (!input) return input;

  // Exact stored value, e.g. "UG - ME".
  const byStored = PROGRAM_BY_STORED[input];
  if (byStored) return byStored.code;

  // Strip a "UG -" / "PG -" prefix (case-insensitive), then look up.
  const stripped = input.replace(/^(UG|PG)\s*-\s*/i, "").trim();
  const upper = stripped.toUpperCase();
  if (PROGRAM_BY_CODE[upper]) return upper;
  if (LEGACY_ALIASES[upper]) return LEGACY_ALIASES[upper];

  // Full name with the code in parentheses, e.g.
  // "B.Sc. in Mechanical Engineering (ME)" — only when the parenthetical
  // is itself a known code or legacy alias (so "(1 year-MBA)" etc. do
  // not false-match).
  const paren = stripped.match(/\(([A-Za-z0-9.\-]+)\)\s*$/);
  if (paren) {
    const inner = paren[1].toUpperCase();
    if (PROGRAM_BY_CODE[inner]) return inner;
    if (LEGACY_ALIASES[inner]) return LEGACY_ALIASES[inner];
  }

  // Unknown: pass through unchanged.
  return input;
}

/**
 * "short" returns the code (e.g. "ME"); "full" returns the full name
 * exactly as in the owner's table (e.g. "B.Sc. in Mechanical
 * Engineering (ME)"). Unknown values pass through unchanged.
 */
export function programLabel(value: string, form: "short" | "full"): string {
  const short = programShortCode(value);
  if (form === "short") {
    // programShortCode already returns the canonical code for known
    // values and the input unchanged for unknown ones.
    return short;
  }
  const info = PROGRAM_BY_CODE[short];
  return info ? info.name : (value ?? "").trim();
}

/* ------------------------------------------------------------------ */
/* NOTES — discrepancies for the owner to confirm. NOT corrected here. */
/*                                                                     */
/* 1. TEX's full name says "(TE)" while its code is TEX. The fee sheet */
/*    also uses TEX, so TEX is kept as the code and TE is only an      */
/*    alias in programShortCode() (an admin typing "TE" still matches).*/
/*    Owner to confirm: is the programme's short code TEX or TE?       */
/* 2. EMBA code is "EMBA-1.4" (1.4 years?) — transcribed as-is. The    */
/*    fee sheet also uses EMBA-1.4, so fee matching is unaffected.     */
/*    Owner to confirm what "1.4" means.                               */
/* 3. MAMS-1 eligibility reads "Tex FDT & amt" in the source table —   */
/*    transcribed as-is (odd capitalisation / "amt" vs AMT). Owner to  */
/*    confirm the intended wording.                                    */
/* 4. "PG - LLM" is ambiguous (LLM-1 vs LLM-2, see LEGACY_ALIASES).    */
/*    It defaults to LLM-1 only as a display/matching fallback.        */
/* 5. LLM-2 has NO rows in the Spring 2027 fee sheet (22 of the 23     */
/*    programmes are in the sheet; LLM-2 is the missing one), so no    */
/*    fee rate can be derived for LLM-2 from the sheet. Fee Settings   */
/*    must add an LLM-2 rate by hand, or the owner must confirm the    */
/*    sheet is missing it. All other 22 programmes' semester types    */
/*    in the sheet agree with this table.                              */
/* 6. The old constants.ts PROGRAMS list (replaced by this module)     */
/*    covered 22 of the 23 (it had no LLM-2) and used the legacy codes */
/*    Civil / Textile / BANGLA / MBA / EMBA / RMBA / MSCM / MBM /     */
/*    MTFM / MAM / MAMS / LLM, plus a "Test Data" entry that had no    */
/*    real use and was dropped.                                        */
/* ------------------------------------------------------------------ */
