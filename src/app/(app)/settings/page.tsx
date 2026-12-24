import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, Badge, btnPrimary } from "@/components/ui";
import { ROLE_LABELS } from "@/lib/constants";
import { toggleTwoFactor } from "./actions";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await requireUser();
  const p = session.profile!;

  return (
    <div className="space-y-4">
      <PageTitle title="সেটিংস" subtitle="প্রোফাইল ও নিরাপত্তা" />

      <Card>
        <h2 className="font-bold mb-2">প্রোফাইল সেটিংস</h2>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <div><dt className="text-slate-500">নাম</dt><dd className="font-semibold">{p.full_name}</dd></div>
          <div><dt className="text-slate-500">মোবাইল</dt><dd className="font-semibold">{p.mobile}</dd></div>
          <div><dt className="text-slate-500">ইমেইল</dt><dd className="font-semibold">{p.email}</dd></div>
          <div><dt className="text-slate-500">রোল</dt><dd><Badge tone="purple">{ROLE_LABELS[p.role] ?? p.role}</Badge></dd></div>
          <div><dt className="text-slate-500">পদবি</dt><dd className="font-semibold">{p.designation}</dd></div>
          <div><dt className="text-slate-500">বিভাগ</dt><dd className="font-semibold">{p.department}</dd></div>
        </dl>
        <Link href="/profile" className={`${btnPrimary} mt-4`}>প্রোফাইল সম্পাদনা করুন</Link>
      </Card>

      <Card>
        <h2 className="font-bold mb-2">নিরাপত্তা সেটিংস</h2>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-sm">টু-ফ্যাক্টর অথেনটিকেশন (2FA)</p>
            <p className="text-xs text-slate-500 mt-0.5">
              v1-এ 2FA টগলটি শুধু দেখানোর জন্য — এটি চালু করলেও লগইনে এখনো দ্বিতীয় ধাপ
              চাওয়া হবে না। আসল 2FA (TOTP) পরের সংস্করণে যোগ হবে।
            </p>
          </div>
          <Badge tone={p.two_factor_enabled ? "green" : "slate"}>
            {p.two_factor_enabled ? "চালু" : "বন্ধ"}
          </Badge>
        </div>
        <form action={toggleTwoFactor} className="mt-3">
          <input type="hidden" name="enable" value={p.two_factor_enabled ? "0" : "1"} />
          <button type="submit" className={btnPrimary}>
            {p.two_factor_enabled ? "2FA বন্ধ করুন" : "2FA চালু করুন"}
          </button>
        </form>
      </Card>

      <Card>
        <h2 className="font-bold mb-2">পাসওয়ার্ড</h2>
        <p className="text-sm text-slate-600">
          পাসওয়ার্ড ভুলে গেলে{" "}
          <Link href="/forgot-password" className="text-su-purple font-bold underline">
            এখানে রিসেট করুন
          </Link>
          {" "}— ইমেইলে পাঠানো লিংক দিয়ে নতুন পাসওয়ার্ড দিন। অথবা Coordinator-এর সাথে যোগাযোগ করুন।
        </p>
      </Card>

      <Card>
        <h2 className="font-bold mb-2">অ্যাপ সম্পর্কে</h2>
        <p className="text-sm text-slate-600">
          Admission Desk v1 — Sonargaon University ভর্তি অফিসের CRM। Next.js + Supabase।
          ডেমো ডেটা মুছে ফেলতে Supabase-এ <code className="bg-slate-100 rounded px-1">is_demo = true</code> সারিগুলো মুছুন।
        </p>
      </Card>
    </div>
  );
}
