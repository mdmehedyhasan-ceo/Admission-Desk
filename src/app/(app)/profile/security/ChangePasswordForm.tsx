"use client";

import { useActionState } from "react";
import Link from "next/link";
import { inputCls, labelCls, btnPrimary } from "@/components/ui";
import { changePassword, type SecurityActionResult } from "./actions";

export default function ChangePasswordForm() {
  const [state, formAction, pending] = useActionState<SecurityActionResult, FormData>(
    changePassword,
    { ok: false }
  );

  if (state.ok) {
    return (
      <div className="space-y-3">
        <p className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
          {state.message}
        </p>
        <Link href="/login" className={btnPrimary}>
          Log in again
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-3">
      {state.error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      <div>
        <label className={labelCls} htmlFor="current-password">Current password</label>
        <input id="current-password" name="current_password" type="password" required autoComplete="current-password" className={inputCls} />
      </div>
      <div>
        <label className={labelCls} htmlFor="new-password">New password</label>
        <input id="new-password" name="password" type="password" required autoComplete="new-password" className={inputCls} />
        <p className="mt-1 text-xs text-slate-500">At least 8 characters, with both letters and numbers.</p>
      </div>
      <div>
        <label className={labelCls} htmlFor="confirm-password">Confirm new password</label>
        <input id="confirm-password" name="confirm_password" type="password" required autoComplete="new-password" className={inputCls} />
      </div>
      <button type="submit" className={btnPrimary} disabled={pending}>
        {pending ? "Changing…" : "Change password"}
      </button>
      <p className="text-xs text-slate-500">
        You will be signed out and need to log in again with the new password.
        Forgot your current password? Use the forgot-password link on the login page instead.
      </p>
    </form>
  );
}
