import { headers } from "next/headers";
import { createServerSupabase } from "@/lib/supabase/server";
import type { SessionUser } from "@/lib/auth";
import { logActivity } from "@/lib/activity-log";

/**
 * Page-view logger (2026-12-28) — logs ONE row per top-level panel open.
 *
 * Rendered inside AppShell (the (app) layout), so it runs on every
 * authenticated app page. It is a fire-and-forget async server
 * component: it never awaits the insert, never throws, never delays
 * rendering, and renders nothing.
 *
 * Path source: `headers().get("next-url")` — the header the Next.js
 * client router sends on RSC navigation fetches (verified in
 * node_modules/next/dist/client/components/router-reducer/
 * fetch-server-response.js: the router sets the `next-url` header when
 * a nextUrl is present). KNOWN LIMIT: a full document load (first
 * visit, hard refresh, pasted link) sends NO `next-url` header, so
 * that open is not logged — there is no other server-side path source
 * without a middleware-set header, and none is set. In-app clicks
 * (the common case) are logged.
 *
 * Prefetches are skipped: the router sends `next-router-prefetch: 1`
 * for prefetch fetches, and a prefetch is not a view.
 *
 * Only EXACT top-level hrefs from the nav are logged (single-segment
 * routes with a real page). Sub-routes (/leads/[id], /admin/roles/[id],
 * /lead-admin/sources, /hr/applications, /leads/course-fee, …) never
 * match, so drilling into a record does not log a view. /hr and
 * /finance have no top-level page (only sub-routes), so they have no
 * entry here — nothing can open them.
 *
 * Volume: one row per top-level panel open — bounded by navigation
 * clicks, not by renders. A user clicking around all day generates
 * tens of rows, not thousands.
 */
const TOP_LEVEL_PANELS: Record<string, string> = {
  "/home": "My Dashboard",
  "/desk": "My Admission Desk",
  "/more": "More",
  "/calendar": "My Calendar",
  "/tl-desk": "TL Admission Desk",
  "/leads": "Leads",
  "/my-calls": "My Calls Today",
  "/bad-contacts": "Bad Contacts",
  "/support-desk": "Lead Support Desk",
  "/duty": "Officer Duty",
  "/performance": "My Performance",
  "/handovers": "Handovers",
  "/visits": "Visits",
  "/seats": "Seat Bookings",
  "/walk-in": "Walk-in Visit",
  "/walk-in-worklist": "My Walk-in Worklist",
  "/walk-in-admin": "Walk-in Admin",
  "/referrers": "Referrers",
  "/reports": "Reports",
  "/officer-performance": "Officer Performance",
  "/ad-attribution": "Ad Attribution",
  "/kpi-ratings": "KPI Ratings",
  "/kpi-incidents": "KPI Incidents",
  "/distribution": "Lead Distribution",
  "/admissions": "Admissions",
  "/lost": "All Lost",
  "/re-inquiry": "Re-inquiry Report",
  "/settings": "Settings",
  "/sms": "SMS Dashboard",
  "/sms-campaigns": "SMS Campaigns",
  "/email-campaigns": "Email Campaigns",
  "/fee-settings": "Fee Settings",
  "/import": "CSV Import",
  "/panel": "User Panel",
  "/links": "External Links",
  "/messages": "Messages",
  "/qr": "QR Code Generator",
  "/zoom": "Zoom Meeting",
  "/policy-center": "Policy Center",
  "/assets": "Assets",
  "/policies": "Policies",
  "/deals": "Deals",
  "/biometric": "Biometric",
  "/monitor": "Monitor Center",
};

/** Display names the page-view logger records — shared with the log page's filter dropdown. */
export const TOP_LEVEL_PANEL_NAMES: string[] = [
  ...new Set(Object.values(TOP_LEVEL_PANELS)),
];

export default async function ActivityViewLogger({
  session,
}: {
  session: SessionUser;
}) {
  try {
    const headerStore = await headers();
    // Prefetch fetches are not views.
    if (headerStore.get("next-router-prefetch") === "1") return null;
    const raw = headerStore.get("next-url");
    if (!raw) return null; // Full document load — no path available.
    const path = raw.split("?")[0].replace(/\/+$/, "") || "/";
    const panel = TOP_LEVEL_PANELS[path];
    if (!panel) return null; // Sub-route or unknown path — not a top-level panel.
    const supabase = await createServerSupabase();
    // Fire-and-forget: the log must never delay rendering. logActivity
    // itself never throws and silently no-ops while the activity_logs
    // table does not exist yet (migration 20261228-activity-log.sql
    // is proposal-only, NOT run).
    void logActivity(supabase, session, {
      panel,
      action: "page_view",
      detail: `Opened ${panel}.`,
    });
  } catch {
    // Never throw: a logging failure must not break the shell.
    return null;
  }
  return null;
}
