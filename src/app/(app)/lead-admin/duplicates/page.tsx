import { createServerSupabase } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { PageHeader, Card, EmptyState } from "@/components/ui";
import DuplicateGroup from "./DuplicateGroup";

export const dynamic = "force-dynamic";

interface DupLead {
  id: string;
  name: string;
  mobile: string;
  mobile_digits: string;
  email: string;
  program: string;
  stage: string;
  owner_name: string;
  created_at: string;
}

/**
 * Lead Duplicate — DataBrandix returned 404 for this option. Duplicate
 * detection is logic on the existing `leads` table, not a new table:
 * leads sharing the same mobile digits, or the same email address, are
 * grouped here. Nothing is merged or deleted from this page — Keep /
 * Merge actions are recorded as notes only and a real merge needs a
 * Super Admin to confirm it on the lead records.
 * Working version of the /leads/duplicates stub — that stub is untouched.
 */
export default async function LeadDuplicatesPage() {
  await requireRole(["super_admin", "coordinator"]);
  const supabase = await createServerSupabase();

  const { data } = await supabase
    .from("leads")
    .select("id, name, mobile, mobile_digits, email, program, stage, owner_name, created_at")
    .order("created_at", { ascending: true })
    .limit(5000);
  const leads = (data ?? []) as DupLead[];

  const byMobile = new Map<string, DupLead[]>();
  const byEmail = new Map<string, DupLead[]>();
  for (const l of leads) {
    const digits = (l.mobile_digits ?? "").trim();
    if (digits) {
      const arr = byMobile.get(digits) ?? [];
      arr.push(l);
      byMobile.set(digits, arr);
    }
    const email = (l.email ?? "").trim().toLowerCase();
    if (email) {
      const arr = byEmail.get(email) ?? [];
      arr.push(l);
      byEmail.set(email, arr);
    }
  }

  const mobileGroups = [...byMobile.entries()].filter(([, v]) => v.length > 1);
  const emailGroups: [string, DupLead[]][] = [];
  for (const [email, group] of byEmail.entries()) {
    if (group.length < 2) continue;
    // Skip an email group whose leads are all already shown in a mobile group.
    if (group.every((l) => mobileGroups.some(([, g]) => g.some((m) => m.id === l.id)))) continue;
    emailGroups.push([email, group]);
  }

  const totalDupes =
    mobileGroups.reduce((n, [, g]) => n + g.length, 0) +
    emailGroups.reduce((n, [, g]) => n + g.length, 0);

  return (
    <div className="space-y-4">
      <PageHeader title="Lead Duplicates" breadcrumb="Lead Admin • Lead Duplicates" />

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Leads sharing the same mobile number or the same email address.
        Nothing is merged or deleted from this page — use Keep / Merge into to
        record a note, then a Super Admin confirms the merge on the lead
        records. Checked {leads.length} leads; {totalDupes} records sit in
        duplicate groups.
      </div>

      {mobileGroups.length === 0 && emailGroups.length === 0 ? (
        <Card>
          <EmptyState text="No duplicate leads found." />
          <p className="text-center text-xs text-slate-500 pb-4">
            No two leads share a mobile number or an email address.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {mobileGroups.map(([digits, group]) => (
            <DuplicateGroup
              key={`m-${digits}`}
              matchKey={group[0]?.mobile ?? digits}
              matchLabel="Same mobile"
              leads={group}
            />
          ))}
          {emailGroups.map(([email, group]) => (
            <DuplicateGroup
              key={`e-${email}`}
              matchKey={email}
              matchLabel="Same email"
              leads={group}
            />
          ))}
        </div>
      )}
    </div>
  );
}
