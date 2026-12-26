"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { isFinanceAdmin, parseAmount } from "../shared";

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

/**
 * Pay Fees records a fee payment against a student / admission. It is stored
 * as a `payments` row with kind = 'fee' (client = student, project =
 * program, invoice_number = receipt/invoice reference), so the Payment
 * Report and Finance Dashboard pick it up alongside other payments.
 */
export async function recordFeePayment(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const amount = parseAmount(formData.get("amount"));
  const student = str(formData, "student");
  if (amount === null || amount <= 0 || !student) return;
  const supabase = await createServerSupabase();
  await supabase.from("payments").insert({
    code: `FEE-${Date.now().toString(36).toUpperCase()}`,
    project: str(formData, "program"),
    invoice_number: str(formData, "invoice_number"),
    client: student,
    order_number: str(formData, "fee_type") || "Admission Fee",
    amount,
    paid_on: str(formData, "paid_on") || null,
    payment_gateway: str(formData, "payment_gateway"),
    status: ["pending", "complete", "failed"].includes(str(formData, "status"))
      ? str(formData, "status")
      : "complete",
    kind: "fee",
    notes: str(formData, "notes"),
    created_by: session.profile?.id ?? null,
  });
  revalidatePath("/finance/pay-fees");
}

export async function deleteFeePayment(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const id = str(formData, "id");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("payments").delete().eq("id", id).eq("kind", "fee");
  revalidatePath("/finance/pay-fees");
}
