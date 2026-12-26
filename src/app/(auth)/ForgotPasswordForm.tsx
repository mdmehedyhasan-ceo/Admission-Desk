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
      <h2 className="text-xl font-bold text-center">Forgot password?</h2>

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
            Enter your account email — a password reset link will be sent.
          </p>
          <div>
            <label className="block text-sm font-semibold mb-1" htmlFor="email">
              Email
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
            className="w-full bg-[#2563EB] text-white font-bold rounded-xl py-3.5 text-base disabled:opacity-60"
          >
            {pending ? "Sending…" : "Send reset link"}
          </button>
        </>
      )}

      <p className="text-center text-sm text-slate-600">
        Remembered it?{" "}
        <a href="/login" className="text-[#2563EB] font-bold underline">
          Log In
        </a>
      </p>
    </form>
  );
}
