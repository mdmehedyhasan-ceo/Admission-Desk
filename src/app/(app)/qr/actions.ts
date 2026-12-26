"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { QR_TYPES } from "./qr-types";

export async function createQrCode(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const title = String(formData.get("title") ?? "").trim();
  const type = String(formData.get("type") ?? "URL");
  const content = String(formData.get("content") ?? "").trim();
  if (!title || !content) return;
  if (!QR_TYPES.includes(type as (typeof QR_TYPES)[number])) return;

  const supabase = await createServerSupabase();
  await supabase.from("qr_codes").insert({
    title,
    type,
    content,
    created_by: session.authId,
  });
  revalidatePath("/qr");
}

export async function updateQrCode(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const id = String(formData.get("id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const type = String(formData.get("type") ?? "URL");
  const content = String(formData.get("content") ?? "").trim();
  if (!id || !title || !content) return;
  if (!QR_TYPES.includes(type as (typeof QR_TYPES)[number])) return;

  const supabase = await createServerSupabase();
  // RLS allows the update only for the row owner or Super Admin.
  await supabase
    .from("qr_codes")
    .update({ title, type, content })
    .eq("id", id);
  revalidatePath("/qr");
}

export async function deleteQrCode(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const supabase = await createServerSupabase();
  // RLS allows the delete only for the row owner or Super Admin.
  await supabase.from("qr_codes").delete().eq("id", id);
  revalidatePath("/qr");
}
