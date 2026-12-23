"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createLead, type LeadActionResult } from "../actions";
import { STAGES, SOURCES, CAMPUSES, PROGRAMS } from "@/lib/constants";
import { inputCls, labelCls, btnPrimary } from "@/components/ui";
import { PageTitle, Card } from "@/components/ui";

export default function NewLeadPage() {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<LeadActionResult, FormData>(
    createLead,
    { ok: false }
  );

  useEffect(() => {
    if (state.ok && state.leadId) router.push(`/leads/${state.leadId}`);
  }, [state.ok, state.leadId, router]);

  return (
    <div className="space-y-4">
      <PageTitle title="নতুন লিড" subtitle="লিডের তথ্য দিন — একই মোবাইল নম্বরে দ্বিতীয় লিড তৈরি হবে না" />
      <Card>
        <form action={formAction} className="space-y-4">
          {state.error && (
            <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-3 py-2.5">
              {state.error}
            </p>
          )}

          <div>
            <label className={labelCls} htmlFor="name">নাম *</label>
            <input id="name" name="name" required placeholder="শিক্ষার্থীর নাম" className={inputCls} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="mobile">মোবাইল *</label>
              <input id="mobile" name="mobile" required inputMode="tel" placeholder="01XXXXXXXXX" className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="email">ইমেইল</label>
              <input id="email" name="email" type="email" placeholder="ঐচ্ছিক" className={inputCls} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="program">প্রোগ্রাম</label>
              <select id="program" name="program" className={inputCls} defaultValue="BSc CSE">
                {PROGRAMS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="program_level">লেভেল</label>
              <select id="program_level" name="program_level" className={inputCls}>
                <option value="Undergrad">Undergrad</option>
                <option value="Postgrad">Postgrad</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="stage">স্টেজ</label>
              <select id="stage" name="stage" className={inputCls}>
                {STAGES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="source">সোর্স</label>
              <select id="source" name="source" className={inputCls}>
                {SOURCES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="campus">ক্যাম্পাস</label>
              <select id="campus" name="campus" className={inputCls} defaultValue="">
                <option value="">—</option>
                {CAMPUSES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="temperature">তাপমাত্রা</label>
              <select id="temperature" name="temperature" className={inputCls}>
                <option value="warm">Warm</option>
                <option value="hot">হট</option>
                <option value="cold">Cold</option>
              </select>
            </div>
          </div>

          <div>
            <label className={labelCls} htmlFor="next_followup_at">পরবর্তী ফলো-আপ (তারিখ ও সময়)</label>
            <input id="next_followup_at" name="next_followup_at" type="datetime-local" className={inputCls} />
          </div>

          <button type="submit" disabled={pending} className={`${btnPrimary} w-full`}>
            {pending ? "তৈরি হচ্ছে…" : "লিড তৈরি করুন"}
          </button>
        </form>
      </Card>
    </div>
  );
}
