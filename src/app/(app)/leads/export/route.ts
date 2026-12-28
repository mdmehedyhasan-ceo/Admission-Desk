import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import {
  buildLeadsCsv,
  fetchFilteredExportLeads,
  parseLeadFilterValues,
  resolveAttemptLeadIds,
  type LeadFilterCtx,
} from "@/lib/leads-export";

export const dynamic = "force-dynamic";

/**
 * GET /leads/export — downloads the CURRENTLY FILTERED leads list as CSV.
 * Exactly 7 columns, in this order:
 *   Student Name, Mobile Number, SSC, HSC, Diploma, Hons, Interested Program
 * (see src/lib/leads-export.ts for the mapping and its flagged assumptions).
 *
 * - Same filters and sort as the /leads list (every ?q / ?stage / ?program /
 *   ... param is honoured); no page/per cap — the whole filtered list exports.
 * - Same role scope as the list: the query runs through the viewer's own
 *   session, so the leads RLS policy ("owner, unassigned or coordinator can
 *   read") restricts officers/counselors to their own leads + unassigned,
 *   while Super Admin / Coordinator see all.
 * - Academic columns (SSC/HSC/Diploma/Hons) are proposal-only and may not
 *   exist in the live database yet — they export empty in that case, the
 *   export never crashes (see fetchFilteredExportLeads).
 * - UTF-8 with BOM so Excel opens Bengali names correctly; filename carries
 *   the Asia/Dhaka date: admission-desk-leads-YYYY-MM-DD.csv.
 * - A CSV cannot carry colours: the purple/teal/orange header grouping from
 *   the owner's screenshot exists only in the in-app preview on /leads.
 */
export async function GET(request: Request) {
  await requireUser();
  const url = new URL(request.url);
  const params: Record<string, string | undefined> = {};
  url.searchParams.forEach((v, k) => {
    params[k] = v;
  });

  const values = parseLeadFilterValues(params);
  const minAttempts = Math.min(10, Math.max(0, parseInt(values.minAttempts || "0", 10) || 0));
  const supabase = await createServerSupabase();
  const attemptLeadIds = await resolveAttemptLeadIds(supabase, minAttempts);

  const ctx: LeadFilterCtx = {
    q: values.q,
    stage: values.stage,
    program: values.program,
    source: values.source,
    status: values.status,
    officer: values.officer,
    studentType: values.studentType,
    campus: values.campus,
    followupStatus: values.followupStatus,
    lastContact: values.lastContact,
    minAttempts,
    leadType: values.leadType,
    attemptLeadIds,
  };

  let rows;
  try {
    rows = await fetchFilteredExportLeads(supabase, ctx, values.sort);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Leads export failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  const dhakaDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const filename = `admission-desk-leads-${dhakaDate}.csv`;

  // "\uFEFF" is the UTF-8 BOM — Excel needs it to show Bengali text correctly.
  return new NextResponse(`\uFEFF${buildLeadsCsv(rows)}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
