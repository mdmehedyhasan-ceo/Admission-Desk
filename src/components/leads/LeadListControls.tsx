"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Blue Refresh button — re-fetches the server-rendered list. */
export function RefreshButton() {
  const router = useRouter();
  const [spinning, setSpinning] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        setSpinning(true);
        router.refresh();
        setTimeout(() => setSpinning(false), 1200);
      }}
      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"
      disabled={spinning}
    >
      {spinning ? "Refreshing…" : "Refresh"}
    </button>
  );
}

/**
 * Dark navy "More Options" dropdown.
 * Export CSV links to /import (the CSV import/export page).
 * "Bulk stage" has no bulk-update flow yet, so it links back to /leads as a stub.
 */
export function MoreOptionsMenu() {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-4 py-2 text-sm font-bold text-white hover:bg-slate-900"
      >
        More Options
        <span aria-hidden="true" className="text-xs">▾</span>
      </button>
      {open && (
        <>
          <button
            type="button"
            aria-label="Close menu"
            className="fixed inset-0 z-10 cursor-default"
            onClick={() => setOpen(false)}
          />
          <div
            role="menu"
            className="absolute right-0 z-20 mt-2 w-48 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
          >
            <a
              href="/import"
              role="menuitem"
              className="block px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-100"
              onClick={() => setOpen(false)}
            >
              Export CSV
            </a>
            <a
              href="/leads"
              role="menuitem"
              className="block px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-100"
              onClick={() => setOpen(false)}
            >
              Bulk stage
            </a>
          </div>
        </>
      )}
    </div>
  );
}
