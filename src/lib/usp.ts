/* ------------------------------------------------------------------ */
/* University + Department USP data (English).                         */
/*                                                                     */
/* Every bullet below is a fact verified in                            */
/*   workspace/goals/sonargaon-university-admission-office-work/       */
/*   su-website-info.md (website read 2026-12-15) or in               */
/*   admission-fees-policies.md (BOSS-verified fee/ME facts).          */
/* Each bullet carries a comment naming its source. Anything from      */
/* the DataBrandix screenshots that could NOT be verified in those     */
/* files was DROPPED, not translated — see the dropped list in the     */
/* handover report (e.g. teacher counts, the lab-name list, class      */
/* days/times, the diploma-technology eligibility list, the a2i /      */
/* Asia Young Designer awards, CRTC, 20 free buses, "30+ labs").      */
/* Only ME has department USP data (screenshot 2); every other         */
/* program shows an honest gap — never invented USP text.              */
/* ------------------------------------------------------------------ */

export interface UspBullet {
  text: string;
  /** Where the fact was verified, e.g. "su-website-info.md L24-27". */
  source: string;
}

export const UNIVERSITY_USP: UspBullet[] = [
  {
    // su-website-info.md L24-27: "UGC ও বাংলাদেশ সরকার অনুমোদিত",
    // "UGC University ID: 97".
    text: "Approved by the University Grants Commission (UGC) and the Government of Bangladesh — UGC University ID 97.",
    source: "su-website-info.md L24-27",
  },
  {
    // su-website-info.md L26: founded 2012; academic journey began
    // 18 November 2012.
    text: "Running since 2012 — the academic journey began on 18 November 2012.",
    source: "su-website-info.md L26",
  },
  {
    // su-website-info.md L28.
    text: 'Motto: "We will rise up, we will shine".',
    source: "su-website-info.md L28",
  },
  {
    // su-website-info.md L24-25: sponsor is the non-profit
    // Sonargaon University Trust.
    text: "Run by the non-profit Sonargaon University Trust.",
    source: "su-website-info.md L24-25",
  },
  {
    // su-website-info.md L29: education model is Outcome-Based
    // Education (OBE).
    text: "Outcome-Based Education (OBE) — teaching built around demonstrable skills, critical thinking and real-world application.",
    source: "su-website-info.md L29",
  },
  {
    // su-website-info.md L30-33 (homepage figure: 13 UG + 10 graduate).
    // NOTE: the Future Leader page says 13 UG + 9 Master's = 22 — that
    // 23-vs-22 conflict is still unresolved, so the homepage figure is
    // used here.
    text: "3 faculties — 13 undergraduate and 10 graduate programmes.",
    source: "su-website-info.md L30-33",
  },
  {
    // su-website-info.md L40-41: "১৫+ আধুনিক ল্যাবরেটরি, ১০,০০০ বইয়ের
    // লাইব্রেরি". The screenshot's "30+ labs" does NOT match the
    // website (15+) and was dropped.
    text: "15+ modern laboratories and a library of 10,000 books.",
    source: "su-website-info.md L40-41",
  },
  {
    // su-website-info.md L40-41: 28 student clubs.
    text: "28 student clubs — sports, culture and more.",
    source: "su-website-info.md L40-41",
  },
  {
    // su-website-info.md L40-41: free transport across Dhaka. The
    // screenshot's "20 free buses for the Morning batch" count is
    // unverified and was dropped.
    text: "Free transport across Dhaka.",
    source: "su-website-info.md L40-41",
  },
  {
    // su-website-info.md L37-38: UGC Annual Report 2018 — 4th among
    // private universities in research-funding spend.
    text: "Ranked 4th among private universities in research-funding spend (UGC Annual Report 2018).",
    source: "su-website-info.md L37-38",
  },
  {
    // su-website-info.md L26: 21,000+ students and 21,000+ alumni
    // since 2012.
    text: "21,000+ students and 21,000+ alumni since 2012.",
    source: "su-website-info.md L26",
  },
  {
    // su-website-info.md §7 Scholarship Policy: maximum tuition
    // scholarship 100%; Golden A+ in both SSC and HSC gives 100%
    // (not LLB / postgraduate).
    text: "Result-based tuition scholarships up to 100% — Golden A+ in both SSC and HSC earns a 100% tuition scholarship.",
    source: "su-website-info.md §7 (Scholarship Policy)",
  },
  {
    // su-website-info.md L480: Permanent Campus, Ward No.-75,
    // Dasherkandi, Khilgaon, Dhaka-1219. City campuses from the fee
    // sheet (course-fee-spring-2027.csv, Campus column): City
    // Campus-1, 147/I Green Road, Panthapath; City Campus-2, Mohakhali.
    // The screenshot's "Khilgaon campus since 2024" year is unverified
    // and was dropped.
    text: "Permanent campus in Khilgaon (Dasherkandi), plus city campuses at Panthapath (Green Road) and Mohakhali.",
    source: "su-website-info.md L480; course-fee-spring-2027.csv Campus column",
  },
];

/** Short program code -> department USP bullets. Only ME is available. */
export const DEPARTMENT_USP: Record<string, UspBullet[]> = {
  ME: [
    {
      // su-website-info.md L108 (160 credits, 4 years) and L152
      // (tri-semester: CSE, EEE, ME, Civil, Textile, BBA...).
      text: "B.Sc. in Mechanical Engineering — 160 credits over 4 years, tri-semester system.",
      source: "su-website-info.md L108, L152",
    },
    {
      // course-fee-spring-2027.csv, ME Diploma Friday rows:
      // 144 credits, 11 semesters, 44 months. 44 months = 3 years
      // 8 months. Also su-website-info.md §4: diploma entry to
      // engineering programmes is 140–147.5 credits (~3 years 8 months).
      text: "Diploma holders join with 144 credits over 11 semesters (44 months) on the Friday batch.",
      source: "course-fee-spring-2027.csv (ME, Diploma, Friday rows); su-website-info.md §4",
    },
    {
      // admission-fees-policies.md, "ME ব্যাচের নাম" (verified
      // 2026-12-16): Morning = SUN batch, Friday = STAR batch,
      // Evening = Moon batch.
      text: "Three batches: Morning (SUN), Friday (STAR) and Evening (Moon).",
      source: "admission-fees-policies.md (ME batch names, verified 2026-12-16)",
    },
    {
      // admission-fees-policies.md, "ME গ্রেডিং" (verified 2026-12-16
      // from the ME OBE syllabus): GPA/CGPA on a 4.00 scale, minimum
      // CGPA 2.25 for the degree; Continuous 30% + Mid 30% + Final 40%.
      text: "Grading on a 4.00 GPA/CGPA scale (minimum CGPA 2.25 to graduate); assessment is Continuous 30% + Midterm 30% + Final 40%.",
      source: "admission-fees-policies.md (ME grading, verified 2026-12-16)",
    },
    {
      // su-website-info.md §4: engineering degrees are BAETE
      // (Board of Accreditation for Engineering & Technical Education)
      // approved.
      text: "Engineering programmes are BAETE accredited (Board of Accreditation for Engineering & Technical Education).",
      source: "su-website-info.md §4",
    },
    {
      // su-website-info.md §4: "১৫+ বিশেষায়িত ল্যাব ও স্টুডিও" for
      // the Science & Engineering faculty. Faculty-level, not ME-only
      // — worded as such. The screenshot's ME lab-name list
      // (Manufacturing, IC Engine, CFD, ...) is unverified and dropped.
      text: "15+ specialised labs and studios across the Faculty of Science & Engineering.",
      source: "su-website-info.md §4",
    },
  ],
};

/** Department USP bullets for a short program code, or null when none exist. */
export function departmentUspFor(programShortCode: string): UspBullet[] | null {
  return DEPARTMENT_USP[programShortCode.toUpperCase()] ?? null;
}
