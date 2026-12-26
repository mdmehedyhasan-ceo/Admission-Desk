import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTime, formatDate } from "@/lib/format";
import { ROLE_LABELS } from "@/lib/constants";
import { updateProfile, markNotificationRead } from "./actions";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const session = await requireUser();
  const supabase = await createServerSupabase();
  const p = session.profile!;

  const { data: notifications } = await supabase
    .from("notifications")
    .select("*")
    .eq("user_id", session.authId)
    .order("created_at", { ascending: false })
    .limit(20);

  return (
    <div className="space-y-4">
      <PageTitle title="My Profile" subtitle={p.email} />

      <Card>
        <div className="flex items-center gap-3">
          <span className="w-14 h-14 rounded-full bg-su-purple text-white font-bold flex items-center justify-center text-xl">
            {p.full_name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
          </span>
          <div>
            <p className="font-bold text-lg">{p.full_name}</p>
            <p className="text-sm text-slate-600">
              {p.designation} • {p.department}
            </p>
            <Badge tone={p.role === "super_admin" ? "purple" : "blue"}>
              {ROLE_LABELS[p.role] ?? p.role}
            </Badge>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 mt-4 text-sm">
          <div><dt className="text-slate-500">Mobile</dt><dd className="font-semibold">{p.mobile}</dd></div>
          <div><dt className="text-slate-500">Birthday</dt><dd className="font-semibold">{p.dob ? formatDate(p.dob) : "—"}</dd></div>
          <div><dt className="text-slate-500">Two-factor (2FA)</dt><dd className="font-semibold">{p.two_factor_enabled ? "On" : "Off"}</dd></div>
          <div><dt className="text-slate-500">Joined</dt><dd className="font-semibold">{formatDate(p.created_at.slice(0, 10))}</dd></div>
        </dl>
      </Card>

      <Card>
        <h2 className="font-bold mb-3">Edit profile</h2>
        <form action={updateProfile} className="space-y-3">
          <div>
            <label className={labelCls} htmlFor="full_name">Full name</label>
            <input id="full_name" name="full_name" defaultValue={p.full_name} required className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="designation">Designation</label>
              <input id="designation" name="designation" defaultValue={p.designation} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="department">Department</label>
              <input id="department" name="department" defaultValue={p.department} className={inputCls} />
            </div>
          </div>
          <div>
            <label className={labelCls} htmlFor="dob">Date of birth</label>
            <input id="dob" name="dob" type="date" defaultValue={p.dob ?? ""} className={inputCls} />
            <p className="text-xs text-slate-500 mt-1">If you add your date of birth, your birthday will show on the dashboard.</p>
          </div>
          <button type="submit" className={btnPrimary}>Save</button>
        </form>
      </Card>

      <Card>
        <h2 className="font-bold mb-2">🔔 Notifications ({notifications?.length ?? 0})</h2>
        {(notifications ?? []).length === 0 ? (
          <EmptyState text="No notifications." />
        ) : (
          <ul className="divide-y">
            {(notifications ?? []).map((n) => (
              <li key={n.id} className="py-2.5 text-sm flex items-start justify-between gap-2">
                <div className={n.is_read ? "opacity-60" : ""}>
                  <p className="font-semibold">{n.title}</p>
                  <p className="text-slate-600">{n.body}</p>
                  <p className="text-xs text-slate-500">{formatDateTime(n.created_at)}</p>
                </div>
                {!n.is_read && (
                  <form action={markNotificationRead}>
                    <input type="hidden" name="id" value={n.id} />
                    <button type="submit" className="text-xs text-su-purple font-bold shrink-0">Mark as read</button>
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
