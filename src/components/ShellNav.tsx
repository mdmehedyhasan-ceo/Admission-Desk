"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LOGO_DATA_URI } from "@/lib/brand";
import type { Role } from "@/lib/types";

export interface NavItem {
  href: string;
  label: string;
  icon: string;
}

/** App shell: sidebar on desktop, app bar + bottom tab bar on phones. */
export default function ShellNav({
  children,
  name,
  initials,
  roleLabel,
  role,
  unread,
}: {
  children: React.ReactNode;
  name: string;
  initials: string;
  roleLabel: string;
  role: Role;
  unread: number;
}) {
  const pathname = usePathname();
  const active = pathname;

  // Panel + CSV import are for Super Admin / Coordinator only; viewers are read-only.
  const canManage = role === "super_admin" || role === "coordinator";
  const writable = role !== "viewer";

  const NAV: NavItem[] = [
    { href: "/home", label: "হোম", icon: "🏠" },
    { href: "/desk", label: "আমার ডেস্ক", icon: "📞" },
    { href: "/leads", label: "লিড", icon: "👥" },
    { href: "/visits", label: "ভিজিট", icon: "📍" },
    { href: "/more", label: "আরও", icon: "☰" },
  ];

  const MORE_GROUPS: { heading: string; items: NavItem[] }[] = [
    {
      heading: "ভর্তি",
      items: [
        { href: "/seats", label: "সিট বুকিং", icon: "💺" },
        { href: "/admissions", label: "ভর্তি হওয়া শিক্ষার্থী", icon: "🎓" },
        { href: "/handovers", label: "হ্যান্ডওভার", icon: "🔄" },
        { href: "/lost", label: "হারানো লিড", icon: "📉" },
        { href: "/referrers", label: "রেফারার", icon: "🤝" },
        { href: "/performance", label: "পারফরম্যান্স", icon: "📊" },
        { href: "/import", label: "CSV ইমপোর্ট", icon: "📥" },
      ],
    },
    {
      heading: "HR",
      items: [
        { href: "/hr/leaves", label: "ছুটি", icon: "🏖️" },
        { href: "/hr/shifts", label: "শিফট রোস্টার", icon: "🗓️" },
        { href: "/hr/attendance", label: "উপস্থিতি", icon: "✅" },
        { href: "/hr/holidays", label: "ছুটির দিন", icon: "🎉" },
        { href: "/hr/appreciations", label: "অভিনন্দন", icon: "🏆" },
        { href: "/hr/applications", label: "HR আবেদন", icon: "📝" },
      ],
    },
    {
      heading: "কাজ",
      items: [
        { href: "/work/projects", label: "প্রজেক্ট", icon: "📁" },
        { href: "/work/tasks", label: "টাস্ক", icon: "✔️" },
        { href: "/work/timesheet", label: "টাইমশিট", icon: "⏱️" },
        { href: "/work/tickets", label: "টিকিট", icon: "🎫" },
        { href: "/work/events", label: "ইভেন্ট", icon: "📅" },
        { href: "/work/notices", label: "নোটিশ বোর্ড", icon: "📌" },
        { href: "/work/knowledge", label: "নলেজ বেস", icon: "📚" },
      ],
    },
    {
      heading: "অন্যান্য",
      items: [
        { href: "/assets", label: "অ্যাসেট", icon: "💼" },
        { href: "/messages", label: "মেসেজ", icon: "💬" },
        { href: "/policies", label: "পলিসি সেন্টার", icon: "📜" },
        { href: "/recruit/jobs", label: "রিক্রুট — চাকরি", icon: "🧑‍💼" },
        { href: "/recruit/meetings", label: "রিক্রুট — Zoom মিটিং", icon: "🎥" },
        { href: "/reports", label: "রিপোর্ট", icon: "📈" },
        { href: "/settings", label: "সেটিংস", icon: "⚙️" },
      ],
    },
  ];
  const MORE_LINKS: NavItem[] = MORE_GROUPS.flatMap((g) => g.items);

  // Officers and viewers never see the CSV import link.
  const visibleGroups: { heading: string; items: NavItem[] }[] = MORE_GROUPS.map(
    (g) => ({
      heading: g.heading,
      items: g.items.filter((item) => item.href !== "/import" || canManage),
    })
  );

  const isActive = (href: string) =>
    active === href || (href !== "/home" && active.startsWith(href + "/"));

  return (
    <div className="min-h-screen lg:flex">
      {/* ---------- Left sidebar (large screens) ---------- */}
      <aside className="hidden lg:flex w-60 shrink-0 flex-col bg-su-purple text-white sticky top-0 h-screen">
        <Link href="/home" className="flex items-center gap-3 px-5 py-5">
          <span className="w-11 h-11 shrink-0 rounded-full bg-white p-0.5">
            <img
              src={LOGO_DATA_URI}
              alt="Admission Desk logo"
              width={44}
              height={44}
              className="rounded-full"
            />
          </span>
          <span className="leading-tight">
            <span className="block font-bold text-[15px]">Admission Desk</span>
            <span className="block text-xs opacity-80">Sonargaon University</span>
          </span>
        </Link>
        <nav className="flex flex-col gap-1 px-3 overflow-y-auto pb-4">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 rounded-xl px-4 py-3 text-[15px] ${
                isActive(item.href) ? "bg-white/20 font-bold" : "hover:bg-white/10"
              }`}
            >
              <span>{item.icon}</span> {item.label}
            </Link>
          ))}
          {visibleGroups.map((group) => (
            <div key={group.heading} className="mt-3">
              <p className="px-4 pb-1 text-[11px] font-bold uppercase tracking-wider opacity-60">
                {group.heading}
              </p>
              {group.items.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 rounded-xl px-4 py-2.5 text-[15px] ${
                    isActive(item.href) ? "bg-white/20 font-bold" : "hover:bg-white/10"
                  }`}
                >
                  <span>{item.icon}</span> {item.label}
                </Link>
              ))}
            </div>
          ))}
          {canManage && (
            <Link
              href="/panel"
              className={`flex items-center gap-3 rounded-xl px-4 py-3 text-[15px] ${
                isActive("/panel") ? "bg-white/20 font-bold" : "hover:bg-white/10"
              }`}
            >
              <span>🛡️</span> মাস্টার প্যানেল
            </Link>
          )}
        </nav>
        <div className="mt-auto px-5 py-4 text-xs opacity-75">
          {name}
          <br />
          {roleLabel}
        </div>
      </aside>

      {/* ---------- Main column ---------- */}
      <div className="flex-1 min-w-0">
        {/* Sticky app bar (phones) */}
        <header className="sticky top-0 z-40 flex items-center gap-3 bg-su-purple text-white px-4 py-3 shadow lg:hidden">
          <span className="w-9 h-9 shrink-0 rounded-full bg-white p-0.5">
            <img
              src={LOGO_DATA_URI}
              alt="Admission Desk logo"
              width={36}
              height={36}
              className="rounded-full"
            />
          </span>
          <div className="leading-tight flex-1 min-w-0">
            <p className="font-bold text-[15px] truncate">
              আসসালামু আলাইকুম, {name.split(" ")[0]}
            </p>
            <p className="text-xs opacity-80">Admission Desk — Sonargaon University</p>
          </div>
          <Link
            href="/more"
            className="relative rounded-full bg-white/15 w-10 h-10 flex items-center justify-center text-lg"
            aria-label="নোটিফিকেশন"
          >
            🔔
            {unread > 0 && (
              <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] font-bold rounded-full min-w-5 h-5 px-1 flex items-center justify-center">
                {unread}
              </span>
            )}
          </Link>
          <Link
            href="/profile"
            className="w-10 h-10 rounded-full bg-white text-su-purple font-bold flex items-center justify-center"
            aria-label="প্রোফাইল"
          >
            {initials}
          </Link>
        </header>

        <main className="max-w-3xl mx-auto px-4 py-4 pb-28 lg:max-w-5xl lg:px-8 lg:py-6 lg:pb-10">
          {children}
        </main>

        {/* Floating New Lead button (hidden for read-only viewers) */}
        {writable && (
          <Link
            href="/leads/new"
            className="fixed bottom-20 lg:bottom-6 right-4 z-40 bg-su-purple text-white shadow-lg rounded-full px-5 py-3.5 font-bold flex items-center gap-2 text-[15px]"
          >
            ➕ নতুন লিড
          </Link>
        )}

        {/* Bottom tab bar (phones) */}
        <nav className="fixed bottom-0 inset-x-0 z-40 bg-white border-t shadow-[0_-2px_10px_rgba(0,0,0,0.08)] lg:hidden">
          <div className="grid grid-cols-5">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center py-2 text-[11px] ${
                  isActive(item.href) ? "text-su-purple font-bold" : "text-slate-500"
                }`}
              >
                <span className="text-xl leading-none">{item.icon}</span>
                {item.label}
              </Link>
            ))}
          </div>
        </nav>
      </div>
    </div>
  );
}

export type { Role };
