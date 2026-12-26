"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { isFinanceAdmin } from "../shared";

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

export async function saveSetting(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const key = str(formData, "key").toLowerCase().replace(/[^a-z0-9_]/g, "_");
  const value = str(formData, "value");
  const label = str(formData, "label") || key;
  const category = str(formData, "category") || "general";
  const id = str(formData, "id");
  if (!key) return;
  const supabase = await createServerSupabase();
  if (id) {
    await supabase
      .from("finance_settings")
      .update({ key, label, value, category })
      .eq("id", id);
  } else {
    await supabase.from("finance_settings").upsert(
      { key, label, value, category, created_by: session.profile?.id ?? null },
      { onConflict: "key" }
    );
  }
  revalidatePath("/finance/settings");
}

export async function deleteSetting(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const id = str(formData, "id");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("finance_settings").delete().eq("id", id);
  revalidatePath("/finance/settings");
}
