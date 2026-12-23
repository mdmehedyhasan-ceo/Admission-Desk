import type { Metadata } from "next";
import Image from "next/image";

export const metadata: Metadata = {
  title: "Admission Desk — লগইন",
};

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-su-purple flex flex-col">
      <header className="px-5 pt-10 pb-6 text-white text-center">
        <div className="w-24 h-24 mx-auto rounded-full bg-white p-1 shadow-lg">
          <Image
            src="/logo.png"
            alt="Admission Desk logo"
            width={96}
            height={96}
            className="rounded-full"
            priority
          />
        </div>
        <h1 className="text-2xl font-bold mt-3">Admission Desk</h1>
        <p className="text-sm opacity-80">Sonargaon University — ভর্তি অফিসের CRM</p>
      </header>
      <main className="flex-1 bg-[#f4f2f8] rounded-t-3xl px-5 py-6">
        <div className="max-w-md mx-auto">{children}</div>
      </main>
    </div>
  );
}
