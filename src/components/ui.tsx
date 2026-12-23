import Link from "next/link";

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
        <h1 className="text-xl font-bold leading-tight">{title}</h1>
        {subtitle && <p className="text-sm text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {action}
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
    <div className={`bg-white rounded-2xl shadow-card p-4 ${className}`}>{children}</div>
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
  tone?: "purple" | "green" | "red" | "amber" | "slate";
}) {
  const tones: Record<string, string> = {
    purple: "bg-su-light text-su-purple",
    green: "bg-green-50 text-green-700",
    red: "bg-red-50 text-red-700",
    amber: "bg-amber-50 text-amber-700",
    slate: "bg-slate-100 text-slate-700",
  };
  return (
    <div className={`rounded-2xl p-4 shadow-card ${tones[tone]}`}>
      <p className="text-xs font-semibold opacity-80">{label}</p>
      <p className="text-2xl font-bold leading-tight mt-1">{value}</p>
      {sub && <p className="text-xs opacity-75 mt-0.5">{sub}</p>}
    </div>
  );
}

export function Badge({
  children,
  tone = "slate",
}: {
  children: React.ReactNode;
  tone?: "purple" | "green" | "red" | "amber" | "slate" | "blue";
}) {
  const tones: Record<string, string> = {
    purple: "bg-su-light text-su-purple",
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
    <Link href={href} className="text-sm text-su-purple font-semibold">
      ← {label}
    </Link>
  );
}

export const inputCls =
  "w-full rounded-xl border border-slate-300 px-3 py-3 bg-white";
export const labelCls = "block text-sm font-semibold mb-1";
export const btnPrimary =
  "inline-block bg-su-purple text-white font-bold rounded-xl px-4 py-3 text-center disabled:opacity-60";
export const btnGhost =
  "inline-block bg-white border border-slate-300 font-semibold rounded-xl px-4 py-2.5 text-center";
