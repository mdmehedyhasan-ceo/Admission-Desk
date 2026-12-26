"use client";

import { useActionState, useState } from "react";
import { register, type ActionResult } from "./actions";

export default function RegisterForm() {
  const [state, formAction, pending] = useActionState<ActionResult, FormData>(
    register,
    { ok: false }
  );
  const [showPw, setShowPw] = useState(false);

  return (
    <form action={formAction} className="space-y-4">
      <h2 className="text-xl font-bold text-center">Register</h2>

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
              Full name
            </label>
            <input
              id="full_name"
              name="full_name"
              placeholder="e.g. Md. Rahim Uddin"
              autoComplete="name"
              required
              className="w-full rounded-xl border border-slate-300 px-3 py-3"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1" htmlFor="mobile">
              Mobile number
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

          <div>
            <label className="block text-sm font-semibold mb-1" htmlFor="password">
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={showPw ? "text" : "password"}
                placeholder="At least 8 characters (letters + numbers)"
                autoComplete="new-password"
                required
                className="w-full rounded-xl border border-slate-300 px-3 py-3 pr-12"
              />
              <button
                type="button"
                onClick={() => setShowPw(!showPw)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm"
              >
                {showPw ? "Hide" : "Show"}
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

          <button
            type="submit"
            disabled={pending}
            className="w-full bg-[#2563EB] text-white font-bold rounded-xl py-3.5 text-base disabled:opacity-60"
          >
            {pending ? "Registering…" : "Register"}
          </button>
        </>
      )}

      <p className="text-center text-sm text-slate-600">
        Already have an account?{" "}
        <a href="/login" className="text-[#2563EB] font-bold underline">
          Log In
        </a>
      </p>
    </form>
  );
}
