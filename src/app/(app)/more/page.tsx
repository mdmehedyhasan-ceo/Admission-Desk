import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card } from "@/components/ui";
import { logout } from "@/app/(auth)/actions";

export const dynamic = "force-dynamic";

const GROUPS: { heading: string; items: { href: string; label: string; icon: string; desc: string }[] }[] = [
  {
    heading: "ভর্তি",
    items: [
      { href: "/seats", label: "সিট বুকিং", icon: "💺", desc: "লক্ষ্য, জমা ও বাকি" },
      { href: "/admissions", label: "ভর্তি হওয়া শিক্ষার্থী", icon: "🎓", desc: "Fresh / Referral তালিকা" },
      { href: "/handovers", label: "হ্যান্ডওভার", icon: "🔄", desc: "কল করার তালিকা" },
      { href: "/lost", label: "হারানো লিড", icon: "📉", desc: "হারানোর কারণসহ" },
      { href: "/referrers", label: "রেফারার", icon: "🤝", desc: "রেফারার তালিকা" },
      { href: "/performance", label: "পারফরম্যান্স", icon: "📊", desc: "পরিসংখ্যান ও লিডারবোর্ড" },
      { href: "/import", label: "CSV ইমপোর্ট", icon: "📥", desc: "লিড CSV আপলোড" },
    ],
  },
  {
    heading: "HR",
    items: [
      { href: "/hr/leaves", label: "ছুটি", icon: "🏖️", desc: "আবেদন ও অনুমোদন" },
      { href: "/hr/shifts", label: "শিফট রোস্টার", icon: "🗓️", desc: "কার কোন শিফট" },
      { href: "/hr/attendance", label: "উপস্থিতি", icon: "✅", desc: "মাসিক উপস্থিতি" },
      { href: "/hr/holidays", label: "ছুটির দিন", icon: "🎉", desc: "সরকারি ও অফিস ছুটি" },
      { href: "/hr/appreciations", label: "অভিনন্দন", icon: "🏆", desc: "প্রশংসা ও স্বীকৃতি" },
      { href: "/hr/applications", label: "HR আবেদন", icon: "📝", desc: "Late waiver ইত্যাদি" },
    ],
  },
  {
    heading: "কাজ",
    items: [
      { href: "/work/projects", label: "প্রজেক্ট", icon: "📁", desc: "প্রজেক্ট তালিকা" },
      { href: "/work/tasks", label: "টাস্ক", icon: "✔️", desc: "আমার টাস্ক" },
      { href: "/work/timesheet", label: "টাইমশিট", icon: "⏱️", desc: "সময় লগ" },
      { href: "/work/tickets", label: "টিকিট", icon: "🎫", desc: "সমস্যা ও অনুরোধ" },
      { href: "/work/events", label: "ইভেন্ট", icon: "📅", desc: "ইভেন্ট তালিকা" },
      { href: "/work/notices", label: "নোটিশ বোর্ড", icon: "📌", desc: "সব নোটিশ" },
      { href: "/work/knowledge", label: "নলেজ বেস", icon: "📚", desc: "নীতিমালা ও SOP" },
    ],
  },
  {
    heading: "অন্যান্য",
    items: [
      { href: "/assets", label: "অ্যাসেট", icon: "💼", desc: "সিম, ফোন, ল্যাপটপ" },
      { href: "/messages", label: "মেসেজ", icon: "💬", desc: "চ্যাট ও চ্যানেল" },
      { href: "/policies", label: "পলিসি সেন্টার", icon: "📜", desc: "অফিস পলিসি" },
      { href: "/recruit/jobs", label: "রিক্রুট — চাকরি", icon: "🧑‍💼", desc: "খোলা পদ" },
      { href: "/recruit/meetings", label: "রিক্রুট — Zoom মিটিং", icon: "🎥", desc: "ইন্টারভিউ মিটিং" },
      { href: "/reports", label: "রিপোর্ট", icon: "📈", desc: "টাস্ক, সময়, ছুটি, উপস্থিতি" },
      { href: "/settings", label: "সেটিংস", icon: "⚙️", desc: "প্রোফাইল ও নিরাপত্তা" },
    ],
  },
];

export default async function MorePage() {
  const session = await requireUser();
  const isCoordinator =
    session.profile?.role === "super_admin" || session.profile?.role === "coordinator";

  return (
    <div className="space-y-4">
      <PageTitle title="আরও" subtitle="সব মডিউল এক জায়গায়" />

      {isCoordinator && (
        <Link href="/panel">
          <Card className="bg-su-purple text-white">
            <p className="font-bold">🛡️ মাস্টার প্যানেল</p>
            <p className="text-sm opacity-80">ব্যবহারকারী অনুমোদন ও রোল ব্যবস্থাপনা</p>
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
            লগআউট
          </button>
        </form>
      </Card>
    </div>
  );
}
