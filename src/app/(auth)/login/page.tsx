import LoginForm from "../LoginForm";

export const dynamic = "force-dynamic";

const URL_ERRORS: Record<string, string> = {
  "not-approved":
    "আপনার রেজিস্ট্রেশন এখনো অনুমোদন হয়নি। Super Admin বা Coordinator অনুমোদন দিলে লগইন হবে।",
  profile: "প্রোফাইল পাওয়া যায়নি — Coordinator-এর সাথে যোগাযোগ করুন।",
  "reset-link":
    "পাসওয়ার্ড রিসেটের লিংকটি মেয়াদোত্তীর্ণ বা ভুল — আবার লিংক পাঠান।",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;

  return (
    <LoginForm urlError={params.error ? URL_ERRORS[params.error] : undefined} />
  );
}
