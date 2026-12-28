import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState } from "@/components/ui";
import { fmtDate, fmtBDT, fmtNum, fmtMonthLabel, monthRange, todayDhaka, btnBlue, btnGhostSmall } from "../support-desk/en-format";
import { PROGRAMS, MONTHLY_ADMISSION_TARGET } from "@/lib/constants";
import { programShortCode } from "@/lib/programs";
import type { Admission, Lead } from "@/lib/types";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 10;
// DataBrandix targets for the month (from the reference spec).
const OFFICER_TARGET_TOTAL = 600;
const COUNSELOR_TARGET_TOTAL = 400;
// Estimated incentive assumption (same as the dashboard): ৳500 per admission.
// No payout is recorded anywhere, so every estimated amount is also unpaid.
const INCENTIVE_PER_ADMISSION = 500;
const CAMPUSES = ["mohakhali", "panthapath", "uttara"] as const;
const CAMPUS_LABELS: Record<string, string> = {
  mohakhali: "Mohakhali",
  panthapath: "Panthapath",
  uttara: "Uttara",
};
const SOURCE_LABELS_EN: Record<string, string> = {
  web: "Website",
  facebook: "Facebook",
  referral: "Referral",
  walk_in: "Walk-in",
  phone: "Phone Call",
};

interface PersonRow {
  name: string;
  role: string;
  target: number;
  achieved: number;
  estimated: number;
}

export default async function AdmissionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const month = params.month ?? todayDhaka().slice(0, 7);
  const officer = params.officer ?? "";
  const program = params.program ?? "";
  const campus = params.campus ?? "";
  const page = Math.max(1, Number(params.page ?? "1") || 1);
  const supabase = await createServerSupabase();
  const isAdmin = canSeeAllLeads(session);
  const myName = session.profile?.full_name ?? "";
  const { start, end } = monthRange(month);

  const { data: admissionsRaw } = await supabase
    .from("admissions")
    .select("*")
    .gte("admitted_on", start)
    .lte("admitted_on", end)
    .order("admitted_on", { ascending: false })
    .limit(500);
  let admissions = (admissionsRaw ?? []) as Admission[];
  // Role scoping: officers see only admissions they followed up.
  if (!isAdmin) admissions = admissions.filter((a) => a.followup_by === myName);
  if (officer) admissions = admissions.filter((a) => a.followup_by === officer);
  if (program) admissions = admissions.filter((a) => a.program === program);

  // Join leads for campus + walk-in source (admissions store neither).
  const leadIds = [...new Set(admissions.map((a) => a.lead_id).filter((x): x is string => !!x))];
  const leadById = new Map<string, Lead>();
  if (leadIds.length > 0) {
    const { data: leadsRaw } = await supabase.from("leads").select("*").in("id", leadIds).limit(500);
    (leadsRaw ?? []).forEach((l) => leadById.set(l.id, l as Lead));
  }
  // Education Counselor per admission = the counselor who handed the lead
  // over (the handover's from_officer). Admissions store no counselor
  // column; the latest handover for the lead is the record. A walk-in
  // admitted at the front desk with no handover has no counselor to show.
  const counselorByLead = new Map<string, string>();
  if (leadIds.length > 0) {
    const { data: handoversRaw } = await supabase
      .from("handovers")
      .select("lead_id, from_officer, handed_at")
      .in("lead_id", leadIds)
      .order("handed_at", { ascending: false })
      .limit(500);
    for (const h of (handoversRaw ?? []) as { lead_id: string; from_officer: string }[]) {
      if (!counselorByLead.has(h.lead_id) && h.from_officer?.trim()) {
        counselorByLead.set(h.lead_id, h.from_officer);
      }
    }
  }
  if (campus) {
    admissions = admissions.filter((a) => {
      const lead = a.lead_id ? leadById.get(a.lead_id) : undefined;
      return lead?.campus === campus;
    });
  }

  // Officers list for the filter (admins see all profiles; officers see self only).
  const { data: profilesRaw } = await supabase
    .from("profiles")
    .select("id, full_name, role")
    .in("role", ["officer", "coordinator", "super_admin"])
    .order("full_name")
    .limit(100);
  const officers = (profilesRaw ?? []) as { id: string; full_name: string; role: string }[];

  const total = admissions.length;
  const fresh = admissions.filter((a) => a.type === "fresh").length;
  const referral = admissions.filter((a) => a.type === "referral").length;
  const walkIn = admissions.filter((a) => {
    // Prefer the source recorded on the admission itself (handover vs
    // walk-in at the front desk); rows pre-dating that column fall back to
    // the lead's source, as before.
    if (a.source) return a.source === "walk_in";
    const lead = a.lead_id ? leadById.get(a.lead_id) : undefined;
    return lead?.source === "walk_in";
  }).length;
  // Counselor admissions are not counted separately: admissions store no
  // counselor, so the per-admission counselor is shown in the table's
  // Education Counselor column (from the handover) instead.
  const officerAdmissions = total;
  const counselorAdmissions = 0;

  // Per-person target & incentive table.
  const byPerson = new Map<string, number>();
  admissions.forEach((a) => {
    const name = a.followup_by || "Unassigned";
    byPerson.set(name, (byPerson.get(name) ?? 0) + 1);
  });
  const people: PersonRow[] = [...byPerson.entries()]
    .map(([name, achieved]) => ({
      name,
      // Everyone in the target table is counted by who followed up the
      // admission (followup_by) — the admitting officer, not the
      // handing-over counselor.
      role: "Officer",
      target: MONTHLY_ADMISSION_TARGET,
      achieved,
      estimated: achieved * INCENTIVE_PER_ADMISSION,
    }))
    .sort((a, b) => b.achieved - a.achieved);

  const totalPages = Math.max(1, Math.ceil(people.length / PAGE_SIZE));
  const pageRows = people.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const queryString = (overrides: Record<string, string>) => {
    const sp = new URLSearchParams();
    sp.set("month", month);
    if (officer) sp.set("officer", officer);
    if (program) sp.set("program", program);
    if (campus) sp.set("campus", campus);
    for (const [k, v] of Object.entries(overrides)) {
      if (v) sp.set(k, v);
      else sp.delete(k);
    }
    const s = sp.toString();
    return s ? `/admissions?${s}` : "/admissions";
  };

  const progressPct = (n: number, m: number) => (m > 0 ? Math.min(100, Math.round((n / m) * 100)) : 0);

  return (
    <div className="space-y-4">
      <PageTitle title="Admitted Students" subtitle={`Admissions for ${fmtMonthLabel(month)}`} />

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div>
            <label className="block text-sm font-semibold mb-1" htmlFor="month">Month</label>
            <input id="month" name="month" type="month" defaultValue={month} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm" />
          </div>
          <div>
            <label className="block text-sm font-semibold mb-1" htmlFor="officer">Officer</label>
            <select id="officer" name="officer" defaultValue={officer} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm">
              <option value="">All Officers</option>
              {officers.map((o) => (
                <option key={o.id} value={o.full_name}>{o.full_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-semibold mb-1" htmlFor="program">Program</label>
            <select id="program" name="program" defaultValue={program} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm">
              <option value="">All Programs</option>
              {PROGRAMS.map((p) => (
                <option key={p} value={p}>{programShortCode(p)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-semibold mb-1" htmlFor="campus">Campus</label>
            <select id="campus" name="campus" defaultValue={campus} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm">
              <option value="">All Campuses</option>
              {CAMPUSES.map((c) => (
                <option key={c} value={c}>{CAMPUS_LABELS[c]}</option>
              ))}
            </select>
          </div>
          <button type="submit" className={btnBlue}>Filter</button>
        </form>
      </Card>

      {/* Reference headline totals — DataBrandix, December 2026. The live
          cards below and the live admissions table are this CRM's own data. */}
      <Card>
        <h2 className="font-bold mb-1">December 2026 — Reference — DataBrandix Dec 2026</h2>
        <p className="text-xs text-slate-500 mb-3">
          Headline totals as seen in DataBrandix. These are reference figures,
          not live counts from this CRM.
        </p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-500">Total</p>
            <p className="text-2xl font-bold mt-1">524</p>
            <p className="text-xs text-slate-500 mt-1">Fresh 409 • Referral 115 (78% / 22%)</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">Officers</p>
            <p className="text-2xl font-bold mt-1">199/600</p>
            <p className="text-xs text-slate-500 mt-1">401 more needed</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">Counselors</p>
            <p className="text-2xl font-bold mt-1">107/400</p>
            <p className="text-xs text-slate-500 mt-1">293 more needed</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">From walk-in</p>
            <p className="text-2xl font-bold mt-1">68</p>
            <p className="text-xs text-slate-500 mt-1">13% of admissions</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">Paid to referrers</p>
            <p className="text-2xl font-bold mt-1">৳302,000</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">Still to pay</p>
            <p className="text-2xl font-bold mt-1">৳264,500</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">Quote mismatch</p>
            <p className="text-2xl font-bold mt-1">19</p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <p className="text-xs font-semibold text-slate-500">Officers</p>
          <p className="text-2xl font-bold mt-1">{fmtNum(officerAdmissions)}/{fmtNum(OFFICER_TARGET_TOTAL)}</p>
          <div className="h-2 bg-slate-100 rounded-full mt-2 overflow-hidden">
            <div className="h-full bg-blue-600 rounded-full" style={{ width: `${progressPct(officerAdmissions, OFFICER_TARGET_TOTAL)}%` }} />
          </div>
          <p className="text-xs text-slate-500 mt-1">{progressPct(officerAdmissions, OFFICER_TARGET_TOTAL)}% of the {fmtNum(OFFICER_TARGET_TOTAL)} target</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-slate-500">Counselors</p>
          <p className="text-2xl font-bold mt-1">{fmtNum(counselorAdmissions)}/{fmtNum(COUNSELOR_TARGET_TOTAL)}</p>
          <div className="h-2 bg-slate-100 rounded-full mt-2 overflow-hidden">
            <div className="h-full bg-blue-600 rounded-full" style={{ width: `${progressPct(counselorAdmissions, COUNSELOR_TARGET_TOTAL)}%` }} />
          </div>
          <p className="text-xs text-slate-500 mt-1">Counselor admissions are not counted separately yet — see the Education Counselor column per admission below</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-slate-500">Total</p>
          <p className="text-2xl font-bold mt-1">{fmtNum(total)}</p>
          <p className="text-xs text-slate-500 mt-1">Fresh {fmtNum(fresh)} • Referral {fmtNum(referral)}</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-slate-500">Walk-in</p>
          <p className="text-2xl font-bold mt-1">{fmtNum(walkIn)}</p>
          <p className="text-xs text-slate-500 mt-1">Admissions from walk-in leads</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-slate-500">Paid to referrers</p>
          <p className="text-2xl font-bold mt-1">—</p>
          <p className="text-xs text-slate-500 mt-1">Referrer payouts are not recorded anywhere yet</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-slate-500">Still to pay</p>
          <p className="text-2xl font-bold mt-1">—</p>
          <p className="text-xs text-slate-500 mt-1">Referrer payouts are not recorded anywhere yet</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-slate-500">Quote mismatch</p>
          <p className="text-2xl font-bold mt-1">—</p>
          <p className="text-xs text-slate-500 mt-1">No quote data is stored for admissions</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-slate-500">Estimated incentive</p>
          <p className="text-2xl font-bold mt-1">{fmtBDT(total * INCENTIVE_PER_ADMISSION)}</p>
          <p className="text-xs text-slate-500 mt-1">{fmtNum(total)} admissions × {fmtBDT(INCENTIVE_PER_ADMISSION)} (estimated, unpaid)</p>
        </Card>
      </div>

      {!isAdmin && (
        <p className="text-xs text-slate-500">Showing only admissions you followed up.</p>
      )}

      <Card>
        <h2 className="font-bold mb-3">Target &amp; incentive — {fmtMonthLabel(month)}</h2>
        <p className="text-xs text-slate-500 mb-3">
          Reference — DataBrandix Dec 2026: 24 people, estimated total ৳78,720
          (not paid, before settlement), all “Behind”. The table below lists
          the people with admissions in this CRM.
        </p>
        {pageRows.length === 0 ? (
          <EmptyState text="No admissions found for this month." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-500 border-b">
                    <th className="py-2 pr-2 font-semibold">Person</th>
                    <th className="py-2 pr-2 font-semibold">Role</th>
                    <th className="py-2 pr-2 font-semibold">Target</th>
                    <th className="py-2 pr-2 font-semibold">Achieved</th>
                    <th className="py-2 pr-2 font-semibold">Remaining</th>
                    <th className="py-2 pr-2 font-semibold">Progress</th>
                    <th className="py-2 pr-2 font-semibold">Estimated</th>
                    <th className="py-2 pr-2 font-semibold">Estimated not paid</th>
                    <th className="py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((p) => {
                    const pct = Math.round((p.achieved / p.target) * 100);
                    const behind = pct < 100;
                    return (
                      <tr key={p.name} className="border-b last:border-0">
                        <td className="py-2.5 pr-2 font-semibold">{p.name}</td>
                        <td className="py-2.5 pr-2">{p.role}</td>
                        <td className="py-2.5 pr-2">{p.target}</td>
                        <td className="py-2.5 pr-2 font-bold">{p.achieved}</td>
                        <td className="py-2.5 pr-2">{Math.max(0, p.target - p.achieved)}</td>
                        <td className="py-2.5 pr-2 min-w-32">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 bg-slate-100 rounded-full overflow-hidden">
                              <div className={`h-full rounded-full ${behind ? "bg-amber-500" : "bg-green-600"}`} style={{ width: `${Math.min(100, pct)}%` }} />
                            </div>
                            <span className="text-xs font-semibold whitespace-nowrap">{pct}%</span>
                            {behind && <Badge tone="amber">Behind</Badge>}
                          </div>
                        </td>
                        <td className="py-2.5 pr-2 whitespace-nowrap">{fmtBDT(p.estimated)}</td>
                        <td className="py-2.5 pr-2 whitespace-nowrap">{fmtBDT(p.estimated)}</td>
                        <td className="py-2.5">
                          <Badge tone={behind ? "amber" : "green"}>{behind ? "Behind" : "On Track"}</Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between mt-3 text-sm text-slate-600">
              <span>
                Showing {(page - 1) * PAGE_SIZE + 1} to {Math.min(page * PAGE_SIZE, people.length)} of {people.length} entries
              </span>
              <span className="flex gap-2">
                <Link href={queryString({ page: String(Math.max(1, page - 1)) })} className={`${btnGhostSmall} ${page <= 1 ? "opacity-50 pointer-events-none" : ""}`}>Previous</Link>
                <Link href={queryString({ page: String(Math.min(totalPages, page + 1)) })} className={`${btnGhostSmall} ${page >= totalPages ? "opacity-50 pointer-events-none" : ""}`}>Next</Link>
              </span>
            </div>
          </>
        )}
      </Card>

      <Card>
        <h2 className="font-bold mb-2">Admissions this month</h2>
        {admissions.length === 0 ? (
          <EmptyState text="No admissions found for this month." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[900px]">
              <thead>
                <tr className="text-left text-slate-500 border-b">
                  <th className="py-2 pr-2 font-semibold">Student</th>
                  <th className="py-2 pr-2 font-semibold">Program</th>
                  <th className="py-2 pr-2 font-semibold">Source</th>
                  <th className="py-2 pr-2 font-semibold">Type</th>
                  <th className="py-2 pr-2 font-semibold">Admission Officer</th>
                  <th className="py-2 pr-2 font-semibold">Education Counselor</th>
                  <th className="py-2 pr-2 font-semibold">Referrer</th>
                  <th className="py-2 pr-2 font-semibold">Admission Fee</th>
                  <th className="py-2 pr-2 font-semibold">Money breakdown</th>
                  <th className="py-2 font-semibold">Admitted At</th>
                </tr>
              </thead>
              <tbody>
                {admissions.slice(0, 50).map((a) => {
                  const lead = a.lead_id ? leadById.get(a.lead_id) : undefined;
                  return (
                    <tr key={a.id} className="border-b last:border-0">
                      <td className="py-2.5 pr-2 font-semibold">
                        {a.student_name}
                        {a.su_id ? <span className="block text-xs font-normal text-slate-500">{a.su_id}</span> : ""}
                      </td>
                      <td className="py-2.5 pr-2">{a.program ? programShortCode(a.program) : "—"}</td>
                      <td className="py-2.5 pr-2">{lead ? SOURCE_LABELS_EN[lead.source] ?? lead.source : "—"}</td>
                      <td className="py-2.5 pr-2">
                        <Badge tone={a.type === "fresh" ? "green" : "blue"}>{a.type === "fresh" ? "Fresh" : "Referral"}</Badge>
                      </td>
                      <td className="py-2.5 pr-2">{a.followup_by || "—"}</td>
                      <td className="py-2.5 pr-2">
                        {a.lead_id ? (counselorByLead.get(a.lead_id) ?? "—") : "—"}
                      </td>
                      <td className="py-2.5 pr-2">{a.type === "referral" && a.referred_by ? a.referred_by : "—"}</td>
                      <td className="py-2.5 pr-2 whitespace-nowrap">{fmtBDT(a.fee)}</td>
                      <td className="py-2.5 pr-2">
                        <details className="text-xs">
                          <summary className="cursor-pointer font-semibold text-blue-600 hover:underline">
                            Money breakdown
                          </summary>
                          <dl className="mt-1.5 space-y-0.5 text-slate-600">
                            <div className="flex justify-between gap-3">
                              <dt>Admission fee</dt>
                              <dd className="font-semibold text-slate-900">{fmtBDT(a.fee)}</dd>
                            </div>
                            <div className="flex justify-between gap-3">
                              <dt>Admission policy</dt>
                              <dd>{a.admission_policy?.trim() ? a.admission_policy : "Not recorded yet"}</dd>
                            </div>
                            <div className="flex justify-between gap-3">
                              <dt>Type</dt>
                              <dd>{a.type === "fresh" ? "Fresh" : "Referral"}</dd>
                            </div>
                            <div className="flex justify-between gap-3">
                              <dt>Admitted via</dt>
                              <dd>{a.source === "walk_in" ? "Walk-in (on campus)" : a.source === "handover" ? "Handover" : "Not recorded yet"}</dd>
                            </div>
                            {a.type === "referral" && (
                              <div className="flex justify-between gap-3">
                                <dt>Referrer</dt>
                                <dd>{a.referred_by || "—"}</dd>
                              </div>
                            )}
                          </dl>
                          <p className="text-slate-500 mt-1">
                            Only the admission fee is recorded per admission. Amounts
                            paid, balances and referrer payouts are not recorded
                            anywhere yet, so they cannot be shown.
                          </p>
                        </details>
                      </td>
                      <td className="py-2.5 whitespace-nowrap">{fmtDate(a.admitted_on)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {admissions.length > 50 && (
          <p className="text-xs text-slate-500 mt-2">Showing 50 of {admissions.length} admissions.</p>
        )}
        <p className="text-xs text-slate-500 mt-3">
          Education Counselor is the counselor who handed the lead over (the
          handover&apos;s from_officer); a walk-in admitted at the front desk with
          no handover shows “—”. Source comes from the linked lead where one exists.
          Admission policy and admitted-via are recorded only after the proposal
          migration 20261226-on-campus-admit.sql is applied — until then they show
          “Not recorded yet” and the policy lives in the contact log.
        </p>
      </Card>

      <p className="text-xs text-slate-500">
        Notes: estimated incentive is {fmtBDT(INCENTIVE_PER_ADMISSION)} per admission (the same assumption as the dashboard) and
        is entirely &ldquo;not paid&rdquo; because no referrer or incentive payout is recorded anywhere. Admissions store no campus
        or source, so the campus and walk-in figures come from the linked lead where one exists. The Counselors card is 0
        because counselor admissions are not counted separately — the per-admission counselor is in the table&apos;s
        Education Counselor column. The per-person target is {MONTHLY_ADMISSION_TARGET} admissions per month.
      </p>
    </div>
  );
}
