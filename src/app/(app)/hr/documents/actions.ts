"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";

function isSuperAdmin(session: Awaited<ReturnType<typeof requireUser>>): boolean {
  return session.profile?.role === "super_admin";
}

export async function addDocument(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const employeeName = String(formData.get("employee_name") ?? "").trim();
  const employeeCode = String(formData.get("employee_code") ?? "").trim() || null;
  const documentType = String(formData.get("document_type") ?? "Other");
  const fileName = String(formData.get("file_name") ?? "").trim();
  const filePath = String(formData.get("file_path") ?? "").trim() || null;
  const notes = String(formData.get("notes") ?? "").trim();
  if (!employeeName || !fileName) return;
  const supabase = await createServerSupabase();
  await supabase.from("employee_documents").insert({
    employee_name: employeeName,
    employee_code: employeeCode,
    document_type: documentType,
    file_name: fileName,
    file_path: filePath,
    notes,
    uploaded_by: session.profile?.full_name ?? "",
    uploaded_by_id: session.authId,
  });
  revalidatePath("/hr/documents");
}

export async function deleteDocument(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("employee_documents").delete().eq("id", id);
  revalidatePath("/hr/documents");
}
