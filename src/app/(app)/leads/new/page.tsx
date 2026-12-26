"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createLeadEnglish, type AddLeadResult } from "./actions";
import { PROGRAMS } from "@/lib/constants";
import { inputCls, labelCls, btnPrimary, PageTitle, Card, BackLink } from "@/components/ui";
import { STAGE_EN } from "@/components/leads/StagePill";
import type { LeadStage } from "@/lib/types";

const STAGE_OPTIONS: LeadStage[] = [
  "new_lead",
  "hot_call",
  "in_contact",
  "visit_scheduled",
  "visited",
  "admitted",
  "rejected_lost",
];

export default function NewLeadPage() {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<AddLeadResult, FormData>(
    createLeadEnglish,
    { ok: false }
  );

  useEffect(() => {
    if (state.ok && state.leadId) router.push(`/leads/${state.leadId}`);
  }, [state.ok, state.leadId, router]);

  return (
    <div className="space-y-4">
      <BackLink href="/leads" label="Lead Contacts" />
      <PageTitle
        title="Add Lead"
        subtitle="Enter the lead's details — a lead with the same mobile number cannot be added twice"
      />
      <Card>
        <form action={formAction} className="space-y-4">
          {state.error && (
            <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-3 py-2.5">
              {state.error}
            </p>
          )}

          <div>
            <label className={labelCls} htmlFor="name">Name *</label>
            <input id="name" name="name" required placeholder="Student's name" className={inputCls} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="mobile">Mobile *</label>
              <input id="mobile" name="mobile" required inputMode="tel" placeholder="01XXXXXXXXX" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="email">Email</label>
              <input id="email" name="email" type="email" placeholder="Optional" className={inputCls} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="program">Program</label>
              <select id="program" name="program" className={inputCls} defaultValue="">
                <option value="">Select program</option>
                {PROGRAMS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="program_level">Program Level</label>
              <select id="program_level" name="program_level" className={inputCls} defaultValue="Undergrad">
                <option value="Undergrad">Undergraduate</option>
                <option value="Postgrad">Postgraduate</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="campus">Campus</label>
              <select id="campus" name="campus" className={inputCls} defaultValue="">
                <option value="">Select campus</option>
                <option value="mohakhali">Mohakhali</option>
                <option value="panthapath">Panthapath</option>
                <option value="uttara">Uttara</option>
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="source">Source</label>
              <select id="source" name="source" className={inputCls} defaultValue="web">
                <option value="web">Website</option>
                <option value="facebook">Facebook</option>
                <option value="referral">Referral</option>
                <option value="walk_in">Walk-in</option>
                <option value="phone">Phone Call</option>
              </select>
            </div>
          </div>

          <div>
            <label className={labelCls} htmlFor="stage">Stage</label>
            <select id="stage" name="stage" className={inputCls} defaultValue="new_lead">
              {STAGE_OPTIONS.map((s) => (
                <option key={s} value={s}>{STAGE_EN[s]}</option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls} htmlFor="notes">Notes</label>
            <textarea
              id="notes"
              name="notes"
              rows={3}
              placeholder="Optional — anything worth remembering about this lead"
              className={inputCls}
            />
          </div>

          <button type="submit" disabled={pending} className={`${btnPrimary} w-full`}>
            {pending ? "Creating…" : "Create Lead"}
          </button>
        </form>
      </Card>
    </div>
  );
}
