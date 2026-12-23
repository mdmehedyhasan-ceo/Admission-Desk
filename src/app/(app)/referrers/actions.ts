"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { isValidMobile, normaliseMobile } from "@/lib/format";

export async function createReferrer(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const name = String(formData.get("name") ?? "").trim();
  const phone = normaliseMobile(String(formData.get("phone") ?? ""));
  const type = String(formData.get("type") ?? "running_student");
  const suId = String(formData.get("su_id") ?? "").trim();
  if (!name) return;
  if (phone && !isValidMobile(phone)) return;

  const supabase = await createServerSupabase();
  await supabase.from("referrers").insert({
    name,
    phone,
    type,
    su_id: suId,
    added_by: session.profile?.full_name ?? "",
  });
  revalidatePath("/referrers");
}
