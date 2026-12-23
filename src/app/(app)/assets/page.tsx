import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, Badge, EmptyState, inputCls, labelCls, btnPrimary } from "@/components/ui";
import { formatDateTimeBn } from "@/lib/format";
import { ASSET_TYPES } from "@/lib/constants";
import { createAsset, updateAssetStatus } from "./actions";

export const dynamic = "force-dynamic";

export default async function AssetsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const status = params.status ?? "";
  const supabase = await createServerSupabase();

  let query = supabase
    .from("assets")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  if (status) query = query.eq("status", status);
  const { data: assets } = await query;

  const isCoordinator =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";

  return (
    <div className="space-y-4">
      <PageTitle title="অ্যাসেট" subtitle={`${assets?.length ?? 0}টি অ্যাসেট`} />

      <Card>
        <div className="flex flex-wrap gap-2">
          <a href="/assets" className={`text-sm font-semibold rounded-full px-3 py-1.5 ${!status ? "bg-su-purple text-white" : "bg-slate-100"}`}>সব</a>
          {["lent", "returned", "available"].map((s) => (
            <a
              key={s}
              href={`/assets?status=${s}`}
              className={`text-sm font-semibold rounded-full px-3 py-1.5 ${status === s ? "bg-su-purple text-white" : "bg-slate-100"}`}
            >
              {s === "lent" ? "দেওয়া হয়েছে" : s === "returned" ? "ফেরত এসেছে" : "উপলভ্য"}
            </a>
          ))}
        </div>
      </Card>

      {isCoordinator && (
        <Card>
          <h2 className="font-bold mb-3">নতুন অ্যাসেট</h2>
          <form action={createAsset} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-40">
              <label className={labelCls} htmlFor="name">নাম *</label>
              <input id="name" name="name" required placeholder="যেমন: Company Sim" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="asset_type">ধরন</label>
              <select id="asset_type" name="asset_type" className={inputCls}>
                {ASSET_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="serial">সিরিয়াল / নম্বর</label>
              <input id="serial" name="serial" placeholder="IMEI / সিম নম্বর" className={inputCls} />
            </div>
            <div className="flex-1 min-w-32">
              <label className={labelCls} htmlFor="given_to">কাকে দেওয়া হয়েছে</label>
              <input id="given_to" name="given_to" placeholder="নাম (খালি রাখলে উপলভ্য)" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>যোগ করুন</button>
          </form>
        </Card>
      )}

      {(assets ?? []).length === 0 ? (
        <Card><EmptyState text="কোনো অ্যাসেট নেই।" /></Card>
      ) : (
        <div className="space-y-2">
          {(assets ?? []).map((a) => (
            <Card key={a.id}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold">{a.name}</p>
                  <p className="text-sm text-slate-600">
                    {a.asset_type} {a.serial ? `• ${a.serial}` : ""}
                  </p>
                  <p className="text-xs text-slate-500">
                    {a.given_to ? `দেওয়া হয়েছে: ${a.given_to} • ${a.given_at ? formatDateTimeBn(a.given_at) : ""}` : "কাউকে দেওয়া হয়নি"}
                    {a.return_date ? ` • ফেরত: ${formatDateTimeBn(a.return_date)}` : ""}
                  </p>
                </div>
                <Badge tone={a.status === "lent" ? "amber" : a.status === "returned" ? "green" : "slate"}>
                  {a.status === "lent" ? "দেওয়া হয়েছে" : a.status === "returned" ? "ফেরত এসেছে" : "উপলভ্য"}
                </Badge>
              </div>
              {isCoordinator && a.status === "lent" && (
                <form action={updateAssetStatus} className="mt-3">
                  <input type="hidden" name="id" value={a.id} />
                  <button type="submit" name="status" value="returned" className="bg-green-600 text-white text-sm font-bold rounded-xl px-3 py-2">ফেরত পেয়েছি</button>
                </form>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
