"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui";
import {
  updateCareerAnswers,
  type LeadDetailActionResult,
} from "@/app/(app)/leads/[id]/actions";

/* ------------------------------------------------------------------ */
/* Career & University card with a working Edit form.                  */
/*                                                                     */
/* The old CardHead Edit button was hardcoded `disabled` and the card  */
/* body was only "Not answered yet." — there is NO career model        */
/* anywhere: no columns on leads, no questionnaire table, and the     */
/* 20261226-lead-detail-parity.sql proposal explicitly leaves          */
/* "Career & University answers (a questionnaire, not a fixed field   */
/* set)" uncovered. No fixed DataBrandix questions were found in the  */
/* deep dive either ("Career & University" there is a Settings tab,   */
/* not a lead questionnaire), so no fixed fields are invented here.   */
/* Instead the card stores free-form question / answer pairs in the   */
/* proposal-only table public.lead_career_answers                     */
/* (supabase/migrations/20261227-lead-career-answers.sql, NOT run).   */
/* Until that migration is applied the save returns a clear error     */
/* naming the migration, and the card says so — the same               */
/* try-then-report pattern updateAdmissionJourney uses for the        */
/* prospect column.                                                    */
/* ------------------------------------------------------------------ */

const TOP_BORDER = "border-t-[3px] border-t-sky-500";
const inputCls =
  "w-full rounded-lg border border-slate-300 px-3 py-2 bg-white text-sm disabled:bg-slate-50 disabled:text-slate-500";
const labelCls = "block text-sm font-semibold mb-1";
const btnBlue =
  "inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg px-3.5 py-2 text-sm disabled:opacity-60";
const btnGhost =
  "inline-flex items-center gap-1.5 bg-white border border-slate-300 font-semibold rounded-lg px-3.5 py-2 text-sm";

export interface CareerAnswer {
  question: string;
  answer: string;
}

export function CareerUniversityCard({
  leadId,
  answers,
  tableMissing,
  writable,
}: {
  leadId: string;
  answers: CareerAnswer[];
  /** True when the lead_career_answers table does not exist yet. */
  tableMissing: boolean;
  writable: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [rows, setRows] = useState<CareerAnswer[]>(answers);
  const [state, formAction, pending] = useActionState(updateCareerAnswers, {
    ok: false,
  } as LeadDetailActionResult);

  // Leave edit mode + refresh once the save lands.
  useEffect(() => {
    if (state.ok) {
      setEditing(false);
      router.refresh();
    }
  }, [state, router]);

  function startEdit() {
    setRows(answers.length > 0 ? answers : [{ question: "", answer: "" }]);
    setEditing(true);
  }

  function setRow(i: number, patch: Partial<CareerAnswer>) {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  }

  return (
    <Card className={TOP_BORDER}>
      <div className="flex items-center gap-2 mb-2">
        <span className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            className="w-4 h-4"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M20.25 14.787a8.25 8.25 0 01-8.25 8.25 8.25 8.25 0 01-8.25-8.25V8.25m16.5 6.537L12 21.75 3.75 14.787V8.25a8.25 8.25 0 0116.5 0v6.537z"
            />
          </svg>
        </span>
        <h2 className="font-bold text-slate-900">Career &amp; University</h2>
        <button
          type="button"
          onClick={startEdit}
          disabled={!writable || editing}
          title={writable ? "Edit career and university answers" : "Viewers cannot edit this lead."}
          className="ml-auto inline-flex items-center gap-1 bg-white border border-slate-300 font-semibold rounded-lg px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-60"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            className="w-3.5 h-3.5"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10"
            />
          </svg>
          Edit
        </button>
      </div>

      {!editing ? (
        <>
          {answers.length === 0 ? (
            <p className="text-sm text-slate-500">Not answered yet.</p>
          ) : (
            <dl>
              {answers.map((a, i) => (
                <div
                  key={`${a.question}-${i}`}
                  className="flex gap-2 py-2.5 border-b border-slate-100 last:border-0 text-sm"
                >
                  <dt className="w-40 shrink-0 text-slate-500">{a.question}</dt>
                  <dd className="font-medium text-slate-900 break-words min-w-0">{a.answer}</dd>
                </div>
              ))}
            </dl>
          )}
          {tableMissing && (
            <p className="text-xs text-slate-500 mt-2">
              Career answers need the pending migration
              supabase/migrations/20261227-lead-career-answers.sql — the Edit form cannot
              save until it is applied.
            </p>
          )}
        </>
      ) : (
        <form action={formAction}>
          <input type="hidden" name="lead_id" value={leadId} />

          <div className="space-y-4 mt-1">
            {rows.map((row, i) => (
              <div key={i} className="rounded-xl border border-slate-200 p-3 space-y-2">
                <div>
                  <label className={labelCls} htmlFor={`career-q-${i}`}>
                    Question {i + 1}
                  </label>
                  <input
                    id={`career-q-${i}`}
                    name="question"
                    value={row.question}
                    onChange={(e) => setRow(i, { question: e.target.value })}
                    placeholder="e.g. Career goal"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor={`career-a-${i}`}>
                    Answer
                  </label>
                  <input
                    id={`career-a-${i}`}
                    name="answer"
                    value={row.answer}
                    onChange={(e) => setRow(i, { answer: e.target.value })}
                    placeholder="e.g. Software Engineer"
                    className={inputCls}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setRows((prev) => prev.filter((_, idx) => idx !== i))}
                  className="text-xs font-semibold text-red-600 hover:text-red-700"
                >
                  Remove this question
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setRows((prev) => [...prev, { question: "", answer: "" }])}
            className="mt-3 inline-flex items-center gap-1 bg-white border border-slate-300 font-semibold rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            + Add question
          </button>

          {tableMissing && (
            <p className="text-xs text-amber-700 mt-3">
              The lead_career_answers table does not exist yet — saving will fail until the
              pending migration supabase/migrations/20261227-lead-career-answers.sql is
              applied.
            </p>
          )}

          {state.error && <p className="mt-3 text-sm font-semibold text-red-700">{state.error}</p>}

          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(false)} className={btnGhost}>
              Cancel
            </button>
            <button type="submit" disabled={pending} className={btnBlue}>
              {pending ? "Saving..." : "Save"}
            </button>
          </div>
        </form>
      )}
    </Card>
  );
}
