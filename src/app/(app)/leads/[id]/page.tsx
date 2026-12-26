import Link from "next/link";
import { notFound } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { Card, Badge, EmptyState } from "@/components/ui";
import { SOURCE_LABELS } from "@/lib/constants";
import { STAGE_EN_LABELS } from "./stage-labels";
import { LeadDetailActionRow } from "./action-row";
import { ActivityTimeline } from "./timeline";
import { MarketingConsentCard } from "./marketing-consent";
import { channelOf, contactChannelOf, fmtDT, isChannelNote, wholeDaysBetween } from "./helpers";
import type { LeadStage } from "@/lib/types";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ */
/* Lead detail page — rebuilt to match the DataBrandix screenshots.    */
/* Header + tabs + action row, then Profile cards in two columns,     */
/* then the Activity Timeline full-width. Fields with no backing      */
/* column/table render as "--" or an honest empty state (see the      */
/* gaps list in the handover report).                                 */
/* ------------------------------------------------------------------ */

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

const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  coordinator: "Admission Coordinator",
  officer: "Admission Officer",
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

const JOURNEY_STEPS: { value: string; label: string }[] = [
  { value: "new_lead", label: "New Lead" },
  { value: "in_contact", label: "In Contact" },
  { value: "hot_call", label: "Hot Call" },
  { value: "visit_scheduled", label: "Visit Scheduled" },
  { value: "visited", label: "Visited" },
  { value: "admitted", label: "Admitted" },
];

/** Summary text stored after the first line of a contact-log body. */
function noteSummary(body: string): string {
  const nl = body.indexOf("\n");
  if (nl >= 0) return body.slice(nl + 1).trim() || "—";
  return "—";
}

function CardIcon({ bg, d }: { bg: string; d: string }) {
  return (
    <span className={`w-7 h-7 rounded-lg ${bg} text-white flex items-center justify-center shrink-0`}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-4 h-4" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d={d} />
      </svg>
    </span>
  );
}

function CardHead({
  bg,
  icon,
  title,
}: {
  bg: string;
  icon: string;
  title: string;
}) {
  return (
    <div className="flex items-center gap-2 mb-2">
      <CardIcon bg={bg} d={icon} />
      <h2 className="font-bold text-slate-900">{title}</h2>
      <button
        type="button"
        disabled
        title="Editing this section is not available yet — there is no edit form."
        className="ml-auto inline-flex items-center gap-1 bg-white border border-slate-300 font-semibold rounded-lg px-2.5 py-1 text-xs text-slate-500 disabled:opacity-60"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-3.5 h-3.5" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10" />
        </svg>
        Edit
      </button>
    </div>
  );
}

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2 py-2.5 border-b border-slate-100 last:border-0 text-sm">
      <dt className="w-40 shrink-0 text-slate-500">{label}</dt>
      <dd className="font-medium text-slate-900 break-words min-w-0">{children}</dd>
    </div>
  );
}

function PersonValue({ name, role }: { name: string; role: string | null }) {
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <span className="flex items-center gap-2">
      <span className="w-7 h-7 rounded-full bg-slate-200 text-slate-600 text-xs font-bold flex items-center justify-center shrink-0">
        {initial}
      </span>
      <span>
        <span className="block leading-tight">{name}</span>
        {role && <span className="block text-xs text-slate-500 font-normal leading-tight">{role}</span>}
      </span>
    </span>
  );
}

const TOP_BORDER = "border-t-[3px] border-t-sky-500";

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

  /* ---- People ---- */
  const owner = (officers ?? []).find((o) => o.id === lead.owner_id);
  const ownerRole = owner ? ROLE_LABELS[owner.role] ?? owner.role : null;
  const referrer = admission?.referred_by?.trim() ? admission.referred_by.trim() : "--";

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

  /* ---- Contact attempts (from the contact log) ---- */
  // Call = Phone Call rows (kind='call') + WhatsApp Call rows (kind='note'
  // with a [WhatsApp Call] prefix, as written by the Log Contact modal).
  const totalCalls = allNotes.filter(
    (n) => n.kind === "call" || contactChannelOf(n.body) === "WhatsApp Call"
  ).length;
  const totalMessages = allNotes.filter((n) => channelOf(n.body) !== null).length;
  // In-person = visit rows + [In-person] contact-log rows.
  const totalInPerson = allNotes.filter(
    (n) => n.kind === "visit" || contactChannelOf(n.body) === "In-person"
  ).length;
  const contactAttempts = totalCalls + totalMessages + totalInPerson;
  const totalVisits = allVisits.length;

  /* ---- Stage history (parsed from the system notes Log Contact writes) ---- */
  const stageChangeNotes = allNotes.filter(
    (n) => n.kind === "system" && n.body.startsWith("Stage changed from ")
  );
  const latestStageChange = stageChangeNotes[0];
  const stageStart = latestStageChange ? new Date(latestStageChange.created_at) : new Date(lead.created_at);
  const daysInStage = wholeDaysBetween(stageStart, new Date());
  const contactsInStage = allNotes.filter(
    (n) => n.kind !== "system" && new Date(n.created_at) >= stageStart
  ).length;

  /* ---- Visits / follow-up ---- */
  const now = new Date();
  const nextVisit = allVisits
    .filter((v) => v.status === "upcoming" && new Date(v.scheduled_for) >= now)
    .sort((a, b) => new Date(a.scheduled_for).getTime() - new Date(b.scheduled_for).getTime())[0];
  const nextFollowUp = lead.next_followup_at
    ? fmtDT(lead.next_followup_at)
    : isLost
      ? "✓ No follow-up needed."
      : "—";

  const currentStepIdx = isLost
    ? -1
    : JOURNEY_STEPS.findIndex((s) => s.value === lead.stage);
  const hasEmail = Boolean(lead.email && lead.email.trim());

  const smsNotes = allNotes.filter((n) => isChannelNote(n.body, "SMS"));
  const emailNotes = allNotes.filter((n) => isChannelNote(n.body, "Email"));
  const plainNoteRows = allNotes.filter((n) => n.kind === "note");

  const tabHref = (t: string) => `/leads/${id}?tab=${t}`;

  return (
    <div className="space-y-4">
      {/* Header: name + breadcrumb */}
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

      {/* Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm flex flex-wrap overflow-x-auto">
        {TABS.map((t) => {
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
        officers={(officers ?? []).map((o) => ({ id: o.id, full_name: o.full_name }))}
      />

      {tab === "profile" && (
        <>
          {/* Counseling Panel (collapsible live preview — nothing saved) */}
          <details
            open
            className="bg-white rounded-xl border border-slate-200 border-t-[3px] border-t-sky-500 shadow-sm px-4 py-3"
          >
            <summary className="flex items-center gap-2 cursor-pointer list-none">
              <span className="w-7 h-7 rounded-lg bg-violet-500 text-white flex items-center justify-center shrink-0">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-4 h-4" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z" />
                </svg>
              </span>
              <span className="font-bold text-slate-900">Counseling Panel</span>
              <span className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 bg-slate-100 rounded-full px-2.5 py-1">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                Live preview — nothing saved
              </span>
              <span className="text-slate-400 text-sm" aria-hidden="true">▾</span>
            </summary>
            <p className="text-sm text-slate-500 mt-3">
              No counseling notes have been added for this lead yet.
            </p>
          </details>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {/* Left column */}
            <div className="space-y-4">
              {/* Student & Contact */}
              <Card className={TOP_BORDER}>
                <CardHead
                  bg="bg-blue-600"
                  icon="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z"
                  title="Student & Contact"
                />
                <dl>
                  <FieldRow label="Name">{lead.name}</FieldRow>
                  <FieldRow label="Admission Status">
                    <Badge tone={admission ? "green" : "amber"}>{admissionStatus}</Badge>
                  </FieldRow>
                  <FieldRow label="Stage">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={stageTone}>{stageLabel}</Badge>
                      {(lead.re_enquiry_count ?? 0) > 0 && (
                        <Badge tone="amber">Re-Enquire ×{lead.re_enquiry_count}</Badge>
                      )}
                    </span>
                  </FieldRow>
                  <FieldRow label="Source">
                    <Badge tone="blue">{sourceLabel}</Badge>
                  </FieldRow>
                  <FieldRow label="Reference (Referrer)">{referrer}</FieldRow>
                  <FieldRow label="Lead Owner">
                    {owner ? <PersonValue name={owner.full_name} role={ownerRole} /> : "Unassigned"}
                  </FieldRow>
                  <FieldRow label="Added By">--</FieldRow>
                  <FieldRow label="Education Counselor">--</FieldRow>
                </dl>
                <p className="text-xs text-slate-500 mt-2">
                  Added By and Education Counselor are not stored in the CRM yet, so they show as --.
                </p>
                <div className="mt-3 pt-3 border-t border-slate-100">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-sky-500 text-white flex items-center justify-center">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-3 h-3" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
                      </svg>
                    </span>
                    Contact &amp; Guardian
                  </p>
                  <dl className="mt-1">
                    <FieldRow label="Mobile">
                      <span className="flex items-center gap-1.5">
                        {lead.mobile}
                        <span className="w-5 h-5 rounded-full bg-green-500 text-white flex items-center justify-center" title="WhatsApp number">
                          <svg viewBox="0 0 24 24" fill="currentColor" className="w-3 h-3" aria-hidden="true">
                            <path d="M12 2a10 10 0 00-8.6 15.1L2 22l5.1-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.6-6.1c-.3-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1-.2.3-.6.8-.8 1-.1.2-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.3-.4 0-.5.1-.7l.4-.5c.1-.2.1-.3 0-.5l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1.1 2.7c.1.2 1.9 2.9 4.5 4 .6.3 1.1.4 1.5.6.6.2 1.2.2 1.6.1.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2-.1-.1-.3-.2-.5-.3z" />
                          </svg>
                        </span>
                      </span>
                    </FieldRow>
                    <FieldRow label="Email">{lead.email || "--"}</FieldRow>
                  </dl>
                </div>
              </Card>

              {/* Academic & Results */}
              <Card className={TOP_BORDER}>
                <CardHead
                  bg="bg-violet-600"
                  icon="M4.26 10.147a60.436 60.436 0 00-.491 6.347A48.627 48.627 0 0112 20.904a48.627 48.627 0 018.232-4.41 60.46 60.46 0 00-.491-6.347m-15.482 0a50.57 50.57 0 00-2.658-.813A59.905 59.905 0 0112 3.493a59.902 59.902 0 0110.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.697 50.697 0 0112 13.489a50.702 50.702 0 017.74-3.342M6.75 15a.75.75 0 100-1.5.75.75 0 000 1.5zm0 0v-3.675A55.378 55.378 0 0112 8.443m-7.007 11.55A5.981 5.981 0 006.75 15.75v-1.5"
                  title="Academic & Results"
                />
                <dl>
                  <FieldRow label="Program Level">
                    {lead.program_level ? (
                      <Badge tone="purple">{LEVEL_EN[lead.program_level] ?? lead.program_level}</Badge>
                    ) : (
                      "--"
                    )}
                  </FieldRow>
                  <FieldRow label="Interested Program">
                    {lead.program ? <Badge tone="blue">{lead.program}</Badge> : "--"}
                  </FieldRow>
                  <FieldRow label="Qualification">--</FieldRow>
                  <FieldRow label="SSC GPA">--</FieldRow>
                  <FieldRow label="HSC GPA">--</FieldRow>
                  <FieldRow label="Diploma CGPA">--</FieldRow>
                  <FieldRow label="Diploma Technology">--</FieldRow>
                  <FieldRow label="Previous Institution">--</FieldRow>
                </dl>
                <p className="text-xs text-slate-500 mt-2">
                  Qualification, GPA and institution details are not stored in the CRM yet, so they show as --.
                </p>
              </Card>

              {/* Marketing Consent */}
              <MarketingConsentCard hasEmail={hasEmail} leadId={lead.id} />
            </div>

            {/* Right column */}
            <div className="space-y-4">
              {/* Career & University */}
              <Card className={TOP_BORDER}>
                <CardHead
                  bg="bg-amber-500"
                  icon="M20.25 14.787a8.25 8.25 0 01-8.25 8.25 8.25 8.25 0 01-8.25-8.25V8.25m16.5 6.537L12 21.75 3.75 14.787V8.25a8.25 8.25 0 0116.5 0v6.537z"
                  title="Career & University"
                />
                <p className="text-sm text-slate-500">Not answered yet.</p>
              </Card>

              {/* Admission Journey */}
              <Card className={TOP_BORDER}>
                <div className="flex items-center gap-2 mb-2">
                  <CardIcon
                    bg="bg-sky-500"
                    d="M3 3v1.5M3 21v-6m0 0l2.77-.61a1.5 1.5 0 011.06.36l1.42 1.42a1.5 1.5 0 002.12 0l2.12-2.12a1.5 1.5 0 012.12 0l1.42 1.42a1.5 1.5 0 001.06.36L21 15m0 6V3m0 18l-6-3"
                  />
                  <h2 className="font-bold text-slate-900">Admission Journey</h2>
                  <button
                    type="button"
                    disabled
                    title="Editing this section is not available yet — there is no edit form."
                    className="ml-auto inline-flex items-center gap-1 bg-white border border-slate-300 font-semibold rounded-lg px-2.5 py-1 text-xs text-slate-500 disabled:opacity-60"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-3.5 h-3.5" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10" />
                    </svg>
                    Edit
                  </button>
                </div>

                {/* Stepper */}
                <div className="flex items-start mt-3 mb-4">
                  {JOURNEY_STEPS.map((s, i) => {
                    const done = currentStepIdx >= 0 && i <= currentStepIdx;
                    return (
                      <div key={s.value} className="flex-1 flex flex-col items-center relative">
                        {i > 0 && (
                          <span
                            className={`absolute top-[7px] right-1/2 w-full h-0.5 ${currentStepIdx >= i ? "bg-blue-500" : "bg-slate-200"}`}
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={`relative z-10 w-4 h-4 rounded-full border-2 ${
                            done ? "bg-blue-500 border-blue-500" : "bg-white border-slate-300"
                          }`}
                        />
                        <span className={`text-[11px] mt-1.5 text-center leading-tight ${done ? "text-slate-700 font-semibold" : "text-slate-400"}`}>
                          {s.label}
                        </span>
                      </div>
                    );
                  })}
                  {isLost && (
                    <span className="ml-2 mt-0.5 inline-flex items-center gap-1 text-xs font-semibold rounded-full px-2 py-0.5 bg-slate-100 text-slate-700 whitespace-nowrap">
                      <svg viewBox="0 0 24 24" fill="currentColor" className="w-3 h-3" aria-hidden="true">
                        <path d="M12 2a10 10 0 100 20 10 10 0 000-20zm4.3 13.3a1 1 0 01-1.4 1.4L12 13.8l-2.9 2.9a1 1 0 01-1.4-1.4l2.9-2.9-2.9-2.9a1 1 0 011.4-1.4L12 10.2l2.9-2.9a1 1 0 011.4 1.4L13.4 11.4l2.9 2.9z" />
                      </svg>
                      Lost
                    </span>
                  )}
                </div>

                <dl>
                  <FieldRow label="Deal">{lead.name}</FieldRow>
                  <FieldRow label="Pipeline">
                    <Badge tone="slate">Default Pipeline</Badge>
                  </FieldRow>
                  <FieldRow label="In This Stage">
                    {daysInStage} day(s) • {contactsInStage} contact(s)
                  </FieldRow>
                  <FieldRow label="Assigned Campus">
                    {lead.campus ? CAMPUS_EN[lead.campus] ?? lead.campus : "--"}
                  </FieldRow>
                  <FieldRow label="Campus Visit">
                    {nextVisit ? fmtDT(nextVisit.scheduled_for) : "--"}
                  </FieldRow>
                  <FieldRow label="Visits">{totalVisits > 0 ? String(totalVisits) : "--"}</FieldRow>
                  <FieldRow label="Next Follow-up">{nextFollowUp}</FieldRow>
                  <FieldRow label={`Contact Attempts (${contactAttempts})`}>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="blue">Call {totalCalls}</Badge>
                      <Badge tone="blue">Message {totalMessages}</Badge>
                      <Badge tone="purple">In-person {totalInPerson}</Badge>
                    </span>
                  </FieldRow>
                </dl>
                {lead.lost_reason && (
                  <p className="text-sm mt-3">
                    <span className="text-slate-500">Lost Reason: </span>
                    <span className="font-semibold">{lead.lost_reason}</span>
                  </p>
                )}
              </Card>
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
