"use client";

import { useState } from "react";
import Link from "next/link";
import { programShortCode } from "@/lib/programs";

interface DupLead {
  id: string;
  name: string;
  mobile: string;
  email: string;
  program: string;
  stage: string;
  owner_name: string;
  created_at: string;
}

/**
 * Per-group actions are notes only. Nothing is merged or deleted here:
 * a merge changes lead records, so it needs a confirmed decision first.
 * The choice is recorded as an on-screen note so the reviewer can pass it
 * to a Super Admin.
 */
export default function DuplicateGroup({
  matchKey,
  matchLabel,
  leads,
}: {
  matchKey: string;
  matchLabel: string;
  leads: DupLead[];
}) {
  const [note, setNote] = useState<string | null>(null);

  return (
    <div className="border border-slate-200 rounded-xl overflow-hidden">
      <div className="bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900">
          {matchLabel}: <span className="font-normal text-slate-600">{matchKey}</span>
          <span className="ml-2 inline-block rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-xs font-semibold">
            {leads.length} records
          </span>
        </p>
        {note && (
          <p className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-2 py-1">
            Note recorded: {note} — no leads were changed.
          </p>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-[13px]">
          <thead>
            <tr className="bg-white text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-2 font-semibold">Lead</th>
              <th className="px-3 py-2 font-semibold">Mobile</th>
              <th className="px-3 py-2 font-semibold">Email</th>
              <th className="px-3 py-2 font-semibold">Program</th>
              <th className="px-3 py-2 font-semibold">Stage</th>
              <th className="px-3 py-2 font-semibold">Owner</th>
              <th className="px-3 py-2 font-semibold">Created</th>
              <th className="px-3 py-2 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {leads.map((l) => (
              <tr key={l.id} className="border-t border-slate-100 hover:bg-slate-50">
                <td className="px-3 py-2.5 font-semibold text-slate-900">
                  <Link href={`/leads/${l.id}`} className="text-blue-600">{l.name}</Link>
                </td>
                <td className="px-3 py-2.5">{l.mobile}</td>
                <td className="px-3 py-2.5 text-slate-500">{l.email || "—"}</td>
                <td className="px-3 py-2.5">{l.program ? programShortCode(l.program) : "—"}</td>
                <td className="px-3 py-2.5">{l.stage}</td>
                <td className="px-3 py-2.5">{l.owner_name || "Unassigned"}</td>
                <td className="px-3 py-2.5 text-slate-500">
                  {new Date(l.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                </td>
                <td className="px-3 py-2.5">
                  <span className="flex gap-3 text-sm font-semibold">
                    <button type="button" className="text-emerald-700" onClick={() => setNote(`Keep “${l.name}” as the main record`)}>
                      Keep
                    </button>
                    <button type="button" className="text-blue-600" onClick={() => setNote(`Merge the other records into “${l.name}” (needs Super Admin confirmation)`)}>
                      Merge into
                    </button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
