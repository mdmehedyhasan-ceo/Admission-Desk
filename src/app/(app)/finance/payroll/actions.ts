"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { isFinanceAdmin, parseAmount } from "../shared";

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

function amounts(fd: FormData) {
  const basic = parseAmount(fd.get("basic_salary")) ?? 0;
  const allowances = parseAmount(fd.get("allowances")) ?? 0;
  const deductions = parseAmount(fd.get("deductions")) ?? 0;
  const net = parseAmount(fd.get("net_salary"));
  return {
    basic,
    allowances,
    deductions,
    net: net === null ? basic + allowances - deductions : net,
  };
}

export async function createPayroll(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const employee = str(formData, "employee");
  const period = str(formData, "period");
  if (!employee || !period) return;
  const { basic, allowances, deductions, net } = amounts(formData);
  if (basic < 0 || allowances < 0 || deductions < 0) return;
  const supabase = await createServerSupabase();
  await supabase.from("payroll_records").insert({
    employee,
    period,
    basic_salary: basic,
    allowances,
    deductions,
    net_salary: net,
    status: str(formData, "status") === "paid" ? "paid" : "pending",
    paid_on: str(formData, "paid_on") || null,
    notes: str(formData, "notes"),
    created_by: session.profile?.id ?? null,
  });
  revalidatePath("/finance/payroll");
}

export async function updatePayroll(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const id = str(formData, "id");
  const employee = str(formData, "employee");
  const period = str(formData, "period");
  if (!id || !employee || !period) return;
  const { basic, allowances, deductions, net } = amounts(formData);
  if (basic < 0 || allowances < 0 || deductions < 0) return;
  const supabase = await createServerSupabase();
  await supabase
    .from("payroll_records")
    .update({
      employee,
      period,
      basic_salary: basic,
      allowances,
      deductions,
      net_salary: net,
      status: str(formData, "status") === "paid" ? "paid" : "pending",
      paid_on: str(formData, "paid_on") || null,
      notes: str(formData, "notes"),
    })
    .eq("id", id);
  revalidatePath("/finance/payroll");
}

export async function setPayrollStatus(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const id = str(formData, "id");
  const status = str(formData, "status");
  if (!id || !["pending", "paid"].includes(status)) return;
  const supabase = await createServerSupabase();
  await supabase
    .from("payroll_records")
    .update({ status, paid_on: status === "paid" ? new Date().toISOString().slice(0, 10) : null })
    .eq("id", id);
  revalidatePath("/finance/payroll");
}

export async function deletePayroll(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const id = str(formData, "id");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("payroll_records").delete().eq("id", id);
  revalidatePath("/finance/payroll");
}
