"use client";

import { useEffect, useState } from "react";
import { formatDateTime, secondsSince } from "./format";

/**
 * Live "Last Updated At" clock. Shows the time the list data was fetched
 * (DD-MM-YYYY hh:mm AM) and re-renders every 30 seconds so the
 * "updated Xs ago" label stays live.
 */
export function LastUpdatedClock({ fetchedAt }: { fetchedAt: string }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  const secs = secondsSince(fetchedAt, now);
  const ago =
    secs < 60
      ? `${secs}s ago`
      : secs < 3600
        ? `${Math.floor(secs / 60)}m ago`
        : `${Math.floor(secs / 3600)}h ago`;

  return (
    <span className="text-sm text-slate-600">
      Last Updated At:{" "}
      <span className="font-semibold text-slate-800">{formatDateTime(fetchedAt)}</span>{" "}
      <span className="text-slate-400">({ago})</span>
    </span>
  );
}
