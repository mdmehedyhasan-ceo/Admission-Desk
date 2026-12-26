import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/constants";
import { PageTitle, Card } from "@/components/ui";
import { btnPrimary } from "@/components/ui";

export const dynamic = "force-dynamic";

/**
 * Shown when a logged-in user tries to open a section their role does not
 * include (see requirePermission in src/lib/roles.ts and the /admin guard
 * in src/middleware.ts). Honest and plain — no technical detail.
 */
export default async function AccessDeniedPage() {
  const session = await getSessionUser();
  const roleLabel = session?.profile
    ? (ROLE_LABELS[session.profile.role] ?? session.profile.role)
    : null;

  return (
    <div className="space-y-4">
      <PageTitle title="Access Denied" subtitle="This section is not available to you." />
      <Card>
        <p className="text-sm text-slate-700">You do not have access to this section.</p>
        <p className="text-sm text-slate-500 mt-2">
          {roleLabel
            ? `Your role (${roleLabel}) does not include this module. If you need access, please ask the Super Admin.`
            : "Your role does not include this module. If you need access, please ask the Super Admin."}
        </p>
        <Link href="/home" className={`${btnPrimary} mt-4`}>
          Back to Dashboard
        </Link>
      </Card>
    </div>
  );
}
