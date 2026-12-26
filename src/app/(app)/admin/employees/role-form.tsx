"use client";

import { useActionState } from "react";
import { setEmployeeRoleFromForm, type SetRoleResult } from "./actions";

export interface RoleOption {
  value: string;
  label: string;
}

/**
 * Role dropdown for one employee row. Submits immediately when the
 * selection changes and shows the result inline (no page navigation).
 */
export default function RoleForm({
  employeeId,
  employeeName,
  currentValue,
  options,
}: {
  employeeId: string;
  employeeName: string;
  currentValue: string;
  options: RoleOption[];
}) {
  const [state, formAction] = useActionState<SetRoleResult | null, FormData>(
    setEmployeeRoleFromForm,
    null
  );

  return (
    <form action={formAction} className="flex flex-col gap-1">
      <input type="hidden" name="employeeId" value={employeeId} />
      <select
        name="role"
        defaultValue={currentValue}
        aria-label={`Role for ${employeeName}`}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="rounded-lg border border-slate-300 px-2 py-1.5 bg-white text-[13px] focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {state && !state.ok && (
        <span className="text-xs text-red-600">{state.error ?? "Could not change the role."}</span>
      )}
      {state?.ok && <span className="text-xs text-green-600">Saved</span>}
    </form>
  );
}
