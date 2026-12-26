"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { resetPassword, type ActionResult } from "./actions";

/**
 * New password after a recovery link.
 *
 * Two Supabase link styles are supported:
 * - PKCE (?code=): /auth/callback exchanges the code for a session first.
 * - Token hash (#access_token=...): the browser client detects the session
 *   from the URL hash itself. If the server action cannot see the session,
 *   the update is retried directly with the browser client.
 */
export default function ResetPasswordForm() {
  const [state, formAction, pending] = useActionState<ActionResult, FormData>(
    resetPassword,
    { ok: false }
  );
  const [showPw, setShowPw] = useState(false);
  const [hasSession, setHasSession] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [clientDone, setClientDone] = useState(false);
  const [clientError, setClientError] = useState("");
  const fallbackTried = useRef(false);

  useEffect(() => {
    const supabase = createBrowserSupabase();
    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (!cancelled) setHasSession(!!data.session);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!cancelled && session) setHasSession(true);
    });
    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, []);

  // Server action could not see the recovery session (hash-style link):
  // retry the update with the browser client, which holds the session.
  useEffect(() => {
    if (state.code !== "no-session" || fallbackTried.current) return;
    fallbackTried.current = true;
    const supabase = createBrowserSupabase();
    supabase.auth
      .updateUser({ password })
      .then(async ({ error }) => {
        if (error) {
          setClientError("Password was not changed: " + error.message);
          return;
        }
        await supabase.auth.signOut();
        setClientDone(true);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.code]);

  const done = state.ok || clientDone;
  const error = clientError || state.error;

  if (hasSession === false) {
    return (
      <div className="space-y-4">
        <h2 className="text-xl font-bold text-center">New password</h2>
        <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-3 py-2.5">
          The reset link has expired or is invalid — please request a new link.
        </p>
        <p className="text-center text-sm">
          <a href="/forgot-password" className="text-[#2563EB] font-bold underline">
            Send a new reset link
          </a>
        </p>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <h2 className="text-xl font-bold text-center">New password</h2>

      {error && (
        <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-3 py-2.5">
          {error}
        </p>
      )}

      {done && (
        <div className="bg-green-50 border border-green-200 text-green-800 text-sm rounded-xl px-3 py-2.5">
          Password changed — please log in with your new password.
          <p className="text-center mt-2">
            <a href="/login" className="text-[#2563EB] font-bold underline">
              Log In
            </a>
          </p>
        </div>
      )}

      {!done && (
        <>
          <div>
            <label className="block text-sm font-semibold mb-1" htmlFor="password">
              New password
            </label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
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

          <div>
            <label className="block text-sm font-semibold mb-1" htmlFor="confirm_password">
              Confirm password
            </label>
            <input
              id="confirm_password"
              name="confirm_password"
              type={showPw ? "text" : "password"}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Re-enter your new password"
              autoComplete="new-password"
              required
              className="w-full rounded-xl border border-slate-300 px-3 py-3"
            />
          </div>

          <button
            type="submit"
            disabled={pending || hasSession === null}
            className="w-full bg-[#2563EB] text-white font-bold rounded-xl py-3.5 text-base disabled:opacity-60"
          >
            {pending ? "Changing…" : "Change password"}
          </button>
        </>
      )}
    </form>
  );
}
