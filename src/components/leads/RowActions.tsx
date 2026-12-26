"use client";

import Link from "next/link";
import { useState } from "react";

/** Per-row "..." menu. Log Contact opens the lead detail, which hosts the modal. */
export function RowActions({ leadId }: { leadId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Lead actions"
        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm font-bold text-slate-600 hover:bg-slate-100"
      >
        …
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
            className="absolute right-0 z-20 mt-1 w-40 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
          >
            <Link
              href={`/leads/${leadId}`}
              role="menuitem"
              className="block px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-100"
              onClick={() => setOpen(false)}
            >
              View
            </Link>
            <Link
              href={`/leads/${leadId}`}
              role="menuitem"
              className="block px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-100"
              onClick={() => setOpen(false)}
            >
              Log Contact
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
