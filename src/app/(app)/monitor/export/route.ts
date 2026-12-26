import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { avgScore, csvCell, formatMinutes, type MonitorScreenshot, type MonitorSnapshot } from "../monitor-lib";

/**
 * CSV export for the Monitor pages — downloads a CSV built from the LIVE
 * monitor_snapshots / monitor_screenshots tables (empty file with headers
 * only when no data exists; nothing is invented).
 * ?type=analytics — one row per employee (ranking)
 * ?type=reports&week=YYYY-MM-DD — one row per employee per day of the week
 * ?type=screenshots — one row per screenshot record
 */
export async function GET(request: Request) {
  await requireUser();
  const url = new URL(request.url);
  const type = url.searchParams.get("type") ?? "analytics";
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  const week = url.searchParams.get("week") ?? "";
  const supabase = await createServerSupabase();

  if (type === "screenshots") {
    const { data } = await supabase
      .from("monitor_screenshots")
      .select("*")
      .order("captured_at", { ascending: false })
      .limit(1000);
    const rows = (data ?? []) as MonitorScreenshot[];
    const lines = ["Employee,Email,Date,App,Category,Captured At"];
    for (const r of rows) {
      lines.push(
        [r.employee_name, r.employee_email, r.snapshot_date, r.app, r.category, r.captured_at]
          .map(csvCell)
          .join(",")
      );
    }
    return csvResponse(lines.join("\n"), "monitor-screenshots.csv");
  }

  let snapQuery = supabase
    .from("monitor_snapshots")
    .select("*")
    .order("snapshot_date", { ascending: true })
    .order("employee_name", { ascending: true })
    .limit(1000);
  if (type === "reports" && week) {
    const start = new Date(`${week}T00:00:00`);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    snapQuery = snapQuery
      .gte("snapshot_date", week)
      .lte("snapshot_date", end.toISOString().slice(0, 10));
  } else {
    if (from) snapQuery = snapQuery.gte("snapshot_date", from);
    if (to) snapQuery = snapQuery.lte("snapshot_date", to);
  }
  const { data } = await snapQuery;
  const snapshots = (data ?? []) as MonitorSnapshot[];

  if (type === "reports") {
    const lines = ["Employee,Department,Date,Productivity %,Active Time,Idle Time,Focus Time,Status"];
    for (const s of snapshots) {
      lines.push(
        [
          s.employee_name,
          s.department,
          s.snapshot_date,
          Number(s.productivity_score ?? 0).toFixed(1),
          formatMinutes(Number(s.active_minutes ?? 0)),
          formatMinutes(Number(s.idle_minutes ?? 0)),
          formatMinutes(Number(s.focus_minutes ?? 0)),
          s.status,
        ]
          .map(csvCell)
          .join(",")
      );
    }
    return csvResponse(lines.join("\n"), "monitor-reports.csv");
  }

  // analytics — one row per employee with averages over the range.
  const byEmployee = new Map<string, MonitorSnapshot[]>();
  for (const s of snapshots) {
    const rows = byEmployee.get(s.employee_name) ?? [];
    rows.push(s);
    byEmployee.set(s.employee_name, rows);
  }
  const lines = ["Employee,Department,Days,Avg Productivity %,Active Time,Online Days"];
  for (const [name, rows] of [...byEmployee.entries()].sort((a, b) => avgScore(b[1]) - avgScore(a[1]))) {
    lines.push(
      [
        name,
        rows[0].department,
        rows.length,
        avgScore(rows).toFixed(1),
        formatMinutes(rows.reduce((s, r) => s + Number(r.active_minutes ?? 0), 0)),
        rows.filter((r) => r.status === "online").length,
      ]
        .map(csvCell)
        .join(",")
    );
  }
  return csvResponse(lines.join("\n"), "monitor-analytics.csv");
}

function csvResponse(body: string, filename: string) {
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
