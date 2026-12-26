import { createServerSupabase } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, btnPrimary } from "@/components/ui";
import { ROLE_LABELS } from "@/lib/constants";
import { approveUser, changeUserRole } from "./actions";

export const dynamic = "force-dynamic";

export default async function PanelPage() {
  const session = await requireRole(["super_admin", "coordinator"]);
  const supabase = await createServerSupabase();

  const { data: users } = await supabase
    .from("profiles")
    .select("id, full_name, mobile, email, role, approved, designation, created_at")
    .order("created_at");

  const pending = (users ?? []).filter((u) => !u.approved);
  const isSuperAdmin = session.profile?.role === "super_admin";

  return (
    <div className="space-y-4">
      <PageTitle title="Master Panel" subtitle="User approval & role management" />

      <Card>
        <h2 className="font-bold mb-2">⏳ Awaiting approval ({pending.length})</h2>
        {pending.length === 0 ? (
          <EmptyState text="Nobody is awaiting approval." />
        ) : (
          <ul className="divide-y">
            {pending.map((u) => (
              <li key={u.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold">{u.full_name}</p>
                  <p className="text-xs text-slate-500">{u.email} • {u.mobile}</p>
                </div>
                <form action={approveUser}>
                  <input type="hidden" name="id" value={u.id} />
                  <button type="submit" className={btnPrimary}>Approve</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="font-bold mb-2">All users ({users?.length ?? 0})</h2>
        {(users ?? []).length === 0 ? (
          <EmptyState text="No users." />
        ) : (
          <ul className="divide-y">
            {(users ?? []).map((u) => (
              <li key={u.id} className="py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {u.full_name}
                      {!u.approved && <Badge tone="amber">Approval pending</Badge>}
                    </p>
                    <p className="text-xs text-slate-500">
                      {u.email} • {u.mobile} • {u.designation}
                    </p>
                  </div>
                  <Badge tone={u.role === "super_admin" ? "purple" : u.role === "coordinator" ? "blue" : "slate"}>
                    {ROLE_LABELS[u.role] ?? u.role}
                  </Badge>
                </div>
                {isSuperAdmin && u.role !== "super_admin" && (
                  <form action={changeUserRole} className="flex gap-2 mt-2 items-center">
                    <input type="hidden" name="id" value={u.id} />
                    <select name="role" defaultValue={u.role} className="rounded-xl border border-slate-300 px-2 py-2 bg-white text-sm">
                      <option value="coordinator">Coordinator</option>
                      <option value="officer">Admission Officer</option>
                      <option value="counselor">Education Counselor (Telecommunication Officer)</option>
                      <option value="viewer">Viewer</option>
                    </select>
                    <button type="submit" className="bg-white border border-slate-300 font-semibold rounded-xl px-3 py-2 text-sm">
                      Change role
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
