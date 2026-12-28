"use client";

import { useActionState, useRef, useState } from "react";
import { importLeads, type ImportResult } from "./actions";
import { PageTitle, Card, Badge, EmptyState } from "@/components/ui";
import { programShortCode } from "@/lib/programs";

interface PreviewRow {
  name: string;
  mobile: string;
  program: string;
  stage: string;
  source: string;
}

const STAGE_MAP: Record<string, string> = {
  "new lead": "new_lead",
  "new": "new_lead",
  "in contact": "in_contact",
  "hot call": "hot_call",
  "hot": "hot_call",
  "visit scheduled": "visit_scheduled",
  "visited": "visited",
  "admitted": "admitted",
  "rejected-lost": "rejected_lost",
  "rejected": "rejected_lost",
  "lost": "rejected_lost",
};

const SOURCE_MAP: Record<string, string> = {
  "web": "web",
  "facebook": "facebook",
  "fb": "facebook",
  "referral": "referral",
  "walk-in": "walk_in",
  "walk in": "walk_in",
  "phone": "phone",
};

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let cur: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") { cur.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      cur.push(field); field = "";
      if (cur.length > 1 || cur[0] !== "") rows.push(cur);
      cur = [];
    } else field += ch;
  }
  if (field !== "" || cur.length > 0) { cur.push(field); rows.push(cur); }
  return rows;
}

export default function ImportForm() {
  const [state, formAction, pending] = useActionState<ImportResult, FormData>(
    importLeads,
    { ok: false }
  );
  const [preview, setPreview] = useState<PreviewRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [parseError, setParseError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    const text = await file.text();
    const rows = parseCsv(text);
    if (rows.length < 2) {
      setParseError("The CSV has no data rows apart from the header.");
      setPreview([]);
      return;
    }
    const header = rows[0].map((h) => h.trim().toLowerCase());
    const idx = (names: string[]) => {
      for (const n of names) {
        const i = header.indexOf(n);
        if (i >= 0) return i;
      }
      return -1;
    };
    const iName = idx(["name", "lead name", "নাম"]);
    const iMobile = idx(["mobile", "phone", "মোবাইল"]);
    const iProgram = idx(["program", "প্রোগ্রাম"]);
    const iStage = idx(["stage", "স্টেজ"]);
    const iSource = idx(["source", "সোর্স"]);
    if (iName < 0 || iMobile < 0) {
      setParseError("The CSV must have Name and Mobile columns. (Header: Name, Mobile, Program, Stage, Source)");
      setPreview([]);
      return;
    }
    const parsed: PreviewRow[] = rows.slice(1).map((r) => ({
      name: (r[iName] ?? "").trim(),
      mobile: (r[iMobile] ?? "").trim(),
      program: iProgram >= 0 ? (r[iProgram] ?? "").trim() : "",
      stage: iStage >= 0 ? (STAGE_MAP[(r[iStage] ?? "").trim().toLowerCase()] ?? "new_lead") : "new_lead",
      source: iSource >= 0 ? (SOURCE_MAP[(r[iSource] ?? "").trim().toLowerCase()] ?? "web") : "web",
    })).filter((r) => r.name || r.mobile);
    setParseError("");
    setPreview(parsed);
  };

  return (
    <div className="space-y-4">
      <PageTitle
        title="CSV Lead Import"
        subtitle="Export a CSV from DataBrandix and upload it here — duplicates are removed by phone number"
      />

      <Card>
        <h2 className="font-bold mb-2">CSV format</h2>
        <p className="text-sm text-slate-600">
          Header: <code className="bg-slate-100 rounded px-1">Name, Mobile, Program, Stage, Source</code>
        </p>
        <p className="text-sm text-slate-600 mt-1">
          Stage values: New Lead / In Contact / Hot Call / Visit Scheduled / Visited / Admitted / Rejected-Lost.
          Source values: Web / Facebook / Referral / Walk-in / Phone.
        </p>
        <p className="text-sm text-slate-600 mt-1">
          If the same mobile number appears (matched on digits only), that row is skipped — no duplicates are created.
        </p>
        <div className="mt-3">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="bg-[#2563EB] text-white font-bold rounded-xl px-4 py-3"
          >
            📂 Choose CSV file
          </button>
          {fileName && <span className="ml-2 text-sm text-slate-600">{fileName}</span>}
        </div>
        {parseError && (
          <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-3 py-2.5 mt-3">
            {parseError}
          </p>
        )}
      </Card>

      {preview.length > 0 && (
        <Card>
          <h2 className="font-bold mb-2">Preview — first 20 rows (total {preview.length})</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b">
                  <th className="py-2 pr-2">Name</th>
                  <th className="py-2 pr-2">Mobile</th>
                  <th className="py-2 pr-2">Program</th>
                  <th className="py-2 pr-2">Stage</th>
                  <th className="py-2">Source</th>
                </tr>
              </thead>
              <tbody>
                {preview.slice(0, 20).map((r, i) => (
                  <tr key={i} className="border-b">
                    <td className="py-2 pr-2">{r.name}</td>
                    <td className="py-2 pr-2">{r.mobile}</td>
                    <td className="py-2 pr-2">{r.program ? programShortCode(r.program) : "—"}</td>
                    <td className="py-2 pr-2">{r.stage}</td>
                    <td className="py-2">{r.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form action={formAction} className="mt-4">
            <input type="hidden" name="rows" value={JSON.stringify(preview)} />
            <button
              type="submit"
              disabled={pending}
              className="w-full bg-[#2563EB] text-white font-bold rounded-xl py-3.5 disabled:opacity-60"
            >
              {pending ? "Importing…" : `Import ${preview.length} leads`}
            </button>
          </form>
        </Card>
      )}

      {preview.length === 0 && (
        <Card><EmptyState text="No file chosen yet." /></Card>
      )}

      {state.ok && (
        <Card>
          <p className="text-green-700 font-semibold">
            ✅ Import complete — {state.inserted} new leads added, {state.skipped} rows skipped (duplicate or invalid data).
          </p>
        </Card>
      )}
      {state.error && (
        <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-3 py-2.5">
          {state.error}
        </p>
      )}

      <Card>
        <h2 className="font-bold mb-2">Sample CSV</h2>
        <pre className="bg-slate-100 rounded-xl p-3 text-xs overflow-x-auto">
{`Name,Mobile,Program,Stage,Source
Demo Student,01000000099,BSc CSE,New Lead,Facebook
Demo Student 2,01000000098,BBA,In Contact,Web`}
        </pre>
        <p className="text-xs text-slate-500 mt-2">
          <Badge tone="slate">Sample</Badge> The sample above is only to show the format — it is not real data.
        </p>
      </Card>
    </div>
  );
}
