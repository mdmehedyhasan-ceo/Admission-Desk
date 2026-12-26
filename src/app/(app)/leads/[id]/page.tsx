import Link from "next/link";
import { notFound } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { Card, Badge, EmptyState, BackLink } from "@/components/ui";
import { SOURCE_LABELS, LOST_REASONS } from "@/lib/constants";
import { LeadDetailActions } from "@/components/leads/LogContactModal";
import { STAGE_EN_LABELS } from "./stage-labels";
import type { LeadStage } from "@/lib/types";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* English date/time formatting (DD-MM-YYYY, 12-hour clock).           */
/* The shared format helpers use Bengali digits, so this page formats  */
/* locally to stay English-only, per the rebuild spec.                 */
/* ------------------------------------------------------------------ */

function fmtDT(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  let h = d.getHours();
  const ampm = h < 12 ? "AM" : "PM";
  h = h % 12 === 0 ? 12 : h % 12;
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${dd}-${mm}-${yyyy}, ${String(h).padStart(2, "0")}:${min} ${ampm}`;
}

function fmtD(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${d.getFullYear()}`;
}

const CAMPUS_EN: Record<string, string> = {
  mohakhali: "Mohakhali",
  panthapath: "Panthapath",
  uttara: "Uttara",
};

const LEVEL_EN: Record<string, string> = {
  Undergrad: "Undergraduate",
  Postgrad: "Postgraduate",
  Undergraduate: "Undergraduate",
  Postgraduate: "Postgraduate",
};

const KIND_LABELS: Record<string, string> = {
  call: "Call",
  note: "Note",
  visit: "Visit",
  followup: "Follow-up",
  system: "System",
};

const TABS: { key: string; label: string }[] = [
  { key: "profile", label: "Profile" },
  { key: "notes", label: "Notes" },
  { key: "activity", label: "Activity" },
  { key: "sms", label: "SMS History" },
  { key: "email", label: "Email History" },
  { key: "consent", label: "Consent History" },
];

const COMM_TABS: { key: string; label: string }[] = [
  { key: "call", label: "Call" },
  { key: "whatsapp", label: "WhatsApp" },
  { key: "sms", label: "SMS" },
  { key: "email", label: "Email" },
];

/** Summary text stored after the first line of a contact-log body. */
function noteSummary(body: string): string {
  const nl = body.indexOf("\n");
  if (nl >= 0) return body.slice(nl + 1).trim() || "—";
  return "—";
}

function isChannelNote(body: string, channel: string): boolean {
  return body.startsWith(`[${channel}]`);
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
  const tab = sp.tab ?? "profile";
  const comm = sp.comm ?? "call";
  const supabase = await createServerSupabase();

  const { data: lead } = await supabase.from("leads").select("*").eq("id", id).single();
  if (!lead) notFound();

  const { data: notes } = await supabase
    .from("lead_notes")
    .select("*")
    .eq("lead_id", id)
    .order("created_at", { ascending: false })
    .limit(200);

  const { data: visits } = await supabase
    .from("visits")
    .select("*")
    .eq("lead_id", id)
    .order("scheduled_for", { ascending: false })
    .limit(20);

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

  const allNotes = notes ?? [];
  const allVisits = visits ?? [];
  const role = session.profile?.role ?? "viewer";
  const writable = canWrite(session);
  const isAdmin = role === "super_admin" || role === "coordinator";
  const canSeeNotes = isAdmin;

  /* ---- Counts (Contact Attempts / totals) ---- */
  const totalCalls = allNotes.filter((n) => n.kind === "call").length;
  const totalWhatsApp = allNotes.filter((n) => isChannelNote(n.body, "WhatsApp")).length;
  const totalSms = allNotes.filter((n) => isChannelNote(n.body, "SMS")).length;
  const totalEmails = allNotes.filter((n) => isChannelNote(n.body, "Email")).length;
  const plainNotes = allNotes.filter(
    (n) =>
      n.kind === "note" &&
      !isChannelNote(n.body, "WhatsApp") &&
      !isChannelNote(n.body, "SMS") &&
      !isChannelNote(n.body, "Email")
  ).length;
  const totalVisits = allVisits.length;
  const totalActivities = allNotes.length + allVisits.length;
  const contactAttempts = allNotes.length;

  /* ---- Stage history (parsed from the system notes Log Contact writes) ---- */
  const stageChangeNotes = allNotes.filter(
    (n) => n.kind === "system" && n.body.startsWith("Stage changed from ")
  );
  const latestStageChange = stageChangeNotes[0];
  let previousStage: string | null = null;
  if (latestStageChange) {
    const m = latestStageChange.body.match(/^Stage changed from (.+) to (.+?)( \(reason: .+\))?$/);
    if (m) previousStage = m[1];
  }
  const stageSince = latestStageChange ? fmtDT(latestStageChange.created_at) : "N/A";

  /* ---- Follow-up status ---- */
  const now = new Date();
  let followUpStatus: { label: string; tone: "red" | "amber" | "green" | "slate" } = {
    label: "No follow-up",
    tone: "slate",
  };
  if (lead.next_followup_at) {
    const fu = new Date(lead.next_followup_at);
    const sameDay =
      fu.getFullYear() === now.getFullYear() &&
      fu.getMonth() === now.getMonth() &&
      fu.getDate() === now.getDate();
    if (fu < now && !sameDay) followUpStatus = { label: "Overdue", tone: "red" };
    else if (sameDay) followUpStatus = { label: "Due Today", tone: "amber" };
    else followUpStatus = { label: "Upcoming", tone: "green" };
  }

  const latestNote = allNotes[0];
  const lastRemark = latestNote ? latestNote.body.replace(/^\[(Call|WhatsApp|SMS|Email)\] ?/, "").trim() || "—" : "—";
  const status =
    lead.stage === "admitted" ? "Admitted" : lead.stage === "rejected_lost" ? "Lost" : "Active";
  const studentType =
    lead.source === "walk_in" ? "Walk-in" : lead.source === "referral" ? "Referral" : "Fresh";
  const leadType = lead.re_enquiry_count > 0 ? "Re-inquiry" : "Fresh";

  /* ---- Overview grid (spec section 4, exact field labels, in order) ---- */
  const overview: { label: string; value: string }[] = [
    { label: "Lead ID", value: lead.id.slice(0, 8) },
    { label: "Created", value: fmtDT(lead.created_at) },
    { label: "Program", value: lead.program || "—" },
    { label: "Created By", value: "N/A" },
    { label: "Status", value: status },
    { label: "Source", value: SOURCE_LABELS[lead.source as keyof typeof SOURCE_LABELS] ?? lead.source },
    { label: "Level", value: LEVEL_EN[lead.program_level] ?? lead.program_level },
    { label: "Referral", value: lead.source === "referral" ? "Referral" : "No Referrer" },
    { label: "Lead Type", value: leadType },
    { label: "Referrer", value: "N/A" },
    { label: "Student Type", value: studentType },
    { label: "Email", value: lead.email || "N/A" },
    { label: "Mobile", value: lead.mobile },
    { label: "WhatsApp", value: "N/A" },
    { label: "Campus", value: lead.campus ? CAMPUS_EN[lead.campus] ?? lead.campus : "N/A" },
    { label: "Admission Confirmed", value: lead.stage === "admitted" ? "Yes" : "No" },
    { label: "Assigned Officer", value: lead.owner_name || "Unassigned" },
    { label: "Contact Attempts", value: String(contactAttempts) },
    { label: "Last Contacted", value: lead.last_contact_at ? fmtDT(lead.last_contact_at) : "—" },
    { label: "Last Remark", value: lastRemark },
    { label: "Next Follow-up", value: lead.next_followup_at ? fmtDT(lead.next_followup_at) : "—" },
    { label: "Follow-up Type", value: "N/A" },
    { label: "Follow-up Status", value: followUpStatus.label },
    { label: "Stage", value: STAGE_EN_LABELS[lead.stage as LeadStage] ?? lead.stage },
    { label: "Previous Stage", value: previousStage ?? "N/A" },
    { label: "Current Stage Since", value: stageSince },
    { label: "Admission", value: admission ? "Confirmed" : "N/A" },
    { label: "Admitted Program", value: admission?.program || "N/A" },
    { label: "Admitted Campus", value: "N/A" },
    { label: "Admitted Officer", value: admission?.followup_by || "N/A" },
    { label: "Admitted At", value: admission ? fmtD(admission.admitted_on) : "N/A" },
    { label: "Lead Owner", value: lead.owner_name || "Unassigned" },
    { label: "Lead Owner Since", value: "N/A" },
    { label: "Lead Manager", value: "N/A" },
    { label: "Lead Manager Since", value: "N/A" },
    { label: "Parent Name", value: "N/A" },
    { label: "Parent Phone", value: "N/A" },
    { label: "SSC GPA", value: "N/A" },
    { label: "HSC GPA", value: "N/A" },
    { label: "SSC Board", value: "N/A" },
    { label: "HSC Board", value: "N/A" },
    { label: "SSC Year", value: "N/A" },
    { label: "HSC Year", value: "N/A" },
    { label: "SSC Institution", value: "N/A" },
    { label: "HSC Institution", value: "N/A" },
    { label: "SSC Group", value: "N/A" },
    { label: "HSC Group", value: "N/A" },
    { label: "SSC Result", value: "N/A" },
    { label: "HSC Result", value: "N/A" },
    { label: "Additional Notes", value: "N/A" },
    { label: "Total Calls", value: String(totalCalls) },
    { label: "Total WhatsApp Messages", value: String(totalWhatsApp) },
    { label: "Total SMS", value: String(totalSms) },
    { label: "Total Emails", value: String(totalEmails) },
    { label: "Total Visits", value: String(totalVisits) },
    { label: "Total Notes", value: String(plainNotes) },
    { label: "Total Activities", value: String(totalActivities) },
  ];

  /* ---- Communication tab rows ---- */
  const commNotes =
    comm === "call"
      ? allNotes.filter((n) => n.kind === "call")
      : comm === "whatsapp"
        ? allNotes.filter((n) => isChannelNote(n.body, "WhatsApp"))
        : comm === "sms"
          ? allNotes.filter((n) => isChannelNote(n.body, "SMS"))
          : allNotes.filter((n) => isChannelNote(n.body, "Email"));

  const smsNotes = allNotes.filter((n) => isChannelNote(n.body, "SMS"));
  const emailNotes = allNotes.filter((n) => isChannelNote(n.body, "Email"));
  const plainNoteRows = allNotes.filter((n) => n.kind === "note");

  const tabHref = (t: string) => `/leads/${id}?tab=${t}`;

  return (
    <div className="space-y-4">
      <BackLink href="/leads" label="Lead Contacts" />

      <LeadDetailActions
        leadId={lead.id}
        leadName={lead.name}
        leadStage={lead.stage as LeadStage}
        leadMobile={lead.mobile}
        writable={writable}
        isAdmin={isAdmin}
        officers={(officers ?? []).map((o) => ({ id: o.id, full_name: o.full_name }))}
      />

      {/* Page tabs (spec exact labels) */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={tabHref(t.key)}
            className={`px-4 py-2 text-sm font-semibold rounded-t-lg ${
              tab === t.key
                ? "bg-blue-600 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {tab === "profile" && (
        <>
          {/* Overview */}
          <Card>
            <div className="bg-blue-600 text-white font-bold rounded-t-xl -m-4 mb-4 px-4 py-2.5">
              Overview
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
              {overview.map((row) => (
                <div key={row.label} className="flex gap-2">
                  <dt className="w-44 shrink-0 text-slate-500">{row.label}</dt>
                  <dd className="font-semibold break-words">
                    {row.label === "Follow-up Status" ? (
                      <Badge tone={followUpStatus.tone}>{row.value}</Badge>
                    ) : row.label === "Stage" ? (
                      <Badge
                        tone={
                          lead.stage === "admitted"
                            ? "green"
                            : lead.stage === "rejected_lost"
                              ? "red"
                              : lead.stage === "hot_call"
                                ? "amber"
                                : "blue"
                        }
                      >
                        {row.value}
                      </Badge>
                    ) : (
                      row.value
                    )}
                  </dd>
                </div>
              ))}
            </dl>

            <div className="mt-5 rounded-xl border border-slate-200 p-3">
              <h3 className="font-bold text-sm mb-1">Source Details</h3>
              <p className="text-sm text-slate-700">Ad Name: N/A</p>
              <p className="text-sm text-slate-700">Ad Set Name: N/A</p>
              <p className="text-xs text-slate-500 mt-1">
                Ad name / ad set are not stored in the CRM database.
              </p>
            </div>
            {lead.lost_reason && (
              <p className="text-sm mt-3">
                <span className="text-slate-500">Lost Reason: </span>
                <span className="font-semibold">{lead.lost_reason}</span>
              </p>
            )}
          </Card>

          {/* Communication */}
          <Card>
            <div className="bg-blue-600 text-white font-bold rounded-t-xl -m-4 mb-4 px-4 py-2.5">
              Communication
            </div>
            <div className="flex flex-wrap gap-1 mb-3">
              {COMM_TABS.map((c) => (
                <Link
                  key={c.key}
                  href={`/leads/${id}?tab=profile&comm=${c.key}`}
                  className={`px-3 py-1.5 text-sm font-semibold rounded-lg ${
                    comm === c.key ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {c.label}
                </Link>
              ))}
            </div>
            {commNotes.length === 0 ? (
              <EmptyState text={`No ${COMM_TABS.find((c) => c.key === comm)?.label ?? ""} records found for this lead.`} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-slate-500 border-b">
                      <th className="py-2 pr-2">SL</th>
                      <th className="py-2 pr-2">Outcome</th>
                      <th className="py-2 pr-2">Call Notes</th>
                      <th className="py-2 pr-2">Call Summary</th>
                      <th className="py-2 pr-2">Duration</th>
                      <th className="py-2">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {commNotes.map((n, i) => (
                      <tr key={n.id} className="border-b last:border-0 align-top">
                        <td className="py-2 pr-2">{i + 1}</td>
                        <td className="py-2 pr-2">{n.outcome || "—"}</td>
                        <td className="py-2 pr-2">{noteSummary(n.body)}</td>
                        <td className="py-2 pr-2">{noteSummary(n.body)}</td>
                        <td className="py-2 pr-2">—</td>
                        <td className="py-2 whitespace-nowrap">{fmtDT(n.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-xs text-slate-500 mt-2">
                  Duration is not stored in the CRM database, so it shows as —.
                </p>
              </div>
            )}
          </Card>

          {/* Visit History */}
          <Card>
            <h2 className="font-bold mb-2">Visit History</h2>
            {allVisits.length === 0 ? (
              <EmptyState text="No visit records found." />
            ) : (
              <ul className="divide-y">
                {allVisits.map((v) => (
                  <li key={v.id} className="py-2 text-sm flex justify-between gap-2">
                    <span>
                      {fmtDT(v.scheduled_for)} • {CAMPUS_EN[v.campus] ?? v.campus}
                      <span className="block text-xs text-slate-500">
                        {v.notes || "—"} • Officer: {v.assigned_officer_name || "—"}
                      </span>
                    </span>
                    <Badge tone={v.status === "visited" ? "green" : v.status === "no_show" ? "red" : "blue"}>
                      {v.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Task Management */}
          <Card>
            <h2 className="font-bold mb-2">Task Management</h2>
            <EmptyState text="No tasks found for this lead." />
            <p className="text-xs text-slate-500 text-center -mt-4">
              Tasks in the CRM are not linked to a lead, so none can be shown here.
            </p>
          </Card>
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
        <Card>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold">Recent Activity</h2>
            <Link href={tabHref("activity")} className="bg-blue-600 text-white font-semibold rounded-lg px-3 py-1.5 text-sm">
              Refresh
            </Link>
          </div>
          {allNotes.length === 0 ? (
            <EmptyState text="No activity yet for this lead." />
          ) : (
            <ul className="space-y-3">
              {allNotes.map((n) => (
                <li key={n.id} className="flex gap-3 text-sm">
                  <span className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${n.kind === "call" ? "bg-green-500" : n.kind === "system" ? "bg-blue-500" : n.kind === "visit" ? "bg-amber-500" : "bg-slate-400"}`} />
                  <div>
                    <p className="font-semibold">
                      {n.kind === "system" && n.body.startsWith("Stage changed from ")
                        ? n.body
                        : n.kind === "call"
                          ? "Call outcome logged"
                          : n.kind === "visit"
                            ? "Visit logged"
                            : n.kind === "followup"
                              ? "Follow-up set"
                              : n.body}
                    </p>
                    <p className="text-xs text-slate-500">
                      {n.author_name || "System"} • {fmtDT(n.created_at)}
                    </p>
                    {n.kind !== "system" && n.body && (
                      <p className="text-slate-700 mt-0.5">{n.body}</p>
                    )}
                  </div>
                </li>
              ))}
              <li className="flex gap-3 text-sm">
                <span className="mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 bg-slate-400" />
                <div>
                  <p className="font-semibold">Lead created</p>
                  <p className="text-xs text-slate-500">{fmtDT(lead.created_at)}</p>
                </div>
              </li>
            </ul>
          )}
        </Card>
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

      {writable && (
        <p className="text-xs text-slate-400">
          Lost reasons: {LOST_REASONS.join(", ")}.
        </p>
      )}
    </div>
  );
}
