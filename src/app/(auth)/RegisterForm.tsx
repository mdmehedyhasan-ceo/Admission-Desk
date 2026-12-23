"use client";

import { useActionState, useState } from "react";
import { register, type ActionResult } from "./actions";
import HumanChallenge from "@/components/HumanChallenge";

export default function RegisterForm({
  challengeId,
  question,
}: {
  challengeId: string;
  question: string;
}) {
  const [state, formAction, pending] = useActionState<ActionResult, FormData>(
    register,
    { ok: false }
  );
  const [showPw, setShowPw] = useState(false);

  return (
    <form action={formAction} className="space-y-4">
      <h2 className="text-xl font-bold text-center">রেজিস্টার করুন</h2>

      {state.error && (
        <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-3 py-2.5">
          {state.error}
        </p>
      )}

      {state.ok && state.message && (
        <div className="bg-green-50 border border-green-200 text-green-800 text-sm rounded-xl px-3 py-2.5">
          {state.message}
          {state.recoveryCode && (
            <p className="font-bold text-base mt-2 tracking-widest text-center">
              {state.recoveryCode}
            </p>
          )}
        </div>
      )}

      {!state.ok && (
        <>
          <div>
            <label className="block text-sm font-semibold mb-1" htmlFor="full_name">
              পুরো নাম
            </label>
            <input
              id="full_name"
              name="full_name"
              placeholder="যেমন: মোঃ রহিম উদ্দিন"
              autoComplete="name"
              required
              className="w-full rounded-xl border border-slate-300 px-3 py-3"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1" htmlFor="mobile">
              মোবাইল নম্বর
            </label>
            <input
              id="mobile"
              name="mobile"
              placeholder="01XXXXXXXXX"
              inputMode="tel"
              autoComplete="tel"
              required
              className="w-full rounded-xl border border-slate-300 px-3 py-3"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1" htmlFor="email">
              ইমেইল
            </label>
            <input
              id="email"
              name="email"
              type="email"
              placeholder="you@example.com"
              autoComplete="email"
              required
              className="w-full rounded-xl border border-slate-300 px-3 py-3"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1" htmlFor="password">
              পাসওয়ার্ড
            </label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={showPw ? "text" : "password"}
                placeholder="কমপক্ষে ৮ অক্ষর (অক্ষর + সংখ্যা)"
                autoComplete="new-password"
                required
                className="w-full rounded-xl border border-slate-300 px-3 py-3 pr-12"
              />
              <button
                type="button"
                onClick={() => setShowPw(!showPw)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm"
              >
                {showPw ? "লুকান" : "দেখুন"}
              </button>
            </div>
          </div>

          {/* Honeypot — humans never see/fill this. */}
          <input
            type="text"
            name="website"
            autoComplete="off"
            tabIndex={-1}
            aria-hidden="true"
            className="hidden"
          />

          <HumanChallenge challengeId={challengeId} question={question} />

          <button
            type="submit"
            disabled={pending}
            className="w-full bg-su-purple text-white font-bold rounded-xl py-3.5 text-base disabled:opacity-60"
          >
            {pending ? "রেজিস্টার হচ্ছে…" : "রেজিস্টার করুন"}
          </button>
        </>
      )}

      <p className="text-center text-sm text-slate-600">
        অ্যাকাউন্ট আছে?{" "}
        <a href="/login" className="text-su-purple font-bold underline">
          লগইন করুন
        </a>
      </p>
    </form>
  );
}
