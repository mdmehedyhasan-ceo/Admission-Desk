import type { SupabaseClient } from "@supabase/supabase-js";

/** Biometric command types (moved here from actions.ts: "use server" files may only export async functions). */
export const COMMAND_TYPES = ["QUERYUSER", "DELETEUSER", "CREATEUSER", "CLEARUSER", "REBOOT"] as const;

/** One employee option for the name/code pickers on the HR + Biometric pages. */
export type EmployeeOption = {
  name: string;
  code: string;
  status: string;
};

/**
 * Employee directory options, normalised from either the directory or the
 * fallback — same pattern as /hr/employees. The employees-directory
 * migration is proposal-only and may not have run yet, so a failed
 * directory query falls back to registered profiles. No rows are faked.
 */
export async function getEmployeeOptions(
  supabase: SupabaseClient
): Promise<{ options: EmployeeOption[]; directoryReady: boolean }> {
  const { data: directoryRows, error: directoryError } = await supabase
    .from("employees")
    .select("employee_code, full_name, status")
    .order("full_name", { ascending: true })
    .limit(200);

  if (!directoryError && directoryRows) {
    return {
      directoryReady: true,
      options: directoryRows.map((e) => ({
        name: e.full_name as string,
        code: (e.employee_code as string | null) ?? "",
        status: (e.status as string | null) ?? "Active",
      })),
    };
  }

  const { data: profileRows } = await supabase
    .from("profiles")
    .select("id, full_name, employee_code")
    .order("full_name", { ascending: true })
    .limit(200);
  return {
    directoryReady: false,
    options: (profileRows ?? []).map((e) => ({
      name: (e.full_name as string | null) ?? "",
      code: (e.employee_code as string | null) ?? (e.id as string).slice(0, 8).toUpperCase(),
      status: "Active",
    })),
  };
}

/** Split a "Name | CODE" select value back into name + code. */
export function splitEmployeeValue(value: string): { name: string; code: string } {
  const [name = "", code = ""] = value.split(" | ");
  return { name: name.trim(), code: code.trim() };
}

/** Format a date/time for display (Asia/Dhaka, as used across the app). */
export function fmtDateTime(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export function fmtDate(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
