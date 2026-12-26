import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageHeader, Card, DataTableShell, EmptyState, Pill, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import { addDocument, deleteDocument } from "./actions";
import { DOCUMENT_TYPES } from "./document-types";
import { getEmployeeOptions, fmtDateTime } from "../../biometric/employee-options";

export const dynamic = "force-dynamic";

/**
 * Employee Documents — real page over the employee_documents table
 * (migration 20261226-fullaccess-hr-biometric.sql, proposal-only).
 * File metadata only: no file-storage bucket is connected, so the file
 * itself is not uploaded here — only its name / path is recorded.
 */
export default async function EmployeeDocumentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser();
  const isSuperAdmin = session.profile?.role === "super_admin";
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const type = params.type ?? "all";
  const supabase = await createServerSupabase();
  const { options: employees, directoryReady } = await getEmployeeOptions(supabase);

  let query = supabase
    .from("employee_documents")
    .select("id, employee_name, employee_code, document_type, file_name, file_path, notes, uploaded_by, uploaded_at")
    .order("uploaded_at", { ascending: false })
    .limit(200);
  if (q) {
    query = query.or(`employee_name.ilike.%${q}%,file_name.ilike.%${q}%`);
  }
  if (type !== "all") query = query.eq("document_type", type);
  const { data: docs, error } = await query;
  const tableMissing = Boolean(error);

  return (
    <div className="space-y-4">
      <PageHeader title="Employee Documents" breadcrumb="HR • Employee Documents" />

      <Card>
        <p className="text-sm text-slate-600">
          File metadata only — no file-storage bucket is connected, so documents are not uploaded here.
          Record the file name and where the file is kept (path or link) and the record appears below.
          Only the Super Admin can add or delete documents.
        </p>
        {!directoryReady && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            The employee directory table does not exist yet (migration not run), so employee names are
            picked from registered profiles for now.
          </p>
        )}
        {tableMissing && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3">
            The employee_documents table does not exist yet — run migration
            20261226-fullaccess-hr-biometric.sql to enable this page.
          </p>
        )}
      </Card>

      {isSuperAdmin && !tableMissing && (
        <Card>
          <h2 className="font-bold text-slate-900 mb-3">Add document record</h2>
          <form action={addDocument} className="flex flex-wrap gap-3 items-end">
            <div className="min-w-[220px] flex-1">
              <label className={labelCls} htmlFor="employee_name">Employee *</label>
              <input
                id="employee_name"
                name="employee_name"
                list="doc-employees"
                required
                placeholder="Employee name"
                className={inputCls}
              />
              <datalist id="doc-employees">
                {employees.map((e) => (
                  <option key={`${e.name}-${e.code}`} value={e.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className={labelCls} htmlFor="employee_code">Employee code</label>
              <input id="employee_code" name="employee_code" placeholder="e.g. 00001" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="document_type">Document type *</label>
              <select id="document_type" name="document_type" className={inputCls}>
                {DOCUMENT_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div className="min-w-[220px] flex-1">
              <label className={labelCls} htmlFor="file_name">File name *</label>
              <input id="file_name" name="file_name" required placeholder="e.g. NID-Mehedy-Hasan.pdf" className={inputCls} />
            </div>
            <div className="min-w-[220px] flex-1">
              <label className={labelCls} htmlFor="file_path">File path / link</label>
              <input id="file_path" name="file_path" placeholder="Where the file is kept" className={inputCls} />
            </div>
            <div className="min-w-[220px] flex-1">
              <label className={labelCls} htmlFor="notes">Notes</label>
              <input id="notes" name="notes" placeholder="Optional note" className={inputCls} />
            </div>
            <button type="submit" className={btnPrimary}>Add Document</button>
          </form>
        </Card>
      )}

      <Card>
        <form method="get" className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-[200px]">
            <label className={labelCls} htmlFor="q">Search</label>
            <input id="q" name="q" defaultValue={q} placeholder="Search by employee or file name" className={inputCls} />
          </div>
          <div>
            <label className={labelCls} htmlFor="type">Document type</label>
            <select id="type" name="type" defaultValue={type} className={inputCls}>
              <option value="all">All Types</option>
              {DOCUMENT_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <button type="submit" className={btnPrimary}>Filter</button>
          <a href="/hr/documents" className={btnGhost}>Reset</a>
        </form>
      </Card>

      <DataTableShell>
        <table className="w-full min-w-[900px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Employee</th>
              <th className="px-3 py-3 font-semibold">Document Type</th>
              <th className="px-3 py-3 font-semibold">File Name</th>
              <th className="px-3 py-3 font-semibold">File Path / Link</th>
              <th className="px-3 py-3 font-semibold">Uploaded By</th>
              <th className="px-3 py-3 font-semibold">Uploaded At</th>
              {isSuperAdmin && <th className="px-3 py-3 font-semibold">Action</th>}
            </tr>
          </thead>
          <tbody>
            {(docs ?? []).length === 0 ? (
              <tr>
                <td colSpan={isSuperAdmin ? 7 : 6} className="px-3 py-3">
                  <EmptyState text="No documents found." />
                </td>
              </tr>
            ) : (
              (docs ?? []).map((d) => (
                <tr key={d.id} className="border-t border-slate-100">
                  <td className="px-3 py-3">
                    <span className="font-semibold text-slate-900">{d.employee_name}</span>
                    {d.employee_code && <span className="block text-xs text-slate-500">{d.employee_code}</span>}
                  </td>
                  <td className="px-3 py-3"><Pill tone="blue">{d.document_type}</Pill></td>
                  <td className="px-3 py-3">{d.file_name}</td>
                  <td className="px-3 py-3 text-slate-600">{d.file_path || "—"}</td>
                  <td className="px-3 py-3">{d.uploaded_by || "—"}</td>
                  <td className="px-3 py-3 whitespace-nowrap">{fmtDateTime(d.uploaded_at)}</td>
                  {isSuperAdmin && (
                    <td className="px-3 py-3">
                      <form action={deleteDocument}>
                        <input type="hidden" name="id" value={d.id} />
                        <button type="submit" className="text-sm font-semibold text-red-600 hover:text-red-800">Delete</button>
                      </form>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </DataTableShell>

      <p className="text-xs text-slate-500">
        Showing {(docs ?? []).length} document(s). Document types in DataBrandix were not observable for this role (404).
      </p>
    </div>
  );
}
