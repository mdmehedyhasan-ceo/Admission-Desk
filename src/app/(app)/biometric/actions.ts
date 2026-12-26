"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { COMMAND_TYPES } from "./employee-options";

function isSuperAdmin(session: Awaited<ReturnType<typeof requireUser>>): boolean {
  return session.profile?.role === "super_admin";
}

function revalidateBiometric() {
  revalidatePath("/biometric");
  revalidatePath("/biometric/devices");
  revalidatePath("/biometric/logs");
  revalidatePath("/biometric/mapping");
  revalidatePath("/biometric/commands");
}

// ---------------------------------------------------------------------------
// Devices
// ---------------------------------------------------------------------------

export async function addDevice(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const deviceName = String(formData.get("device_name") ?? "").trim();
  const serialNumber = String(formData.get("serial_number") ?? "").trim();
  const deviceIp = String(formData.get("device_ip") ?? "").trim() || null;
  if (!deviceName || !serialNumber) return;
  const supabase = await createServerSupabase();
  await supabase.from("biometric_devices").insert({
    device_name: deviceName,
    serial_number: serialNumber,
    device_ip: deviceIp,
    status: "offline",
  });
  revalidateBiometric();
}

export async function deleteDevice(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("biometric_devices").delete().eq("id", id);
  revalidateBiometric();
}

export async function saveGuardSettings(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const guardOn = formData.get("duplicate_punch_guard") === "on";
  const minutes = Math.max(1, Math.min(60, Number(formData.get("guard_window_minutes") ?? 10) || 10));
  const supabase = await createServerSupabase();
  await supabase.from("biometric_settings").upsert(
    { id: "default", duplicate_punch_guard: guardOn, guard_window_minutes: minutes },
    { onConflict: "id" }
  );
  revalidateBiometric();
}

/**
 * Queue a CREATEUSER command for every configured mapping on every online
 * device. Records only — nothing is actually sent to a device, because no
 * device sync is connected. Commands stay Pending until a sync is built.
 */
export async function pushEmployeesToDevices() {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const supabase = await createServerSupabase();
  const { data: devices } = await supabase
    .from("biometric_devices")
    .select("id, device_name")
    .eq("status", "online");
  const { data: mappings } = await supabase
    .from("biometric_mappings")
    .select("employee_name, employee_code")
    .eq("status", "configured");
  if (!devices?.length || !mappings?.length) return;
  const { data: existing } = await supabase
    .from("biometric_commands")
    .select("employee_code, device_id")
    .eq("command_type", "CREATEUSER")
    .eq("status", "pending");
  const seen = new Set((existing ?? []).map((c) => `${c.employee_code ?? ""}::${c.device_id}`));
  const rows = [];
  for (const d of devices) {
    for (const m of mappings) {
      const key = `${m.employee_code ?? ""}::${d.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({
        employee_name: m.employee_name,
        employee_code: m.employee_code,
        device_id: d.id,
        device_name: d.device_name,
        command_type: "CREATEUSER",
        status: "pending",
      });
    }
  }
  if (rows.length) await supabase.from("biometric_commands").insert(rows);
  revalidateBiometric();
}

// ---------------------------------------------------------------------------
// Attendance logs (manual punch records)
// ---------------------------------------------------------------------------

export async function addLog(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const employeeName = String(formData.get("employee_name") ?? "").trim();
  const employeeCode = String(formData.get("employee_code") ?? "").trim() || null;
  const deviceId = String(formData.get("device_id") ?? "") || null;
  const status = String(formData.get("status") ?? "clock-in");
  const punchedAt = String(formData.get("punched_at") ?? "").trim() || new Date().toISOString();
  if (!employeeName || !["clock-in", "clock-out"].includes(status)) return;
  const supabase = await createServerSupabase();
  let deviceName = "";
  if (deviceId) {
    const { data: device } = await supabase
      .from("biometric_devices")
      .select("device_name")
      .eq("id", deviceId)
      .maybeSingle();
    deviceName = device?.device_name ?? "";
  }
  await supabase.from("biometric_logs").insert({
    employee_name: employeeName,
    employee_code: employeeCode,
    device_id: deviceId,
    device_name: deviceName,
    status,
    punched_at: punchedAt,
  });
  revalidateBiometric();
}

export async function deleteLog(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("biometric_logs").delete().eq("id", id);
  revalidateBiometric();
}

// ---------------------------------------------------------------------------
// Employee mapping
// ---------------------------------------------------------------------------

export async function saveMapping(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const employeeName = String(formData.get("employee_name") ?? "").trim();
  const employeeCode = String(formData.get("employee_code") ?? "").trim() || null;
  const biometricUserId = String(formData.get("biometric_user_id") ?? "").trim();
  const fingerprintRegistered = formData.get("fingerprint_registered") === "on";
  if (!employeeName) return;
  // Configured = a Biometric User ID is set AND a fingerprint is registered.
  const status = biometricUserId && fingerprintRegistered ? "configured" : "not_configured";
  const supabase = await createServerSupabase();
  if (employeeCode) {
    await supabase.from("biometric_mappings").upsert(
      {
        employee_name: employeeName,
        employee_code: employeeCode,
        biometric_user_id: biometricUserId,
        fingerprint_registered: fingerprintRegistered,
        status,
      },
      { onConflict: "employee_code" }
    );
  } else {
    const { data: existing } = await supabase
      .from("biometric_mappings")
      .select("id")
      .eq("employee_name", employeeName)
      .is("employee_code", null)
      .maybeSingle();
    if (existing) {
      await supabase
        .from("biometric_mappings")
        .update({ biometric_user_id: biometricUserId, fingerprint_registered: fingerprintRegistered, status })
        .eq("id", existing.id);
    } else {
      await supabase.from("biometric_mappings").insert({
        employee_name: employeeName,
        employee_code: null,
        biometric_user_id: biometricUserId,
        fingerprint_registered: fingerprintRegistered,
        status,
      });
    }
  }
  revalidateBiometric();
}

export async function deleteMapping(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("biometric_mappings").delete().eq("id", id);
  revalidateBiometric();
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

export async function addCommand(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const employeeName = String(formData.get("employee_name") ?? "").trim();
  const employeeCode = String(formData.get("employee_code") ?? "").trim() || null;
  const deviceId = String(formData.get("device_id") ?? "") || null;
  const commandType = String(formData.get("command_type") ?? "QUERYUSER");
  if (!employeeName || !(COMMAND_TYPES as readonly string[]).includes(commandType)) return;
  const supabase = await createServerSupabase();
  let deviceName = "";
  if (deviceId) {
    const { data: device } = await supabase
      .from("biometric_devices")
      .select("device_name")
      .eq("id", deviceId)
      .maybeSingle();
    deviceName = device?.device_name ?? "";
  }
  await supabase.from("biometric_commands").insert({
    employee_name: employeeName,
    employee_code: employeeCode,
    device_id: deviceId,
    device_name: deviceName,
    command_type: commandType,
    status: "pending",
  });
  revalidateBiometric();
}

/** Manually move a command to sent / executed / failed (no device sync exists). */
export async function updateCommandStatus(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !["sent", "executed", "failed"].includes(status)) return;
  const supabase = await createServerSupabase();
  const stamp =
    status === "sent"
      ? { sent_at: new Date().toISOString() }
      : status === "executed"
        ? { executed_at: new Date().toISOString() }
        : { failed_at: new Date().toISOString() };
  await supabase.from("biometric_commands").update({ status, ...stamp }).eq("id", id);
  revalidateBiometric();
}

export async function deleteCommand(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("biometric_commands").delete().eq("id", id);
  revalidateBiometric();
}
