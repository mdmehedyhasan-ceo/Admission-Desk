import Link from "next/link";
import type { LeadStage } from "@/lib/types";
import { STAGE_LABELS, STAGE_TONES, type PillTone } from "@/lib/constants";

export function PageTitle({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 mb-4">
      <div>
        <h1 className="text-xl font-bold leading-tight text-slate-900">{title}</h1>
        {subtitle && <p className="text-sm text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/** Page header with DataBrandix-style breadcrumb: "Home • <Page>". */
export function PageHeader({
  title,
  breadcrumb,
  actions,
}: {
  title: string;
  breadcrumb?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 mb-4">
      <div>
        <h1 className="text-xl font-bold leading-tight text-slate-900">{title}</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Home <span className="mx-1 text-slate-300">•</span> {breadcrumb ?? title}
        </p>
      </div>
      {actions}
    </div>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-white rounded-xl border border-slate-200 shadow-sm p-4 ${className}`}
    >
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  tone = "purple",
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "purple" | "green" | "red" | "amber" | "slate" | "blue";
}) {
  const tones: Record<string, string> = {
    purple: "border-l-violet-500",
    green: "border-l-green-500",
    red: "border-l-red-500",
    amber: "border-l-amber-500",
    slate: "border-l-slate-400",
    blue: "border-l-blue-600",
  };
  return (
    <div
      className={`rounded-xl border border-slate-200 border-l-4 ${tones[tone]} bg-white shadow-sm p-4`}
    >
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </p>
      <p className="text-2xl font-bold leading-tight mt-1 text-slate-900">{value}</p>
      {sub && <p className="text-xs text-slate-500 mt-0.5">{sub}</p>}
    </div>
  );
}

/** KPI card with a coloured left edge and uppercase letter-spaced label. */
export function KpiCard({
  label,
  value,
  sub,
  accent = "blue",
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: "amber" | "green" | "blue" | "red";
}) {
  const edges: Record<string, string> = {
    amber: "border-l-amber-500",
    green: "border-l-green-500",
    blue: "border-l-blue-600",
    red: "border-l-red-500",
  };
  return (
    <div
      className={`bg-white rounded-xl border border-slate-200 border-l-4 ${edges[accent]} shadow-sm p-4`}
    >
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </p>
      <p className="text-2xl font-bold leading-tight mt-1 text-slate-900">{value}</p>
      {sub && <p className="text-xs text-slate-500 mt-0.5">{sub}</p>}
    </div>
  );
}

const PILL_TONES: Record<PillTone, string> = {
  blue: "bg-blue-100 text-blue-800",
  green: "bg-green-100 text-green-800",
  amber: "bg-amber-100 text-amber-800",
  red: "bg-red-100 text-red-800",
  slate: "bg-slate-100 text-slate-700",
  teal: "bg-teal-100 text-teal-800",
  purple: "bg-violet-100 text-violet-800",
};

/** Soft-tinted status pill. */
export function Pill({
  children,
  tone = "slate",
}: {
  children: React.ReactNode;
  tone?: PillTone;
}) {
  return (
    <span
      className={`inline-block text-xs font-semibold rounded-full px-2.5 py-0.5 whitespace-nowrap ${PILL_TONES[tone]}`}
    >
      {children}
    </span>
  );
}

/** Stage pill using the stage -> tone map in constants. */
export function StagePill({ stage }: { stage: LeadStage }) {
  return <Pill tone={STAGE_TONES[stage] ?? "slate"}>{STAGE_LABELS[stage] ?? stage}</Pill>;
}

export function Badge({
  children,
  tone = "slate",
}: {
  children: React.ReactNode;
  tone?: "purple" | "green" | "red" | "amber" | "slate" | "blue";
}) {
  const tones: Record<string, string> = {
    purple: "bg-violet-100 text-violet-800",
    green: "bg-green-100 text-green-800",
    red: "bg-red-100 text-red-800",
    amber: "bg-amber-100 text-amber-800",
    slate: "bg-slate-100 text-slate-700",
    blue: "bg-blue-100 text-blue-800",
  };
  return (
    <span
      className={`inline-block text-xs font-semibold rounded-full px-2 py-0.5 ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function EmptyState({ text }: { text: string }) {
  return (
    <p className="text-center text-slate-500 text-sm py-8">{text}</p>
  );
}

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="text-sm text-blue-600 font-semibold">
      ← {label}
    </Link>
  );
}

/** Light wrapper for DataTables-style list pages: white card, 13px table text. */
export function DataTableShell({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto text-[13px] ${className}`}
    >
      {children}
    </div>
  );
}

export const inputCls =
  "w-full rounded-lg border border-slate-300 px-3 py-2.5 bg-white text-[13px] focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600";
export const labelCls = "block text-sm font-semibold mb-1 text-slate-700";
export const btnPrimary =
  "inline-block bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold rounded-lg px-4 py-2.5 text-center disabled:opacity-60";
export const btnGhost =
  "inline-block bg-white border border-slate-300 text-slate-700 font-semibold rounded-lg px-4 py-2.5 text-center hover:bg-slate-50";
