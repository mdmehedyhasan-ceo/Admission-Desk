"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { isFinanceAdmin, parseAmount } from "../shared";

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

export async function createPayment(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const amount = parseAmount(formData.get("amount"));
  const client = str(formData, "client");
  if (amount === null || amount < 0 || !client) return;
  const supabase = await createServerSupabase();
  await supabase.from("payments").insert({
    code: str(formData, "code") || `PAY-${Date.now().toString(36).toUpperCase()}`,
    project: str(formData, "project"),
    invoice_number: str(formData, "invoice_number"),
    client,
    order_number: str(formData, "order_number"),
    amount,
    paid_on: str(formData, "paid_on") || null,
    payment_gateway: str(formData, "payment_gateway"),
    status: ["pending", "complete", "failed"].includes(str(formData, "status"))
      ? str(formData, "status")
      : "pending",
    kind: "payment",
    notes: str(formData, "notes"),
    created_by: session.profile?.id ?? null,
  });
  revalidatePath("/finance/payments");
}

export async function updatePayment(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const id = str(formData, "id");
  const amount = parseAmount(formData.get("amount"));
  const client = str(formData, "client");
  if (!id || amount === null || amount < 0 || !client) return;
  const supabase = await createServerSupabase();
  await supabase
    .from("payments")
    .update({
      code: str(formData, "code") || null,
      project: str(formData, "project"),
      invoice_number: str(formData, "invoice_number"),
      client,
      order_number: str(formData, "order_number"),
      amount,
      paid_on: str(formData, "paid_on") || null,
      payment_gateway: str(formData, "payment_gateway"),
      status: ["pending", "complete", "failed"].includes(str(formData, "status"))
        ? str(formData, "status")
        : "pending",
      notes: str(formData, "notes"),
    })
    .eq("id", id);
  revalidatePath("/finance/payments");
}

export async function setPaymentStatus(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const id = str(formData, "id");
  const status = str(formData, "status");
  if (!id || !["pending", "complete", "failed"].includes(status)) return;
  const supabase = await createServerSupabase();
  await supabase.from("payments").update({ status }).eq("id", id);
  revalidatePath("/finance/payments");
}

export async function deletePayment(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const id = str(formData, "id");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("payments").delete().eq("id", id);
  revalidatePath("/finance/payments");
}
