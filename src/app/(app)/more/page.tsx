import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card } from "@/components/ui";
import { logout } from "@/app/(auth)/actions";

export const dynamic = "force-dynamic";

const GROUPS: { heading: string; items: { href: string; label: string; icon: string; desc: string }[] }[] = [
  {
    heading: "Admissions",
    items: [
      { href: "/seats", label: "Seat Booking", icon: "💺", desc: "Targets, submitted & remaining" },
      { href: "/admissions", label: "Admitted Students", icon: "🎓", desc: "Fresh / Referral list" },
      { href: "/handovers", label: "Handovers", icon: "🔄", desc: "Call list" },
      { href: "/lost", label: "Lost Leads", icon: "📉", desc: "With lost reasons" },
      { href: "/referrers", label: "Referrers", icon: "🤝", desc: "Referrer list" },
      { href: "/performance", label: "Performance", icon: "📊", desc: "Stats & leaderboard" },
      { href: "/import", label: "CSV Import", icon: "📥", desc: "Upload lead CSV" },
    ],
  },
  {
    heading: "HR",
    items: [
      { href: "/hr/employees", label: "Employees", icon: "👥", desc: "Staff list" },
      { href: "/hr/leaves", label: "Leaves", icon: "🏖️", desc: "Applications & approvals" },
      { href: "/hr/shifts", label: "Shift Roster", icon: "🗓️", desc: "Who is on which shift" },
      { href: "/hr/attendance", label: "Attendance", icon: "✅", desc: "Monthly attendance" },
      { href: "/hr/holidays", label: "Holidays", icon: "🎉", desc: "Public & office holidays" },
      { href: "/hr/departments", label: "Departments", icon: "🏢", desc: "Department list" },
      { href: "/hr/documents", label: "Employee Documents", icon: "📄", desc: "Staff documents" },
      { href: "/hr/appreciations", label: "Appreciations", icon: "🏆", desc: "Praise & recognition" },
      { href: "/hr/applications", label: "HR Applications", icon: "📝", desc: "Late waiver etc." },
    ],
  },
  {
    heading: "Work",
    items: [
      { href: "/work/projects", label: "Projects", icon: "📁", desc: "Project list" },
      { href: "/work/tasks", label: "Tasks", icon: "✔️", desc: "My tasks" },
      { href: "/work/timesheet", label: "Timesheet", icon: "⏱️", desc: "Time log" },
      { href: "/work/tickets", label: "Tickets", icon: "🎫", desc: "Issues & requests" },
      { href: "/work/events", label: "Events", icon: "📅", desc: "Event calendar" },
      { href: "/work/notices", label: "Notice Board", icon: "📌", desc: "All notices" },
      { href: "/work/knowledge", label: "Knowledge Base", icon: "📚", desc: "Policies & SOPs" },
      { href: "/work/logs", label: "Work Logs", icon: "📋", desc: "Work log list" },
      { href: "/work/report", label: "Work Report", icon: "📊", desc: "Work summary" },
      { href: "/work/comments", label: "Task Comments", icon: "💭", desc: "Comments on tasks" },
    ],
  },
  {
    heading: "Finance",
    items: [
      { href: "/finance/dashboard", label: "Finance Dashboard", icon: "💰", desc: "Finance overview" },
      { href: "/finance/report", label: "Finance Report", icon: "📈", desc: "Finance summary" },
      { href: "/finance/payments", label: "Payments", icon: "💳", desc: "Payment list" },
      { href: "/finance/invoices", label: "Invoices", icon: "🧾", desc: "Invoice list" },
      { href: "/finance/expenses", label: "Expenses", icon: "🧾", desc: "Expense list" },
      { href: "/finance/payroll", label: "Payroll", icon: "💵", desc: "Payroll" },
    ],
  },
  {
    heading: "Leads",
    items: [
      { href: "/deals", label: "Deals", icon: "🤝", desc: "Deal pipeline" },
      { href: "/deals/kanban", label: "Deals Kanban", icon: "🗂️", desc: "Kanban board" },
      { href: "/leads/sources", label: "Lead Source", icon: "🔖", desc: "Lead sources" },
      { href: "/leads/import", label: "Lead Import", icon: "📥", desc: "Import leads" },
    ],
  },
  {
    heading: "Biometric",
    items: [
      { href: "/biometric", label: "Biometric", icon: "🖐️", desc: "Biometric overview" },
      { href: "/biometric/devices", label: "Biometric Devices", icon: "📟", desc: "Devices" },
      { href: "/biometric/logs", label: "Attendance Logs", icon: "🕐", desc: "Punch logs" },
      { href: "/biometric/mapping", label: "Employees Mapping", icon: "🔗", desc: "Map employees" },
      { href: "/biometric/commands", label: "Commands", icon: "⌨️", desc: "Device commands" },
    ],
  },
  {
    heading: "Monitor Center",
    items: [
      { href: "/monitor", label: "Monitor Center", icon: "🖥️", desc: "Team health" },
      { href: "/monitor/analytics", label: "Analytics", icon: "📊", desc: "Productivity analytics" },
      { href: "/monitor/screenshots", label: "Screenshots", icon: "📸", desc: "Screen captures" },
      { href: "/monitor/reports", label: "Monitor Reports", icon: "📑", desc: "Weekly reports" },
    ],
  },
  {
    heading: "Performance",
    items: [
      { href: "/performance/dashboard", label: "Performance Dashboard", icon: "🎯", desc: "Objectives overview" },
      { href: "/performance/objectives", label: "Objectives", icon: "🎯", desc: "Team objectives" },
      { href: "/performance/okr", label: "OKR Score", icon: "📏", desc: "OKR scoring" },
      { href: "/performance/meetings", label: "1:1 Meetings", icon: "👥", desc: "One-to-one meetings" },
    ],
  },
  {
    heading: "Recruit",
    items: [
      { href: "/recruit/dashboard", label: "Recruit Dashboard", icon: "🧑‍💼", desc: "Hiring overview" },
      { href: "/recruit/jobs", label: "Job Postings", icon: "📋", desc: "Open positions" },
      { href: "/recruit/candidates", label: "Candidates", icon: "👤", desc: "Applicants" },
      { href: "/recruit/meetings", label: "Meetings", icon: "🎥", desc: "Interview meetings" },
    ],
  },
  {
    heading: "Reports",
    items: [
      { href: "/reports/attendance", label: "Attendance Report", icon: "✅", desc: "Monthly attendance" },
      { href: "/reports/leave", label: "Leave Report", icon: "🏖️", desc: "Leave summary" },
      { href: "/reports/task", label: "Task Report", icon: "✔️", desc: "Task summary" },
      { href: "/reports/weekly-timesheet", label: "Weekly Timesheet", icon: "⏱️", desc: "Weekly hours" },
      { href: "/reports/hr", label: "HR Reports", icon: "👥", desc: "HR daily summary" },
      { href: "/reports/expense", label: "Expense Report", icon: "🧾", desc: "Expense summary" },
      { href: "/reports/timelog", label: "Time Log Report", icon: "⏱️", desc: "Time log summary" },
      { href: "/reports/team", label: "Team Reports", icon: "👥", desc: "Team work reports" },
    ],
  },
  {
    heading: "Other",
    items: [
      { href: "/assets", label: "Assets", icon: "💼", desc: "SIMs, phones, laptops" },
      { href: "/messages", label: "Messages", icon: "💬", desc: "Chat & channels" },
      { href: "/policies", label: "Policies", icon: "📜", desc: "Office policies" },
      { href: "/policy-center", label: "Policy Center", icon: "📜", desc: "Company & HR policy" },
      { href: "/calendar", label: "My Calendar", icon: "📅", desc: "Month calendar" },
      { href: "/qr", label: "QR Code Generator", icon: "🔳", desc: "Create QR codes" },
      { href: "/zoom", label: "Zoom Meeting", icon: "🎥", desc: "Zoom meetings" },
      { href: "/links", label: "External Links", icon: "🔗", desc: "Quick links" },
      { href: "/proposals", label: "Proposals", icon: "📝", desc: "Lead proposals" },
      { href: "/reports", label: "Reports", icon: "📈", desc: "All reports" },
      { href: "/settings", label: "Settings", icon: "⚙️", desc: "Profile & security" },
    ],
  },
];

export default async function MorePage() {
  const session = await requireUser();
  const isCoordinator =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";

  return (
    <div className="space-y-4">
      <PageTitle title="More" subtitle="All modules in one place" />

      {isCoordinator && (
        <Link href="/panel">
          <Card className="bg-[#2563EB] text-white">
            <p className="font-bold">🛡️ Master Panel</p>
            <p className="text-sm opacity-80">User approval & role management</p>
          </Card>
        </Link>
      )}

      {GROUPS.map((g) => (
        <div key={g.heading}>
          <h2 className="font-bold text-sm text-slate-500 uppercase tracking-wide mb-2">{g.heading}</h2>
          <div className="grid grid-cols-2 gap-2">
            {g.items
              .filter((item) => item.href !== "/import" || isCoordinator)
              .map((item) => (
              <Link key={item.href} href={item.href}>
                <Card className="h-full">
                  <p className="text-xl">{item.icon}</p>
                  <p className="font-bold text-sm mt-1">{item.label}</p>
                  <p className="text-xs text-slate-500">{item.desc}</p>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      ))}

      <Card>
        <form action={logout}>
          <button type="submit" className="w-full bg-red-50 text-red-700 font-bold rounded-xl py-3">
            Log Out
          </button>
        </form>
      </Card>
    </div>
  );
}
