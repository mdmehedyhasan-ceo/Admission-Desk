import { createServerSupabase } from "@/lib/supabase/server";
import RegisterForm from "../RegisterForm";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const supabase = await createServerSupabase();
  const { data } = await supabase.rpc("create_human_challenge");
  const challenge = Array.isArray(data) ? data[0] : data;

  return (
    <RegisterForm
      challengeId={challenge?.challenge_id ?? ""}
      question={challenge?.question ?? "২ + ৩ = ?"}
    />
  );
}
