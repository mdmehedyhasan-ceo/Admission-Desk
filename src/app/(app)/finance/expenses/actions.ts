"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { isFinanceAdmin, parseAmount } from "../shared";

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

const STATUSES = ["pending", "approved", "rejected"];

export async function createExpense(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const price = parseAmount(formData.get("price"));
  const itemName = str(formData, "item_name");
  if (price === null || price < 0 || !itemName) return;
  const supabase = await createServerSupabase();
  await supabase.from("expenses").insert({
    item_name: itemName,
    price,
    employee: str(formData, "employee"),
    purchased_from: str(formData, "purchased_from"),
    purchase_date: str(formData, "purchase_date") || null,
    status: STATUSES.includes(str(formData, "status")) ? str(formData, "status") : "pending",
    phone: str(formData, "phone"),
    mobile_banking: str(formData, "mobile_banking"),
    category: str(formData, "category"),
    project: str(formData, "project"),
    bank_account: str(formData, "bank_account"),
    bill: str(formData, "bill"),
    created_by: session.profile?.id ?? null,
  });
  revalidatePath("/finance/expenses");
}

export async function updateExpense(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const id = str(formData, "id");
  const price = parseAmount(formData.get("price"));
  const itemName = str(formData, "item_name");
  if (!id || price === null || price < 0 || !itemName) return;
  const supabase = await createServerSupabase();
  await supabase
    .from("expenses")
    .update({
      item_name: itemName,
      price,
      employee: str(formData, "employee"),
      purchased_from: str(formData, "purchased_from"),
      purchase_date: str(formData, "purchase_date") || null,
      status: STATUSES.includes(str(formData, "status")) ? str(formData, "status") : "pending",
      phone: str(formData, "phone"),
      mobile_banking: str(formData, "mobile_banking"),
      category: str(formData, "category"),
      project: str(formData, "project"),
      bank_account: str(formData, "bank_account"),
      bill: str(formData, "bill"),
    })
    .eq("id", id);
  revalidatePath("/finance/expenses");
}

export async function setExpenseStatus(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const id = str(formData, "id");
  const status = str(formData, "status");
  if (!id || !STATUSES.includes(status)) return;
  const supabase = await createServerSupabase();
  await supabase.from("expenses").update({ status }).eq("id", id);
  revalidatePath("/finance/expenses");
}

export async function deleteExpense(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const id = str(formData, "id");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("expenses").delete().eq("id", id);
  revalidatePath("/finance/expenses");
}
