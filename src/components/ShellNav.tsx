"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { LOGO_DATA_URI } from "@/lib/brand";
import { logout } from "@/app/(auth)/actions";
import type { Role } from "@/lib/types";

export interface NavItem {
  href: string;
  label: string;
  icon?: string;
  /** Shown only to Super Admins (e.g. /admin/* pages the middleware
      already gates to Super Admin only). */
  superAdminOnly?: boolean;
}

/** Admission Lead group items, in DataBrandix order. */
const ADMISSION_LEAD_ITEMS: NavItem[] = [
  { href: "/tl-desk", label: "TL Admission Desk" },
  { href: "/home", label: "My Dashboard" },
  { href: "/leads", label: "Lead Contacts" },
  { href: "/my-calls", label: "My Calls Today" },
  { href: "/bad-contacts", label: "Bad Contacts" },
  { href: "/support-desk", label: "Lead Support Desk" },
  { href: "/duty", label: "Officer Duty" },
  { href: "/performance", label: "My Performance" },
  { href: "/handovers", label: "Handovers" },
  { href: "/visits", label: "Visit Management" },
  { href: "/seats", label: "Seat Bookings" },
  { href: "/walk-in", label: "Walk-in Visit" },
  { href: "/walk-in-worklist", label: "My Walk-in Worklist" },
  { href: "/walk-in-admin", label: "Walk-in Admin" },
  { href: "/referrers", label: "Referrers" },
  { href: "/reports", label: "Reports" },
  { href: "/officer-performance", label: "Officer Performance" },
  { href: "/ad-attribution", label: "Ad Attribution" },
  { href: "/kpi-ratings", label: "KPI Ratings" },
  { href: "/kpi-incidents", label: "KPI Incidents" },
  { href: "/distribution", label: "Lead Distribution" },
  { href: "/admissions", label: "Admitted Students" },
  { href: "/lost", label: "All Lost" },
  { href: "/re-inquiry", label: "Re-inquiry Report" },
  { href: "/settings", label: "Settings" },
  { href: "/sms", label: "SMS Dashboard" },
  { href: "/sms-campaigns", label: "SMS Campaigns" },
  { href: "/email-campaigns", label: "Email Campaigns" },
  { href: "/fee-settings", label: "Fee Settings" },
  { href: "/leads/course-fee", label: "Course Fee Generator" },
];

/** Top-level sidebar links, in DataBrandix order. */
const TOP_LINKS: NavItem[] = [
  { href: "/home", label: "Dashboard" },
  { href: "/calendar", label: "My Calendar" },
  { href: "/hr/applications", label: "Applications" },
  { href: "/work/tickets", label: "Tickets" },
  { href: "/work/events", label: "Events" },
  { href: "/work/notices", label: "Notice Board" },
  { href: "/work/knowledge", label: "Knowledge Base" },
  { href: "/links", label: "External Links" },
  { href: "/links/mine", label: "Manage My Links" },
  { href: "/messages", label: "Messages" },
  { href: "/qr", label: "QR Code Generator" },
  { href: "/zoom", label: "Zoom Meeting" },
  { href: "/policy-center", label: "Policy Center" },
];

/** Collapsible sidebar groups, in DataBrandix order. */
const SIDEBAR_GROUPS: { id: string; label: string; items: NavItem[] }[] = [
  {
    id: "leads",
    label: "Leads",
    items: [
      { href: "/deals", label: "Deals" },
      { href: "/deals/kanban", label: "Deals Kanban" },
      { href: "/lead-admin/sources", label: "Lead Source" },
      { href: "/lead-admin/custom-fields", label: "Manage Custom Fields" },
      { href: "/lead-admin/labels", label: "Lead Label" },
      { href: "/lead-admin/programs", label: "Programs" },
      { href: "/lead-admin/import", label: "Lead Import" },
      { href: "/lead-admin/duplicates", label: "Lead Duplicate" },
    ],
  },
  {
    id: "hr",
    label: "HR",
    items: [
      { href: "/hr/employees", label: "Employees" },
      { href: "/hr/documents", label: "Employee Documents" },
      { href: "/hr/attendance", label: "Attendance" },
      { href: "/hr/leaves", label: "Leave" },
      { href: "/work/events", label: "Events" },
      { href: "/work/timesheet", label: "Timesheet" },
      { href: "/hr/shifts", label: "Shifts" },
      { href: "/hr/holidays", label: "Holidays" },
      { href: "/hr/departments", label: "Departments" },
      { href: "/hr/appreciations", label: "Appreciations" },
    ],
  },
  {
    id: "work",
    label: "Work",
    items: [
      { href: "/work/projects", label: "Projects" },
      { href: "/work/tasks", label: "Tasks" },
      { href: "/work/logs", label: "Work Logs" },
      { href: "/work/report", label: "Work Report" },
      { href: "/work/comments", label: "Task Comments" },
      { href: "/work/roadmap", label: "Project Roadmap" },
    ],
  },
  {
    id: "finance",
    label: "Finance",
    items: [
      { href: "/finance/dashboard", label: "Finance Dashboard" },
      { href: "/finance/report", label: "Finance Report" },
      { href: "/finance/payments", label: "Payments" },
      { href: "/finance/invoices", label: "Invoices" },
      { href: "/finance/expenses", label: "Expenses" },
      { href: "/finance/settings", label: "Finance Settings" },
      { href: "/finance/pay-fees", label: "Pay Fees" },
      { href: "/finance/analytics", label: "Finance Analytics" },
      { href: "/finance/calendar", label: "Finance Calendar" },
      { href: "/finance/payroll", label: "Payroll" },
      { href: "/proposals", label: "Proposals" },
    ],
  },
  {
    id: "biometric",
    label: "Biometric",
    items: [
      { href: "/biometric", label: "Biometric" },
      { href: "/biometric/devices", label: "Biometric Devices" },
      { href: "/biometric/logs", label: "Attendance Logs" },
      { href: "/biometric/mapping", label: "Employees Mapping" },
      { href: "/biometric/commands", label: "Commands" },
    ],
  },
  {
    id: "monitor",
    label: "Monitor Center",
    items: [
      { href: "/monitor", label: "Monitor Center" },
      { href: "/monitor/analytics", label: "Analytics" },
      { href: "/monitor/screenshots", label: "Screenshots" },
      { href: "/monitor/reports", label: "Reports" },
      { href: "/monitor/live-requests", label: "Live Support Requests" },
      { href: "/monitor/live-chat", label: "Live Support Chat" },
      { href: "/admin/activity-log", label: "Activity Log", superAdminOnly: true },
    ],
  },
  {
    id: "performance",
    label: "Performance",
    items: [
      { href: "/performance/dashboard", label: "Performance Dashboard" },
      { href: "/performance/objectives", label: "Objectives" },
      { href: "/performance/okr", label: "OKR Score" },
      { href: "/performance/meetings", label: "1:1 Meetings" },
      { href: "/hr/appreciations", label: "Appreciations" },
    ],
  },
  {
    id: "recruit",
    label: "Recruit",
    items: [
      { href: "/recruit/dashboard", label: "Recruit Dashboard" },
      { href: "/recruit/jobs", label: "Job Postings" },
      { href: "/recruit/candidates", label: "Recruit Candidates" },
      { href: "/recruit/meetings", label: "Meetings" },
    ],
  },
  {
    id: "reports",
    label: "Reports",
    items: [
      { href: "/reports/lead", label: "Lead Report" },
      { href: "/reports/deal", label: "Deal Report" },
      { href: "/reports/payment", label: "Payment Report" },
      { href: "/reports/attendance", label: "Attendance Report" },
      { href: "/reports/scheduler", label: "Report Scheduler" },
      { href: "/reports/leave", label: "Leave Report" },
      { href: "/reports/task", label: "Task Report" },
      { href: "/reports/task-v2", label: "Task Report (v2)" },
      { href: "/reports/timeline", label: "Timeline Report" },
      { href: "/reports/weekly-timesheet", label: "Weekly Timesheet" },
      { href: "/reports/work-log", label: "Work Log Report" },
      { href: "/reports/hr", label: "HR Reports" },
      { href: "/reports/expense", label: "Expense Report" },
      { href: "/reports/timelog", label: "Time Log Report" },
      { href: "/reports/team", label: "Team Reports" },
    ],
  },
];

/** Bottom tab bar on phones. */
const MOBILE_TABS: NavItem[] = [
  { href: "/home", label: "Home" },
  { href: "/desk", label: "Dashboard" },
  { href: "/leads", label: "Leads" },
  { href: "/visits", label: "Visits" },
  { href: "/more", label: "More" },
];

/** App shell: dark sidebar on desktop, app bar + bottom tab bar on phones. */
export default function ShellNav({
  children,
  name,
  initials,
  roleLabel,
  role,
  canViewRolesAccess,
  unread,
}: {
  children: React.ReactNode;
  name: string;
  initials: string;
  roleLabel: string;
  role: Role;
  canViewRolesAccess: boolean;
  unread: number;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    admission: true,
  });
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [clockedInAt, setClockedInAt] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");

  // Panel + CSV import are for Super Admin / Coordinator only; viewers are read-only.
  // TL Admission Desk is likewise Super Admin / Coordinator only (roles matrix:
  // tl_desk is readWrite for Super Admin + Coordinator, no access for Officer,
  // Counselor or Viewer; the page itself gates with canSeeAllLeads). Hide the
  // nav entry from everyone else instead of showing a link that ends in
  // "Not authorised".
  const canManage = role === "super_admin" || role === "coordinator";
  const writable = role !== "viewer";

  const isActive = (href: string) =>
    pathname === href || (href !== "/home" && pathname.startsWith(href + "/"));

  const linkCls = (href: string, indent = false) =>
    `flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] ${
      indent ? "ml-3" : ""
    } ${
      isActive(href)
        ? "bg-blue-100 text-slate-900 font-semibold"
        : "text-slate-300 hover:bg-white/10 hover:text-white"
    }`;

  const admissionItems = canManage
    ? [...ADMISSION_LEAD_ITEMS, { href: "/import", label: "CSV Import" }]
    : ADMISSION_LEAD_ITEMS.filter((item) => item.href !== "/tl-desk");

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(`/leads?q=${encodeURIComponent(searchTerm.trim())}`);
  };

  const toggleClockIn = () => {
    if (clockedInAt) {
      setClockedInAt(null);
      return;
    }
    const now = new Date();
    let h = now.getHours();
    const ampm = h < 12 ? "AM" : "PM";
    h = h % 12 === 0 ? 12 : h % 12;
    setClockedInAt(
      `${String(h).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")} ${ampm}`
    );
  };

  const bellBadge =
    unread > 99 ? "99+" : unread > 0 ? String(unread) : null;

  return (
    <div className="min-h-screen lg:flex">
      {/* ---------- Left sidebar (large screens) ---------- */}
      <aside className="hidden lg:flex w-[250px] shrink-0 flex-col bg-[#1E293B] text-white sticky top-0 h-screen">
        <Link href="/home" className="flex items-center gap-3 px-5 pt-5 pb-3">
          <span className="w-10 h-10 shrink-0 rounded-full bg-white p-0.5">
            <img
              src={LOGO_DATA_URI}
              alt="Admission Desk logo"
              width={40}
              height={40}
              className="rounded-full"
            />
          </span>
          <span className="leading-tight">
            <span className="block font-bold text-[15px]">Admission Desk</span>
            <span className="block text-xs text-slate-400">Sonargaon University</span>
          </span>
        </Link>
        <div className="flex items-center gap-2 px-5 pb-4">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-500" />
          </span>
          <span className="text-[13px] text-slate-200 truncate">{name}</span>
        </div>
        <nav className="flex flex-col gap-0.5 px-3 overflow-y-auto pb-4">
          {/* Admission Lead group (default expanded) */}
          <button
            type="button"
            onClick={() =>
              setOpenGroups((v) => ({ ...v, admission: !v.admission }))
            }
            className="flex items-center justify-between w-full rounded-lg px-3 py-2 text-[13px] font-semibold text-white hover:bg-white/10 mt-1"
            aria-expanded={!!openGroups.admission}
          >
            Admission Lead
            <span className="text-slate-400 text-xs">{openGroups.admission ? "▾" : "▸"}</span>
          </button>
          {openGroups.admission &&
            admissionItems.map((item) => (
              <Link key={item.href} href={item.href} className={linkCls(item.href, true)}>
                {item.label}
              </Link>
            ))}

          {canManage && (
            <Link href="/panel" className={`${linkCls("/panel")} mt-1`}>
              Panel
            </Link>
          )}

          {/* Other collapsible groups (DataBrandix sidebar order) */}
          {SIDEBAR_GROUPS.map((group) => (
            <div key={group.id}>
              <button
                type="button"
                onClick={() =>
                  setOpenGroups((v) => ({ ...v, [group.id]: !v[group.id] }))
                }
                className="flex items-center justify-between w-full rounded-lg px-3 py-2 text-[13px] font-semibold text-white hover:bg-white/10 mt-1"
                aria-expanded={!!openGroups[group.id]}
              >
                {group.label}
                <span className="text-slate-400 text-xs">
                  {openGroups[group.id] ? "▾" : "▸"}
                </span>
              </button>
              {openGroups[group.id] &&
                group.items
                  .filter((item) => !item.superAdminOnly || role === "super_admin")
                  .map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={linkCls(item.href, true)}
                  >
                    {item.label}
                  </Link>
                ))}
            </div>
          ))}

          {/* Top-level links */}
          <div className="mt-1">
            {TOP_LINKS.map((item) => (
              <Link key={item.href} href={item.href} className={linkCls(item.href)}>
                {item.label}
              </Link>
            ))}
            <Link href="/assets" className={linkCls("/assets")}>
              Assets
            </Link>
            <Link href="/policies" className={linkCls("/policies")}>
              Policies
            </Link>
            <Link href="/settings" className={linkCls("/settings")}>
              Settings
            </Link>
            {canViewRolesAccess && (
              <Link href="/admin/roles" className={linkCls("/admin/roles")}>
                Roles &amp; Access
              </Link>
            )}
          </div>
        </nav>
        <div className="mt-auto px-5 py-3 text-[11px] text-slate-500 border-t border-white/10">
          Admission Desk v1.0
        </div>
      </aside>

      {/* ---------- Main column ---------- */}
      <div className="flex-1 min-w-0">
        {/* Desktop header (white) */}
        <header className="hidden lg:flex sticky top-0 z-40 items-center gap-3 bg-white border-b border-slate-200 px-6 py-3">
          <form onSubmit={onSearch} className="flex items-center gap-2 flex-1 max-w-md">
            <div className="relative flex-1">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">
                ⌕
              </span>
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search leads by name, email or mobile"
                aria-label="Search leads"
                className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
              />
            </div>
          </form>
          <div className="flex items-center gap-2 ml-auto">
            <Link
              href="/leads/new"
              aria-label="Add lead"
              className="w-9 h-9 rounded-lg bg-[#2563EB] text-white font-bold text-lg flex items-center justify-center hover:bg-[#1D4ED8]"
            >
              +
            </Link>
            <Link
              href="/more"
              aria-label="Notifications"
              className="relative w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50"
            >
              🔔
              {bellBadge && (
                <span className="absolute -top-1.5 -right-1.5 bg-amber-500 text-white text-[10px] font-bold rounded-full min-w-5 h-5 px-1 flex items-center justify-center">
                  {bellBadge}
                </span>
              )}
            </Link>
            <button
              type="button"
              onClick={toggleClockIn}
              className={`rounded-lg px-3 py-2 text-[13px] font-semibold ${
                clockedInAt
                  ? "bg-green-600 text-white"
                  : "bg-orange-500 hover:bg-orange-600 text-white"
              }`}
            >
              {clockedInAt ? `Clocked in ${clockedInAt}` : "Clock-in"}
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setUserMenuOpen((v) => !v)}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50"
                aria-expanded={userMenuOpen}
              >
                <span className="w-9 h-9 rounded-full bg-[#1E293B] text-white font-bold text-[13px] flex items-center justify-center">
                  {initials}
                </span>
                <span className="leading-tight text-left">
                  <span className="block text-[13px] font-semibold text-slate-900 truncate max-w-[160px]">
                    {name}
                  </span>
                  <span className="block text-xs text-slate-500">{roleLabel}</span>
                </span>
                <span className="text-slate-400 text-xs">▾</span>
              </button>
              {userMenuOpen && (
                <div className="absolute right-0 mt-1 w-48 bg-white rounded-xl border border-slate-200 shadow-lg py-1 z-50">
                  <p className="px-4 py-2 text-[13px] font-semibold text-slate-900 truncate">
                    {name}
                  </p>
                  <p className="px-4 pb-2 text-xs text-slate-500">{roleLabel}</p>
                  <Link
                    href="/profile"
                    className="block px-4 py-2 text-[13px] text-slate-700 hover:bg-slate-50"
                    onClick={() => setUserMenuOpen(false)}
                  >
                    Profile
                  </Link>
                  <Link
                    href="/profile/security"
                    className="block px-4 py-2 text-[13px] text-slate-700 hover:bg-slate-50"
                    onClick={() => setUserMenuOpen(false)}
                  >
                    Security Settings
                  </Link>
                  <form action={logout}>
                    <button
                      type="submit"
                      className="block w-full text-left px-4 py-2 text-[13px] text-red-600 hover:bg-slate-50"
                    >
                      Logout
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Sticky app bar (phones) */}
        <header className="sticky top-0 z-40 flex items-center gap-3 bg-white border-b border-slate-200 text-slate-900 px-4 py-3 shadow-sm lg:hidden">
          <span className="w-9 h-9 shrink-0 rounded-full bg-slate-100 p-0.5">
            <img
              src={LOGO_DATA_URI}
              alt="Admission Desk logo"
              width={36}
              height={36}
              className="rounded-full"
            />
          </span>
          <div className="leading-tight flex-1 min-w-0">
            <p className="font-bold text-[15px] truncate">Hello, {name.split(" ")[0]}</p>
            <p className="text-xs text-slate-500">Admission Desk — Sonargaon University</p>
          </div>
          <Link
            href="/more"
            className="relative rounded-full bg-slate-100 w-10 h-10 flex items-center justify-center text-lg"
            aria-label="Notifications"
          >
            🔔
            {bellBadge && (
              <span className="absolute -top-1 -right-1 bg-amber-500 text-white text-[10px] font-bold rounded-full min-w-5 h-5 px-1 flex items-center justify-center">
                {bellBadge}
              </span>
            )}
          </Link>
          <Link
            href="/profile"
            className="w-10 h-10 rounded-full bg-[#1E293B] text-white font-bold flex items-center justify-center"
            aria-label="Profile"
          >
            {initials}
          </Link>
        </header>

        <main className="w-full max-w-[1400px] mx-auto px-4 py-4 pb-28 lg:px-6 lg:py-6 lg:pb-10">
          {children}
        </main>

        {/* Floating New Lead button (hidden for read-only viewers) */}
        {writable && (
          <Link
            href="/leads/new"
            className="fixed bottom-20 lg:bottom-6 right-4 z-40 bg-[#2563EB] text-white shadow-lg rounded-full px-5 py-3.5 font-semibold flex items-center gap-2 text-[15px]"
          >
            + New Lead
          </Link>
        )}

        {/* Bottom tab bar (phones) */}
        <nav className="fixed bottom-0 inset-x-0 z-40 bg-white border-t shadow-[0_-2px_10px_rgba(0,0,0,0.08)] lg:hidden">
          <div className="grid grid-cols-5">
            {MOBILE_TABS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center py-2 text-[11px] ${
                  isActive(item.href) ? "text-[#2563EB] font-bold" : "text-slate-500"
                }`}
              >
                <span className="text-lg leading-none">
                  {item.label === "Home" && "⌂"}
                  {item.label === "Dashboard" && "▦"}
                  {item.label === "Leads" && "👥"}
                  {item.label === "Visits" && "📍"}
                  {item.label === "More" && "☰"}
                </span>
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
