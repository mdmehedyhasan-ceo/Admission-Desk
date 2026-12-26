"use client";

import { useState } from "react";
import { PageHeader, Card, DataTableShell, Pill, EmptyState, btnPrimary, btnGhost } from "@/components/ui";

/**
 * Biometric Devices — DataBrandix parity layout.
 * No biometric tables exist in this CRM yet (no biometric_devices table),
 * so the list is an honest empty state. The Duplicate Punch Guard setting
 * and the configuration guide are shown exactly as in DataBrandix.
 */
export default function BiometricDevicesPage() {
  const [guardOn, setGuardOn] = useState(true);
  const [guideOpen, setGuideOpen] = useState(false);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Biometric Devices"
        breadcrumb="Biometric • Biometric Devices"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btnGhost}>Refresh</button>
            <button type="button" className={btnGhost}>Push Employees To Devices</button>
            <button type="button" className={btnPrimary}>Add Biometric Device</button>
          </div>
        }
      />

      <Card>
        <p className="text-sm text-slate-600">
          No biometric devices are connected yet. Biometric device data is not stored in this CRM —
          there is no biometric_devices table. Connect a device to start syncing attendance.
        </p>
      </Card>

      <DataTableShell>
        <table className="w-full min-w-[900px] text-left text-[13px]">
          <thead>
            <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Device Name</th>
              <th className="px-3 py-3 font-semibold">Serial Number</th>
              <th className="px-3 py-3 font-semibold">Device IP</th>
              <th className="px-3 py-3 font-semibold">Last Online</th>
              <th className="px-3 py-3 font-semibold">Status</th>
              <th className="px-3 py-3 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={6} className="px-3 py-3">
                <EmptyState text="No devices found." />
              </td>
            </tr>
          </tbody>
        </table>
      </DataTableShell>

      <Card>
        <h2 className="font-bold text-slate-900">Duplicate Punch Guard</h2>
        <p className="text-sm text-slate-500 mt-0.5">
          Ignore repeat punches within 10 minutes from the same employee on the same device.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            role="switch"
            aria-checked={guardOn}
            aria-label="Duplicate Punch Guard"
            onClick={() => setGuardOn((v) => !v)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${guardOn ? "bg-blue-600" : "bg-slate-300"}`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${guardOn ? "translate-x-6" : "translate-x-1"}`}
            />
          </button>
          <span className="text-sm font-semibold text-slate-700">{guardOn ? "ON" : "OFF"}</span>
          <span className="text-sm text-slate-500">ignore repeat punches within 10 minutes</span>
          <button type="button" className={btnPrimary}>Save</button>
        </div>
      </Card>

      <Card>
        <button
          type="button"
          onClick={() => setGuideOpen((v) => !v)}
          className="flex w-full items-center justify-between text-left"
          aria-expanded={guideOpen}
        >
          <span className="font-bold text-slate-900">Device Configuration Guide</span>
          <span className="text-slate-500">{guideOpen ? "▲" : "▼"}</span>
        </button>
        {guideOpen && (
          <div className="mt-3 space-y-2 text-sm text-slate-600">
            <p>1. Add the device with its serial number and IP address, then save it here.</p>
            <p>2. Point the device at this CRM so it can push attendance punches.</p>
            <p>3. Use &quot;Push Employees To Devices&quot; to sync employee records to the device.</p>
            <p>4. Map each employee to a biometric user ID on the Employees Mapping page.</p>
            <p>5. Attendance punches appear on the Attendance Logs page once the device is online.</p>
          </div>
        )}
      </Card>

      <p className="text-xs text-slate-500">
        Showing 0 to 0 of 0 entries. Status values in DataBrandix: Online / Offline.
      </p>
    </div>
  );
}
