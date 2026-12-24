"use client";

import { useActionState } from "react";
import { requestPasswordReset, type ActionResult } from "./actions";

export default function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState<ActionResult, FormData>(
    requestPasswordReset,
    { ok: false }
  );

  return (
    <form action={formAction} className="space-y-4">
      <h2 className="text-xl font-bold text-center">পাসওয়ার্ড ভুলে গেছেন?</h2>

      {state.error && (
        <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-3 py-2.5">
          {state.error}
        </p>
      )}

      {state.ok && state.message && (
        <div className="bg-green-50 border border-green-200 text-green-800 text-sm rounded-xl px-3 py-2.5">
          {state.message}
        </div>
      )}

      {!state.ok && (
        <>
          <p className="text-sm text-slate-600 text-center">
            আপনার অ্যাকাউন্টের ইমেইল দিন — পাসওয়ার্ড রিসেটের লিংক পাঠানো হবে।
          </p>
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

          <button
            type="submit"
            disabled={pending}
            className="w-full bg-su-purple text-white font-bold rounded-xl py-3.5 text-base disabled:opacity-60"
          >
            {pending ? "পাঠানো হচ্ছে…" : "রিসেট লিংক পাঠান"}
          </button>
        </>
      )}

      <p className="text-center text-sm text-slate-600">
        মনে পড়েছে?{" "}
        <a href="/login" className="text-su-purple font-bold underline">
          লগইন করুন
        </a>
      </p>
    </form>
  );
}
