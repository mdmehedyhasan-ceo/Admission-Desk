"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** DataTables-style "Show N entries" selector (keeps all other filters, resets to page 1). */
export function PerPageSelect({ per }: { per: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  return (
    <label className="flex items-center gap-2 text-sm text-slate-600">
      Show
      <select
        value={String(per)}
        onChange={(e) => {
          const params = new URLSearchParams(searchParams.toString());
          params.set("per", e.target.value);
          params.delete("page");
          router.push(`${pathname}?${params.toString()}`);
        }}
        className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
      >
        {[10, 25, 50, 100].map((n) => (
          <option key={n} value={String(n)}>{n}</option>
        ))}
      </select>
      entries
    </label>
  );
}
