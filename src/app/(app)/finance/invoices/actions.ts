"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { isFinanceAdmin, parseAmount } from "../shared";

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

const STATUSES = ["draft", "sent", "paid", "overdue", "cancelled"];

export async function createInvoice(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const amount = parseAmount(formData.get("amount"));
  const client = str(formData, "client");
  if (amount === null || amount < 0 || !client) return;
  const supabase = await createServerSupabase();
  await supabase.from("invoices").insert({
    invoice_number:
      str(formData, "invoice_number") || `INV-${Date.now().toString(36).toUpperCase()}`,
    client,
    project: str(formData, "project"),
    amount,
    issued_date: str(formData, "issued_date") || null,
    due_date: str(formData, "due_date") || null,
    status: STATUSES.includes(str(formData, "status")) ? str(formData, "status") : "draft",
    notes: str(formData, "notes"),
    created_by: session.profile?.id ?? null,
  });
  revalidatePath("/finance/invoices");
}

export async function updateInvoice(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const id = str(formData, "id");
  const amount = parseAmount(formData.get("amount"));
  const client = str(formData, "client");
  if (!id || amount === null || amount < 0 || !client) return;
  const supabase = await createServerSupabase();
  await supabase
    .from("invoices")
    .update({
      invoice_number: str(formData, "invoice_number") || null,
      client,
      project: str(formData, "project"),
      amount,
      issued_date: str(formData, "issued_date") || null,
      due_date: str(formData, "due_date") || null,
      status: STATUSES.includes(str(formData, "status")) ? str(formData, "status") : "draft",
      notes: str(formData, "notes"),
    })
    .eq("id", id);
  revalidatePath("/finance/invoices");
}

export async function setInvoiceStatus(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const id = str(formData, "id");
  const status = str(formData, "status");
  if (!id || !STATUSES.includes(status)) return;
  const supabase = await createServerSupabase();
  await supabase.from("invoices").update({ status }).eq("id", id);
  revalidatePath("/finance/invoices");
}

export async function deleteInvoice(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const id = str(formData, "id");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("invoices").delete().eq("id", id);
  revalidatePath("/finance/invoices");
}
