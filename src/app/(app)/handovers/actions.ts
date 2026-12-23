"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";

export async function markHandoverDone(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("handovers").update({ status: "done" }).eq("id", id);
  revalidatePath("/handovers");
  revalidatePath("/desk");
}
