import Link from "next/link";
import { notFound } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { canAdmit } from "@/lib/can-admit";
import { fetchTeamMembers, teamMemberOptionValue } from "@/lib/team-members";
import { Card, EmptyState } from "@/components/ui";
import { SOURCE_LABELS } from "@/lib/constants";
import { STAGE_EN_LABELS } from "./stage-labels";
import { LeadDetailActionRow } from "./action-row";
import { ActivityTimeline } from "./timeline";
import { MarketingConsentCard } from "./marketing-consent";
import { AdmissionJourneyCard } from "@/components/leads/AdmissionJourneyCard";
import { CounselingPanel, type SavedQuote } from "@/components/leads/CounselingPanel";
import { dbRowToFeeRateRow } from "@/lib/course-fees";
import { StudentContactEditCard } from "@/components/leads/StudentContactEditCard";
import { AcademicDetailsEditCard } from "@/components/leads/AcademicDetailsEditCard";
import { CareerUniversityCard } from "@/components/leads/CareerUniversityCard";
import { isContactLogRow, parseContactBody } from "@/components/leads/log-contact-format";
import { fmtDT, fmtDayMonthTime, isChannelNote } from "./helpers";
import type { LeadStage } from "@/lib/types";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* Lead detail page — rebuilt to match the DataBrandix screenshots.    */
/* Header + tabs + action row, then Profile cards in two columns,     */
/* then the Activity Timeline full-width. Fields with no backing      */
/* column/table render as "--" or an honest empty state (see the      */
/* gaps list in the handover report).                                 */
/* ------------------------------------------------------------------ */

const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  coordinator: "Admission Coordinator",
  officer: "Admission Officer",
  counselor: "Education Counselor",
  viewer: "Viewer",
};

const KIND_LABELS: Record<string, string> = {
  call: "Call",
  note: "Note",
  visit: "Visit",
  followup: "Follow-up",
  system: "System",
};

const TABS: { key: string; label: string; icon: string }[] = [
  {
    key: "profile",
    label: "Profile",
    icon: "M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z",
  },
  {
    key: "notes",
    label: "Notes",
    icon: "M9 12h6m-6 4h6M9 8h6M5 3h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z",
  },
  {
    key: "activity",
    label: "Activity",
    icon: "M3 12h4l2.5 6 4-12 2.5 6H21",
  },
  {
    key: "sms",
    label: "SMS History",
    icon: "M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z",
  },
  {
    key: "email",
    label: "Email History",
    icon: "M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75",
  },
  {
    key: "consent",
    label: "Consent History",
    icon: "M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z",
  },
];

/** Summary text stored after the first line of a contact-log body. */
function noteSummary(body: string): string {
  const nl = body.indexOf("\n");
  if (nl >= 0) return body.slice(nl + 1).trim() || "—";
  return "—";
}

export default async function LeadDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const role = session.profile?.role ?? "viewer";
  /* Counselor deep dive (2026-12-26, §3.6 / §5): a counselor's lead page
     shows only Profile, Activity, Email History, Consent History — the
     Notes and SMS History tabs in the supervisor's screenshots are not
     present for that role. Gate the tab list (buttons AND content) by
     the logged-in user's role; all other roles see all six tabs. */
  const isCounselor = role === "counselor";
  const visibleTabs = isCounselor
    ? TABS.filter((t) => t.key !== "notes" && t.key !== "sms")
    : TABS;
  const requestedTab = sp.tab ?? "profile";
  const tab = visibleTabs.some((t) => t.key === requestedTab)
    ? requestedTab
    : "profile";
  const supabase = await createServerSupabase();

  const { data: lead } = await supabase.from("leads").select("*").eq("id", id).single();
  if (!lead) notFound();

  const { data: notes } = await supabase
    .from("lead_notes")
    .select("*")
    .eq("lead_id", id)
    .order("created_at", { ascending: false })
    .limit(200);

  const { data: admission } = await supabase
    .from("admissions")
    .select("*")
    .eq("lead_id", id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: officers } = await supabase
    .from("profiles_public")
    .select("id, full_name, role")
    .in("role", ["officer", "coordinator", "super_admin"])
    .order("full_name");

  /* Owner / Added By pickers (2026-12-28): ALL Active employees from
     the directory via fetchTeamMembers() — including employees with no
     CRM login yet, who are selectable in the roster sense. The
     profiles_public list above stays for the Log Contact handover
     picker, which needs login accounts. */
  const teamMembers = await fetchTeamMembers();

  /* Career & University answers live in the proposal-only table
     lead_career_answers (20261227-lead-career-answers.sql, NOT run):
     a missing table returns an error here, so the card shows its
     pending-migration note and the save reports it instead of
     crashing the page. */
  const { data: careerAnswers, error: careerError } = await supabase
    .from("lead_career_answers")
    .select("question, answer")
    .eq("lead_id", id)
    .order("sort_order", { ascending: true });
  const careerTableMissing = Boolean(careerError);

  /* ---- Counseling Panel data (Task 2, 2026-12-27) ----
     fee_policies / fee_rates live in the proposal-only migrations
     (20261225-databrandix-parity.sql, 20261226-fullaccess-kpi-fees.sql,
     NOT run) and lead_quotes in 20261227-lead-quotes.sql (NOT run):
     a missing table returns an error here, so the panel shows its
     honest "not set up yet" states instead of crashing the page.
     fee_rates is selected with "*" because the two proposal versions
     differ — the parity version has no registration_fee /
     per_credit_fee columns, so naming them would fail if it ran first. */
  const { data: feePolicies, error: feePoliciesError } = await supabase
    .from("fee_policies")
    .select("id, name, semester, year, status")
    .eq("status", "Active")
    .order("year", { ascending: false });
  const feeTablesMissing = Boolean(feePoliciesError);
  const { data: feeRates, error: feeRatesError } = feeTablesMissing
    ? { data: null, error: null }
    : await supabase.from("fee_rates").select("*");
  const feeRatesMissing = Boolean(feeRatesError);
  const { data: savedQuotes, error: quotesError } = await supabase
    .from("lead_quotes")
    .select("*")
    .eq("lead_id", id)
    .order("created_at", { ascending: false });
  const quotesTableMissing = Boolean(quotesError);

  /* ---- Course Fee Generator data (2026-12-28) ----
     fee_rate_rows lives in the proposal-only course-fee migration
     (NOT run yet): a missing table returns an error here, so the
     Counseling Panel's engine preview stays on the old computeFees
     path instead of crashing the page. */
  const { data: feeRateRows, error: feeRateRowsError } = await supabase
    .from("fee_rate_rows")
    .select("*");
  const feeRateRowsMissing = Boolean(feeRateRowsError);

  const allNotes = notes ?? [];
  const writable = canWrite(session);
  const isAdmin = role === "super_admin" || role === "coordinator";
  const canSeeNotes = isAdmin;

  /* ---- People ---- */
  const owner = (officers ?? []).find((o) => o.id === lead.owner_id);
  const ownerRole = owner ? ROLE_LABELS[owner.role] ?? owner.role : null;
  /* Roster owner (2026-12-28): when the lead was assigned to an
     employee with no login, owner_id is NULL and owner_employee_id
     links the roster row. owner_name is still the display source of
     truth; the roster row is only the fallback for role/designation
     and for pre-selecting the edit form. */
  const ownerEmployeeId =
    ("owner_employee_id" in lead ? (lead.owner_employee_id as string | null) : null) ?? null;
  const ownerMember = ownerEmployeeId
    ? teamMembers.find((m) => m.employeeId === ownerEmployeeId)
    : undefined;
  /* Guardian / WhatsApp / referrer-name columns exist only after the
     proposal migrations run (20261225 §1, 20261226-add-lead-parity,
     20261226-lead-detail-parity §2) — read them best-effort from the
     select("*") row; missing columns read as undefined. */
  const leadExtra = lead as {
    parent_name?: string | null;
    parent_phone?: string | null;
    whatsapp_on_mobile?: boolean | null;
    referrer_name?: string | null;
    qualification_type?: string | null;
    previous_institution?: string | null;
    ssc_gpa?: number | null;
    hsc_gpa?: number | null;
    diploma_cgpa?: number | null;
    diploma_technology?: string | null;
    owner_employee_id?: string | null;
    added_by_id?: string | null;
    added_by_name?: string | null;
    added_by_employee_id?: string | null;
  };
  /* The proposal-only academic columns exist only after the pending
     migrations run — select("*") simply omits missing columns, so the
     `in` check below detects whether they are live yet. */
  const academicStorageReady = "qualification_type" in lead && "ssc_gpa" in lead;
  const referrer =
    leadExtra.referrer_name?.trim() ||
    (admission?.referred_by?.trim() ? admission.referred_by.trim() : "") ||
    "--";

  /* Added By (2026-12-28): stored in added_by_name once its columns
     exist (20261226-add-lead-parity.sql + 20261228-lead-owner-employee.
     sql). Before that, the creator is only the author of the FIRST
     lead_notes row — the earliest note, i.e. the last row of this
     newest-first list. */
  const earliestNote = allNotes.length > 0 ? allNotes[allNotes.length - 1] : null;
  const addedByName =
    leadExtra.added_by_name?.trim() || earliestNote?.author_name?.trim() || "";
  const addedByMember =
    (leadExtra.added_by_employee_id
      ? teamMembers.find((m) => m.employeeId === leadExtra.added_by_employee_id)
      : undefined) ??
    (leadExtra.added_by_id
      ? teamMembers.find((m) => m.authId === leadExtra.added_by_id)
      : undefined) ??
    (addedByName ? teamMembers.find((m) => m.name === addedByName) : undefined);
  const addedByValue = addedByMember ? teamMemberOptionValue(addedByMember) : "";

  /* ---- Status / stage ---- */
  const isLost = lead.stage === "rejected_lost";
  const isAdmitted = lead.stage === "admitted";
  const admissionStatus = admission ? "Admitted" : "Pending";
  const stageLabel = isLost ? "Rejected/Lost" : STAGE_EN_LABELS[lead.stage as LeadStage] ?? lead.stage;
  const stageTone: "green" | "red" | "amber" | "blue" = isAdmitted
    ? "green"
    : isLost
      ? "red"
      : lead.stage === "hot_call"
        ? "amber"
        : "blue";
  const sourceLabel = lead.source === "web" ? "Web" : SOURCE_LABELS[lead.source as keyof typeof SOURCE_LABELS] ?? lead.source;

  /* ---- Admission Journey card data (screenshot 2) ---- */
  const latestContact = allNotes.find((n) => isContactLogRow(n.kind, n.body));
  const latestParsed = latestContact ? parseContactBody(latestContact.body) : null;
  const latestProspect = latestParsed?.prospects ?? "";
  const lastContactOutcome =
    latestContact?.outcome === "Answered/Connected"
      ? "Connected (talked)"
      : (latestContact?.outcome ?? "");
  const lastContactText = latestContact
    ? `${latestParsed?.channel || "Contact"}${lastContactOutcome ? ` — ${lastContactOutcome}` : ""} · ${fmtDayMonthTime(latestContact.created_at)}`
    : "No previous contact";
  const journeyNextFollowup = lead.next_followup_at ? fmtDT(lead.next_followup_at) : "—";

  const hasEmail = Boolean(lead.email && lead.email.trim());

  const smsNotes = allNotes.filter((n) => isChannelNote(n.body, "SMS"));
  const emailNotes = allNotes.filter((n) => isChannelNote(n.body, "Email"));
  const plainNoteRows = allNotes.filter((n) => n.kind === "note");

  const tabHref = (t: string) => `/leads/${id}?tab=${t}`;

  return (
    <div className="space-y-4">
      {/* Header: name + breadcrumb */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold leading-tight text-slate-900">{lead.name}</h1>
          <p className="text-sm text-slate-500 mt-0.5 flex items-center gap-1 min-w-0">
            <Link href="/desk" className="hover:text-blue-600 shrink-0">Home</Link>
            <span className="text-slate-300 shrink-0">•</span>
            <Link href="/leads" className="hover:text-blue-600 shrink-0">Admission Lead Contact</Link>
            <span className="text-slate-300 shrink-0">•</span>
            <span className="truncate">{lead.name}</span>
          </p>
        </div>
        {/* Course Fee — opens the generator prefilled from this lead
            (program / results / background; the rest stays editable). */}
        <Link
          href={`/leads/course-fee?leadId=${lead.id}`}
          className="inline-flex items-center gap-1.5 bg-white border border-slate-300 font-semibold rounded-lg px-3.5 py-2 text-sm shrink-0 hover:bg-slate-50"
        >
          Course Fee
        </Link>
      </div>

      {/* Tabs — counselors see only Profile, Activity, Email History,
          Consent History (Notes + SMS History are hidden for them). */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm flex flex-wrap overflow-x-auto">
        {visibleTabs.map((t) => {
          const active = tab === t.key;
          return (
            <Link
              key={t.key}
              href={tabHref(t.key)}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 whitespace-nowrap ${
                active
                  ? "text-blue-600 border-blue-600"
                  : "text-slate-500 border-transparent hover:text-slate-700"
              }`}
            >
              <span
                className={`w-6 h-6 rounded-md flex items-center justify-center ${
                  active ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-500"
                }`}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-3.5 h-3.5" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d={t.icon} />
                </svg>
              </span>
              {t.label}
            </Link>
          );
        })}
      </div>

      {/* Action row */}
      <LeadDetailActionRow
        leadId={lead.id}
        leadName={lead.name}
        leadStage={lead.stage as LeadStage}
        writable={writable}
        isAdmin={isAdmin}
        isPositive={latestProspect === "positive"}
        canAdmit={canAdmit(session)}
        viewerRole={role}
        officers={(officers ?? []).map((o) => ({ id: o.id, full_name: o.full_name, role: o.role }))}
        teamMembers={teamMembers}
      />

      {tab === "profile" && (
        <>
          {/* Counseling Panel (Task 2, 2026-12-27) — live preview, nothing
              saved by Apply; quotes save explicitly to lead_quotes. */}
          <CounselingPanel
            leadId={lead.id}
            program={lead.program ?? ""}
            programLevel={lead.program_level ?? ""}
            feePolicies={(feePolicies ?? []).map((p) => ({
              id: String(p.id),
              name: String(p.name),
              semester: String(p.semester),
              year: Number(p.year) || 0,
              status: String(p.status),
            }))}
            feeRates={feeRatesMissing ? [] : (feeRates ?? []).map((r) => ({
              id: String(r.id),
              policy_id: String(r.policy_id),
              program: String(r.program),
              level: String(r.level ?? ""),
              admission_fee: Number(r.admission_fee) || 0,
              waiver: Number(r.waiver) || 0,
              registration_fee: Number(r.registration_fee) || 0,
              per_credit_fee: Number(r.per_credit_fee) || 0,
            }))}
            feeTablesMissing={feeTablesMissing || feeRatesMissing}
            quotes={quotesTableMissing ? [] : (savedQuotes ?? []).map((q): SavedQuote => ({
              id: String(q.id),
              program: String(q.program),
              shift: String(q.shift),
              fee_category: String(q.fee_category),
              qualification: String(q.qualification ?? ""),
              policy_name: String(q.policy_name ?? ""),
              admission_fee: Number(q.admission_fee) || 0,
              waiver: Number(q.waiver) || 0,
              registration_fee: Number(q.registration_fee) || 0,
              per_credit_fee: Number(q.per_credit_fee) || 0,
              per_credit_after_waiver: Number(q.per_credit_after_waiver) || 0,
              paid_during_admission: Number(q.paid_during_admission) || 0,
              fair_waiver_label: String(q.fair_waiver_label ?? "No fair waiver"),
              fair_waiver_amount: Number(q.fair_waiver_amount) || 0,
              other_waiver_label: q.other_waiver_label ? String(q.other_waiver_label) : null,
              group_waiver_label: q.group_waiver_label ? String(q.group_waiver_label) : null,
              board_waiver_applied: Boolean(q.board_waiver_applied),
              created_at: String(q.created_at),
              created_by_name: String(q.created_by_name ?? ""),
            }))}
            quotesTableMissing={quotesTableMissing}
            feeRateRows={feeRateRowsMissing ? [] : (feeRateRows ?? []).map((r) => dbRowToFeeRateRow(r as Record<string, unknown>))}
            feeRateRowsMissing={feeRateRowsMissing}
            writable={writable}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {/* Left column */}
            <div className="space-y-4">
              {/* Student & Contact — editable card (Task 1, 2026-12-27).
                  The old CardHead Edit button was hardcoded disabled; this
                  card owns its own Edit button + inline edit form. */}
              <StudentContactEditCard
                lead={{
                  id: lead.id,
                  name: lead.name,
                  mobile: lead.mobile,
                  email: lead.email ?? "",
                  source: lead.source,
                  admissionStatus,
                  admitted: Boolean(admission),
                  stageLabel,
                  stageTone,
                  reEnquiryCount: lead.re_enquiry_count ?? 0,
                  sourceLabel,
                  referrer,
                  guardianName: leadExtra.parent_name ?? "",
                  guardianPhone: leadExtra.parent_phone ?? "",
                  whatsappOnMobile: leadExtra.whatsapp_on_mobile ?? false,
                  owner: owner
                    ? { id: owner.id, full_name: owner.full_name, role: owner.role }
                    : null,
                  ownerRoleLabel: ownerRole,
                  ownerEmployee: ownerMember
                    ? {
                        employeeId: ownerMember.employeeId ?? "",
                        name: ownerMember.name,
                        designation: ownerMember.designation,
                        employeeCode: ownerMember.employeeCode,
                        hasProfile: ownerMember.hasProfile,
                      }
                    : null,
                  ownerEmployeeId,
                  addedByName,
                  addedByValue,
                }}
                teamMembers={teamMembers}
                writable={writable}
                isAdmin={isAdmin}
              />

              {/* Academic & Results — editable card (Counseling Panel &
                  Update Lead Contact build, 2026-12-27). The old CardHead
                  Edit button was hardcoded disabled; this card owns its
                  own Edit button + inline Academic Details form. */}
              <AcademicDetailsEditCard
                lead={{
                  id: lead.id,
                  programLevel: lead.program_level ?? "",
                  program: lead.program ?? "",
                  campus: lead.campus ?? null,
                  qualificationType: leadExtra.qualification_type ?? "",
                  previousInstitution: leadExtra.previous_institution ?? "",
                  sscGpa: leadExtra.ssc_gpa ?? null,
                  hscGpa: leadExtra.hsc_gpa ?? null,
                  diplomaCgpa: leadExtra.diploma_cgpa ?? null,
                  diplomaTechnology: leadExtra.diploma_technology ?? "",
                }}
                writable={writable}
                academicStorageReady={academicStorageReady}
              />

              {/* Marketing Consent */}
              <MarketingConsentCard hasEmail={hasEmail} leadId={lead.id} />
            </div>

            {/* Right column */}
            <div className="space-y-4">
              {/* Career & University — editable card (Task 1, 2026-12-27).
                  The old CardHead Edit button was hardcoded disabled and the
                  body was only "Not answered yet."; this card edits
                  free-form question/answer pairs stored in the proposal-only
                  lead_career_answers table. */}
              <CareerUniversityCard
                leadId={lead.id}
                answers={(careerAnswers ?? []).map((a) => ({
                  question: (a as { question: string }).question ?? "",
                  answer: (a as { answer: string }).answer ?? "",
                }))}
                tableMissing={careerTableMissing}
                writable={writable}
              />

              {/* Admission Journey — editable card (screenshot 2) */}
              <AdmissionJourneyCard
                leadId={lead.id}
                leadName={lead.name}
                leadStage={lead.stage as LeadStage}
                isLost={isLost}
                lastContactText={lastContactText}
                prospect={latestProspect}
                nextFollowupText={journeyNextFollowup}
                nextFollowupAt={lead.next_followup_at ?? null}
                campus={lead.campus ?? null}
                lostReason={lead.lost_reason ?? null}
                writable={writable}
              />
            </div>
          </div>

          {/* Activity Timeline (full width) */}
          <ActivityTimeline notes={allNotes} leadCreatedAt={lead.created_at} />
        </>
      )}

      {tab === "notes" && (
        <Card>
          {canSeeNotes ? (
            <>
              <h2 className="font-bold mb-3">Notes</h2>
              {plainNoteRows.length === 0 ? (
                <EmptyState text="No notes for this lead." />
              ) : (
                <ul className="divide-y">
                  {plainNoteRows.map((n) => (
                    <li key={n.id} className="py-2.5 text-sm">
                      <div className="flex justify-between gap-2">
                        <span className="font-semibold">{KIND_LABELS[n.kind] ?? n.kind} — {n.author_name}</span>
                        <span className="text-xs text-slate-500 shrink-0">{fmtDT(n.created_at)}</span>
                      </div>
                      <p className="text-slate-700 mt-0.5">{n.body}</p>
                      {n.outcome && <p className="text-xs text-slate-500">Outcome: {n.outcome}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <div className="py-10 text-center">
              <h2 className="text-xl font-bold">403 | PERMISSION DENIED</h2>
              <p className="text-sm text-slate-500 mt-2">
                You do not have permission to view notes for this lead.
              </p>
              <Link href={tabHref("profile")} className="inline-block mt-4 bg-blue-600 text-white font-semibold rounded-lg px-4 py-2 text-sm">
                Go Back
              </Link>
            </div>
          )}
        </Card>
      )}

      {tab === "activity" && (
        <ActivityTimeline notes={allNotes} leadCreatedAt={lead.created_at} />
      )}

      {tab === "sms" && (
        <Card>
          <h2 className="font-bold mb-3">SMS History</h2>
          {smsNotes.length === 0 ? (
            <EmptyState text="No SMS records found for this lead." />
          ) : (
            <ul className="divide-y">
              {smsNotes.map((n) => (
                <li key={n.id} className="py-2.5 text-sm">
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold">{n.author_name}</span>
                    <span className="text-xs text-slate-500 shrink-0">{fmtDT(n.created_at)}</span>
                  </div>
                  <p className="text-slate-700 mt-0.5">{noteSummary(n.body)}</p>
                  {n.outcome && <p className="text-xs text-slate-500">Outcome: {n.outcome}</p>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {tab === "email" && (
        <Card>
          <h2 className="font-bold mb-3">Email History</h2>
          {emailNotes.length === 0 ? (
            <EmptyState text="No email records found for this lead." />
          ) : (
            <ul className="divide-y">
              {emailNotes.map((n) => (
                <li key={n.id} className="py-2.5 text-sm">
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold">{n.author_name}</span>
                    <span className="text-xs text-slate-500 shrink-0">{fmtDT(n.created_at)}</span>
                  </div>
                  <p className="text-slate-700 mt-0.5">{noteSummary(n.body)}</p>
                  {n.outcome && <p className="text-xs text-slate-500">Outcome: {n.outcome}</p>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {tab === "consent" && (
        <Card>
          <h2 className="font-bold mb-3">Consent History</h2>
          <EmptyState text="No consent records for this lead." />
          <p className="text-xs text-slate-500 text-center -mt-4">
            Consent is not recorded in the CRM database.
          </p>
        </Card>
      )}
    </div>
  );
}
