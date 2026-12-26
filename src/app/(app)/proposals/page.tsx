import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { formatMoney, formatDate } from "@/lib/format";
import {
  PageHeader,
  Card,
  DataTableShell,
  EmptyState,
  Pill,
  inputCls,
  labelCls,
  btnPrimary,
  btnGhost,
} from "@/components/ui";
import {
  loadFinanceTable,
  isFinanceAdmin,
  statusTone,
  statusLabel,
  type ProposalRow,
} from "../finance/shared";
import { createProposal, updateProposal, setProposalStatus, deleteProposal } from "./actions";

export const dynamic = "force-dynamic";

/**
 * Proposals (DataBrandix /account/proposals).
 * Columns: Proposal, Deals, Contact Name, Total, Date, Valid Till, Status,
 * Action; filters Duration / Lead / Status (Accepted / Waiting / Declined).
 * Reads/writes the `proposals` table (P1 migration, proposal-only).
 */
export default async function ProposalsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const params = await searchParams;
  const from = params.from ?? "";
  const to = params.to ?? "";
  const lead = (params.lead ?? "").trim().toLowerCase();
  const status = params.status ?? "";
  const editId = params.edit ?? "";
  const admin = isFinanceAdmin(session);

  const supabase = await createServerSupabase();
  const { rows: all, missing } = await loadFinanceTable<ProposalRow>(supabase, "proposals");
  const filtered = all.filter((r) => {
    if (from && r.proposal_date && r.proposal_date < from) return false;
    if (to && r.proposal_date && r.proposal_date > to) return false;
    if (lead && !`${r.lead_name} ${r.contact_name}`.toLowerCase().includes(lead)) return false;
    if (status && r.status !== status) return false;
    return true;
  });
  const editRow = editId ? all.find((r) => r.id === editId) : undefined;
  const total = filtered.reduce((s, r) => s + Number(r.total || 0), 0);
  const accepted = filtered.filter((r) => r.status === "accepted").length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Proposals"
        breadcrumb="Leads • Proposals"
        actions={
          admin && !missing ? (
            <a href="/proposals?new=1" className={btnPrimary}>
              Add Proposal
            </a>
          ) : undefined
        }
      />

      <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
        Proposals are for Leads. A proposal is created from a lead and tracked
        here until it is accepted, waiting or declined.
      </div>

      {missing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          No proposal records yet. The finance tables are not set up in the
          database — the proposal migration
          (20261226-fullaccess-finance.sql) has not been run — so proposals
          cannot be added or listed from this page yet.
        </div>
      )}
      {!admin && !missing && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          You can view proposals. Only the Super Admin can add, edit or delete
          them.
        </div>
      )}

      <Card>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Duration — From
            <input type="date" name="from" defaultValue={from} className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            To
            <input type="date" name="to" defaultValue={to} className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Lead
            <input type="text" name="lead" defaultValue={params.lead ?? ""} placeholder="Search lead" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-500">
            Status
            <select name="status" className={inputCls} defaultValue={status}>
              <option value="">All Status</option>
              <option value="accepted">Accepted</option>
              <option value="waiting">Waiting</option>
              <option value="declined">Declined</option>
            </select>
          </label>
          <button type="submit" className={btnPrimary}>
            Filter
          </button>
        </form>
        <p className="mt-3 text-sm text-slate-600">
          Total (filtered): <strong className="text-slate-900">{formatMoney(total)}</strong>
          {" • "}Accepted: <strong className="text-slate-900">{accepted}</strong>
        </p>
      </Card>

      {admin && !missing && (params.new === "1" || editRow) && (
        <Card>
          <h2 className="text-sm font-bold text-slate-900 mb-3">
            {editRow ? "Edit Proposal" : "Add Proposal"}
          </h2>
          <form action={editRow ? updateProposal : createProposal} className="grid gap-3 sm:grid-cols-3">
            {editRow && <input type="hidden" name="id" value={editRow.id} />}
            <label className={labelCls}>
              Lead *
              <input name="lead_name" required defaultValue={editRow?.lead_name ?? ""} placeholder="Lead / student name" className={inputCls} />
            </label>
            <label className={labelCls}>
              Contact Name
              <input name="contact_name" defaultValue={editRow?.contact_name ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Deals
              <input name="deals" defaultValue={editRow?.deals ?? ""} placeholder="e.g. BSc in CSE — Spring 2027" className={inputCls} />
            </label>
            <label className={labelCls}>
              Total (৳) *
              <input name="total" type="number" min="0" step="0.01" required defaultValue={editRow?.total ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Date
              <input name="proposal_date" type="date" defaultValue={editRow?.proposal_date ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Valid Till
              <input name="valid_till" type="date" defaultValue={editRow?.valid_till ?? ""} className={inputCls} />
            </label>
            <label className={labelCls}>
              Status
              <select name="status" defaultValue={editRow?.status ?? "waiting"} className={inputCls}>
                <option value="waiting">Waiting</option>
                <option value="accepted">Accepted</option>
                <option value="declined">Declined</option>
              </select>
            </label>
            <label className={`${labelCls} sm:col-span-2`}>
              Notes
              <input name="notes" defaultValue={editRow?.notes ?? ""} className={inputCls} />
            </label>
            <div className="sm:col-span-3 flex gap-2">
              <button type="submit" className={btnPrimary}>
                {editRow ? "Save Changes" : "Add Proposal"}
              </button>
              <a href="/proposals" className={btnGhost}>
                Cancel
              </a>
            </div>
          </form>
        </Card>
      )}

      <DataTableShell>
        <table className="w-full min-w-[900px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Proposal</th>
              <th className="px-3 py-3 font-semibold">Deals</th>
              <th className="px-3 py-3 font-semibold">Contact Name</th>
              <th className="px-3 py-3 font-semibold">Total</th>
              <th className="px-3 py-3 font-semibold">Date</th>
              <th className="px-3 py-3 font-semibold">Valid Till</th>
              <th className="px-3 py-3 font-semibold">Status</th>
              <th className="px-3 py-3 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-3">
                  <EmptyState text="No data available in table" />
                </td>
              </tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-3 py-2.5 font-semibold">{r.lead_name}</td>
                  <td className="px-3 py-2.5">{r.deals || "—"}</td>
                  <td className="px-3 py-2.5">{r.contact_name || "—"}</td>
                  <td className="px-3 py-2.5 font-semibold">{formatMoney(Number(r.total || 0))}</td>
                  <td className="px-3 py-2.5">{r.proposal_date ? formatDate(r.proposal_date) : "—"}</td>
                  <td className="px-3 py-2.5">{r.valid_till ? formatDate(r.valid_till) : "—"}</td>
                  <td className="px-3 py-2.5">
                    <Pill tone={statusTone(r.status)}>{statusLabel(r.status)}</Pill>
                  </td>
                  <td className="px-3 py-2.5">
                    {admin && (
                      <span className="flex flex-wrap items-center gap-2">
                        <a href={`/proposals?edit=${r.id}`} className="text-blue-600 font-semibold">
                          Edit
                        </a>
                        {r.status === "waiting" && (
                          <>
                            <form action={setProposalStatus} className="inline">
                              <input type="hidden" name="id" value={r.id} />
                              <input type="hidden" name="status" value="accepted" />
                              <button type="submit" className="text-green-700 font-semibold">
                                Accept
                              </button>
                            </form>
                            <form action={setProposalStatus} className="inline">
                              <input type="hidden" name="id" value={r.id} />
                              <input type="hidden" name="status" value="declined" />
                              <button type="submit" className="text-red-600 font-semibold">
                                Decline
                              </button>
                            </form>
                          </>
                        )}
                        <form action={deleteProposal} className="inline">
                          <input type="hidden" name="id" value={r.id} />
                          <button type="submit" className="text-red-600 font-semibold">
                            Delete
                          </button>
                        </form>
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </DataTableShell>

      <p className="text-sm text-slate-500">
        Showing {filtered.length} of {all.length} entries
      </p>
    </div>
  );
}
