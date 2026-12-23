import { createServerSupabase } from "@/lib/supabase/server";
import LoginForm from "../LoginForm";

export const dynamic = "force-dynamic";

const URL_ERRORS: Record<string, string> = {
  "not-approved":
    "আপনার রেজিস্ট্রেশন এখনো অনুমোদন হয়নি। Super Admin বা Coordinator অনুমোদন দিলে লগইন হবে।",
  profile: "প্রোফাইল পাওয়া যায়নি — Coordinator-এর সাথে যোগাযোগ করুন।",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createServerSupabase();
  const { data } = await supabase.rpc("create_human_challenge");
  const challenge = Array.isArray(data) ? data[0] : data;

  return (
    <LoginForm
      challengeId={challenge?.challenge_id ?? ""}
      question={challenge?.question ?? "২ + ৩ = ?"}
      urlError={params.error ? URL_ERRORS[params.error] : undefined}
    />
  );
}
