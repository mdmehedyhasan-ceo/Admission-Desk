import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SessionUser } from "./auth";
import { isMissingColumnError } from "./lead-owner";

/**
 * Shared Activity Log helper (2026-12-28).
 *
 * Plain module — NOT "use server" — so it can be imported from server
 * actions (same pattern as src/lib/lead-owner.ts: pure, takes the
 * caller's `supabase` client + ids as arguments). Nothing here is ever
 * called from the browser: getRequestContext() reads next/headers.
 *
 * RULE: logging must NEVER throw and must NEVER block the caller's
 * action. logActivity() wraps everything in try/catch and swallows
 * errors silently — a failed log insert (including the table not
 * existing yet, because migration 20261228-activity-log.sql is
 * proposal-only and NOT run) must not fail a lead save, a contact log
 * or any other action. Callers do NOT await a result and do NOT check
 * one; there is nothing to check — the function always resolves.
 *
 * Display: timestamps are stored as timestamptz (created_at, default
 * now()) and must be rendered in Asia/Dhaka with the helpers in
 * src/components/desk/deskShared.ts (DHAKA_TZ, dhakaParts, fmtDMY, …).
 * Do NOT format them with server-local time — Vercel runs UTC, 6h
 * behind Dhaka.
 */

/** Panel / option the action happened in (display names). */
export const PANELS = {
  leads: "Leads",
  log_contact: "Log Contact",
  tl_desk: "TL Desk",
  admissions: "Admissions",
  visits: "Visits",
  handovers: "Handovers",
  seats: "Seat Bookings",
  distribution: "Lead Distribution",
  bad_contacts: "Bad Contacts",
  import: "CSV Import",
  panel: "User Panel",
  admin_employees: "Employees",
  admin_roles: "Roles & Access",
  fee_settings: "Fee Settings",
  settings: "Settings",
  auth: "Authentication",
  monitor: "Monitor Center",
  reports: "Reports",
  lead_admin: "Lead Admin",
  profile: "Profile",
} as const;

/**
 * A known panel display name, or any other string a caller passes.
 * Callers should use PANELS so panel names stay consistent, but an
 * unknown panel is stored verbatim rather than rejected.
 */
export type ActivityPanel = (typeof PANELS)[keyof typeof PANELS] | (string & {});

export type DeviceType = "mobile" | "desktop" | "tablet" | "unknown";

export interface ParsedDevice {
  deviceType: DeviceType;
  browser: string;
  os: string;
}

export interface RequestContext {
  ip: string;
  userAgent: string;
}

export interface LogActivityInput {
  panel: ActivityPanel;
  action: string;
  leadId?: string | null;
  leadMobile?: string;
  detail: string;
  /** Overrides the session-derived user id (rare — normally omit). */
  userId?: string | null;
  /** Overrides the session-derived display name (rare — normally omit). */
  username?: string;
  /** Overrides the session-derived role snapshot (rare — normally omit). */
  userRole?: string;
  /**
   * Prebuilt request context for callers that already read headers
   * (e.g. route handlers). When omitted, logActivity() reads the
   * headers itself via getRequestContext().
   */
  requestContext?: RequestContext;
}

/** Raw User-Agent is stored truncated — full UAs are long and unbounded. */
const MAX_USER_AGENT_LENGTH = 500;

/**
 * Read the request's IP and User-Agent from next/headers.
 *
 * IP: first entry of `x-forwarded-for` (comma-separated chain, trimmed),
 * falling back to `x-real-ip`, else ''. The header can be absent
 * entirely (e.g. a direct local call), hence the '' fallback.
 *
 * HONEST LIMIT: this is the public / network IP as seen by the server
 * — the mobile network's or the office NAT's outward address, NOT the
 * device's private (LAN / Wi-Fi) IP, which the server never sees. A
 * VPN or proxy can mask it further, so an IP here identifies a network
 * exit point, never a person or a device on its own. Never use it as
 * the sole proof of who did something; the username / user_id snapshot
 * is the identity, the IP is supporting context.
 */
export async function getRequestContext(): Promise<RequestContext> {
  try {
    const headerStore = await headers();
    const forwardedFor = headerStore.get("x-forwarded-for") ?? "";
    const firstForwarded = forwardedFor
      .split(",")
      .map((part) => part.trim())
      .find((part) => part.length > 0);
    const ip =
      firstForwarded ?? headerStore.get("x-real-ip")?.trim() ?? "";
    const userAgent = headerStore.get("user-agent") ?? "";
    return { ip, userAgent };
  } catch {
    // Called outside a request scope (or headers unavailable): the log
    // still goes through, just without network context.
    return { ip: "", userAgent: "" };
  }
}

function majorVersion(version: string | undefined): string {
  if (!version) return "";
  const major = version.split(".")[0];
  return major ? ` ${major}` : "";
}

/**
 * Hand-written User-Agent parser — no dependency added on purpose
 * (package.json has no UA-parsing library, and this is a small,
 * well-bounded job). Order matters: several UAs contain other
 * browsers' tokens (Edge and Opera both contain "Chrome", Chrome
 * contains "Safari"), so the more specific token is always checked
 * first. Anything not recognised returns 'unknown' rather than a
 * guess — a wrong browser/OS in the log is worse than a blank one.
 *
 * COVERAGE:
 *   Device — iPhone / iPod / Android Mobile / Windows Phone / "Mobile"
 *     token = mobile; iPad / "Tablet" token / Android without "Mobile"
 *     = tablet; anything else with a UA = desktop; empty UA = unknown.
 *   Browser — Edge (Edg/EdgA/EdgiOS), Opera (OPR/), Samsung Internet,
 *     Firefox (incl. FxiOS), Chrome (incl. CriOS), Safari, Facebook /
 *     Instagram in-app browsers, Android WebView ("wv").
 *   OS — Windows (NT 10.0 / 6.3 / 6.2 / 6.1 mapped), macOS, iOS,
 *     Android, Linux, ChromeOS, Windows Phone.
 *
 * STATED LIMITS:
 *   * Windows 10 vs 11: user agents stopped reporting the difference
 *     — both send "Windows NT 10.0" in most cases — so both are
 *     reported as "Windows 10/11". The exact version needs client
 *     hints (Sec-CH-UA-Platform-Version), which are NOT read here.
 *   * iPadOS 13+ in desktop mode sends a Macintosh UA with no "iPad"
 *     token, so such an iPad is read as a macOS desktop — there is no
 *     reliable way to tell it apart from the UA string alone.
 *   * macOS 11+ freezes its UA at "Mac OS X 10_15_7" for privacy, so
 *     the reported macOS version is often stale; the browser is still
 *     identified correctly.
 *   * In-app browsers that do not advertise themselves (no FBAV, no
 *     "wv", no app token) look like the underlying engine (usually
 *     Chrome / Safari) and are reported as such.
 *   * Versions are major-only (e.g. "Chrome 131") — enough for a log,
 *     not a fingerprint.
 */
export function parseUserAgent(ua: string): ParsedDevice {
  const raw = ua ?? "";
  const lower = raw.toLowerCase();

  if (!raw.trim()) {
    return { deviceType: "unknown", browser: "unknown", os: "unknown" };
  }

  // ---- Device ------------------------------------------------------------
  let deviceType: DeviceType = "desktop";
  const isIPad = lower.includes("ipad");
  const isAndroid = lower.includes("android");
  const isMobileToken = lower.includes("mobile") || lower.includes("mobi");
  if (
    isIPad ||
    lower.includes("tablet") ||
    (isAndroid && !isMobileToken)
  ) {
    deviceType = "tablet";
  } else if (
    lower.includes("iphone") ||
    lower.includes("ipod") ||
    lower.includes("windows phone") ||
    isMobileToken
  ) {
    deviceType = "mobile";
  }

  // ---- Browser (specific tokens first — see the comment above) -----------
  let browser = "unknown";
  const edge = raw.match(/edg(?:e|a|ios)?\/([\d.]+)/i);
  const opera = raw.match(/opr\/([\d.]+)/i);
  const samsung = raw.match(/samsungbrowser\/([\d.]+)/i);
  const firefox = raw.match(/(?:firefox|fxios)\/([\d.]+)/i);
  const chrome = raw.match(/(?:chrome|crios)\/([\d.]+)/i);
  const safariVersion = raw.match(/version\/([\d.]+).*safari/i);
  if (lower.includes("fban") || lower.includes("fbav")) {
    browser = "Facebook (in-app)";
  } else if (lower.includes("instagram")) {
    browser = "Instagram (in-app)";
  } else if (edge) {
    browser = `Edge${majorVersion(edge[1])}`;
  } else if (opera) {
    browser = `Opera${majorVersion(opera[1])}`;
  } else if (samsung) {
    browser = `Samsung Internet${majorVersion(samsung[1])}`;
  } else if (firefox) {
    browser = `Firefox${majorVersion(firefox[1])}`;
  } else if (chrome) {
    // Android WebView advertises "wv" alongside a Chrome token.
    browser = lower.includes("wv")
      ? "Android WebView"
      : `Chrome${majorVersion(chrome[1])}`;
  } else if (safariVersion) {
    browser = `Safari${majorVersion(safariVersion[1])}`;
  } else if (lower.includes("safari")) {
    browser = "Safari";
  }

  // ---- OS ----------------------------------------------------------------
  let os = "unknown";
  if (lower.includes("windows phone")) {
    os = "Windows Phone";
  } else if (lower.includes("windows nt 10.0")) {
    // Windows 10 and Windows 11 both send "Windows NT 10.0" — see the
    // limits note above. Reported as one label on purpose.
    os = "Windows 10/11";
  } else if (lower.includes("windows nt 6.3")) {
    os = "Windows 8.1";
  } else if (lower.includes("windows nt 6.2")) {
    os = "Windows 8";
  } else if (lower.includes("windows nt 6.1")) {
    os = "Windows 7";
  } else if (lower.includes("windows nt")) {
    os = "Windows";
  } else {
    const ios = raw.match(/(?:iphone os|cpu iphone os|cpu os)\s+(\d+[._]\d+(?:[._]\d+)?)/i);
    const android = raw.match(/android\s+(\d+(?:\.\d+)?)/i);
    const macos = raw.match(/mac os x\s+(\d+[._]\d+(?:[._]\d+)?)/i);
    if (ios) {
      os = `iOS ${ios[1].replace(/_/g, ".")}`;
    } else if (android) {
      os = `Android ${android[1]}`;
    } else if (lower.includes("cros")) {
      os = "ChromeOS";
    } else if (macos) {
      os = `macOS ${macos[1].replace(/_/g, ".")}`;
    } else if (lower.includes("linux")) {
      os = "Linux";
    }
  }

  return { deviceType, browser, os };
}

/**
 * Insert ONE activity_logs row. Never throws, never blocks the caller.
 *
 * Identity is snapshotted at log time: username =
 * profile?.full_name ?? email ?? 'Unknown', userRole =
 * profile?.role ?? ''. A row therefore still reads correctly if the
 * profile is later renamed or the role changes, and a session without
 * a profile still logs under the email (or 'Unknown').
 *
 * If the table does not exist yet (migration 20261228-activity-log.sql
 * is proposal-only, NOT run), the insert fails with 42P01 / PGRST204
 * and this returns silently — the caller's action is unaffected.
 */
export async function logActivity(
  supabase: SupabaseClient,
  session: SessionUser | null,
  input: LogActivityInput
): Promise<void> {
  try {
    if (!supabase || !input || !input.panel || !input.action) return;

    const context =
      input.requestContext ?? (await getRequestContext());
    const parsed = parseUserAgent(context.userAgent);

    const userId = input.userId ?? session?.authId ?? null;
    const username =
      input.username ??
      session?.profile?.full_name ??
      session?.email ??
      "Unknown";
    const userRole = input.userRole ?? session?.profile?.role ?? "";

    const { error } = await supabase.from("activity_logs").insert({
      user_id: userId,
      username,
      user_role: userRole,
      ip_address: context.ip,
      user_agent: context.userAgent.slice(0, MAX_USER_AGENT_LENGTH),
      device_type: parsed.deviceType,
      browser: parsed.browser,
      os: parsed.os,
      panel: input.panel,
      action: input.action,
      lead_id: input.leadId ?? null,
      lead_mobile: input.leadMobile ?? "",
      detail: input.detail,
    });

    // A missing table/column (migration not run yet) is an expected,
    // silent no-op. Any other insert failure is swallowed too — the
    // log must never fail the action it wraps.
    if (error && !isMissingColumnError(error)) {
      return;
    }
  } catch {
    // Never throw: logging is best-effort by design.
    return;
  }
}

/* ---------------------------------------------------------------------------
 * Tiny self-test for parseUserAgent (not a test runner — run it in a
 * console / REPL and eyeball the `pass` column). Kept here so the
 * parser's coverage is checkable without adding a test framework.
 * ------------------------------------------------------------------------ */

export interface ParseUserAgentSelfTestCase {
  label: string;
  ua: string;
  expected: ParsedDevice;
}

export const PARSE_USER_AGENT_SELF_TESTS: ParseUserAgentSelfTestCase[] = [
  {
    label: "Desktop Chrome on Windows",
    ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    expected: { deviceType: "desktop", browser: "Chrome 131", os: "Windows 10/11" },
  },
  {
    label: "iPhone Safari",
    ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1",
    expected: { deviceType: "mobile", browser: "Safari 17", os: "iOS 17.2" },
  },
  {
    label: "Android Chrome mobile",
    ua: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    expected: { deviceType: "mobile", browser: "Chrome 131", os: "Android 14" },
  },
  {
    label: "iPad Safari",
    ua: "Mozilla/5.0 (iPad; CPU OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1",
    expected: { deviceType: "tablet", browser: "Safari 17", os: "iOS 17.2" },
  },
  {
    label: "Samsung Internet on Android tablet",
    ua: "Mozilla/5.0 (Linux; Android 13; SM-T870) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Safari/537.36",
    expected: { deviceType: "tablet", browser: "Samsung Internet 23", os: "Android 13" },
  },
  {
    label: "Empty UA",
    ua: "",
    expected: { deviceType: "unknown", browser: "unknown", os: "unknown" },
  },
];

export function runParseUserAgentSelfTest(): Array<{
  label: string;
  expected: ParsedDevice;
  actual: ParsedDevice;
  pass: boolean;
}> {
  return PARSE_USER_AGENT_SELF_TESTS.map(({ label, ua, expected }) => {
    const actual = parseUserAgent(ua);
    return {
      label,
      expected,
      actual,
      pass:
        actual.deviceType === expected.deviceType &&
        actual.browser === expected.browser &&
        actual.os === expected.os,
    };
  });
}
