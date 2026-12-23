"use client";

import { useState } from "react";

/** Maths human-verification (same pattern as the IDS app — no OTP). */
export default function HumanChallenge({
  challengeId,
  question,
}: {
  challengeId: string;
  question: string;
}) {
  const [answer, setAnswer] = useState("");

  return (
    <div className="bg-su-light rounded-xl px-3 py-3">
      <input type="hidden" name="challenge_id" value={challengeId} />
      <label className="block text-sm font-semibold mb-1" htmlFor="challenge_answer">
        মানুষ যাচাই: {question}
      </label>
      <input
        id="challenge_answer"
        name="challenge_answer"
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
        placeholder="উত্তর লিখুন"
        inputMode="numeric"
        required
        className="w-full rounded-xl border border-slate-300 px-3 py-2.5 bg-white"
      />
    </div>
  );
}
