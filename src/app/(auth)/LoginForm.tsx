"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { login, type ActionResult } from "./actions";
import HumanChallenge from "@/components/HumanChallenge";

const REMEMBER_KEY = "admission_desk_remember_login";

export default function LoginForm({
  challengeId,
  question,
  urlError,
}: {
  challengeId: string;
  question: string;
  urlError?: string;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<ActionResult, FormData>(
    login,
    { ok: false }
  );
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");

  // Remember-password: prefill from this device.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(REMEMBER_KEY) ?? "null");
      if (saved?.identifier) {
        setIdentifier(saved.identifier);
        setPassword(saved.password ?? "");
        setRemember(true);
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (state.ok) {
      try {
        if (remember) {
          localStorage.setItem(
            REMEMBER_KEY,
            JSON.stringify({ identifier, password })
          );
        } else {
          localStorage.removeItem(REMEMBER_KEY);
        }
      } catch {
        /* ignore */
      }
      router.push("/home");
      router.refresh();
    }
  }, [state.ok, remember, identifier, password, router]);

  const error = state.error ?? urlError;

  return (
    <form action={formAction} className="space-y-4">
      <h2 className="text-xl font-bold text-center">লগইন করুন</h2>

      {error && (
        <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-3 py-2.5">
          {error}
        </p>
      )}

      <div>
        <label className="block text-sm font-semibold mb-1" htmlFor="identifier">
          ইমেইল বা মোবাইল নম্বর
        </label>
        <input
          id="identifier"
          name="identifier"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          placeholder="ইমেইল বা 01XXXXXXXXX"
          autoComplete="username"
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
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="পাসওয়ার্ড"
            autoComplete="current-password"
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

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
          className="mt-0.5 w-4 h-4"
        />
        <span>
          পাসওয়ার্ড মনে রাখুন (Remember password)
          <span className="block text-xs text-red-600">
            অন্যের ডিভাইসে এই টিক দেবেন না।
          </span>
        </span>
      </label>

      <HumanChallenge challengeId={challengeId} question={question} />

      <button
        type="submit"
        disabled={pending}
        className="w-full bg-su-purple text-white font-bold rounded-xl py-3.5 text-base disabled:opacity-60"
      >
        {pending ? "লগইন হচ্ছে…" : "লগইন করুন"}
      </button>

      <p className="text-center text-sm text-slate-600">
        অ্যাকাউন্ট নেই?{" "}
        <a href="/register" className="text-su-purple font-bold underline">
          রেজিস্টার করুন
        </a>
      </p>
    </form>
  );
}
