import { PageTitle, Card, Badge, BackLink, btnPrimary, btnGhost } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import ChangePasswordForm from "./ChangePasswordForm";
import { setTwoFactor } from "./actions";

export const dynamic = "force-dynamic";

/**
 * Security Settings (DataBrandix Settings — Profile Settings / Security
 * Settings). Profile data already exists in `profiles` / Supabase Auth,
 * so this page is built on real fields:
 * - Change password: the existing Supabase Auth updateUser flow (same as
 *   the forgot-password reset), with the current password verified first.
 * - Two-factor: reads/writes profiles.two_factor_enabled — the same column
 *   the profile page shows. It records a preference only; the login flow
 *   has no 2FA verification step, and none is invented here.
 * - Recovery code: read-only status from profiles.recovery_code_hash.
 *   Recovery codes can only be changed by Super Admin (profiles trigger
 *   in schema.sql), so this page does not offer to create or change one.
 */
export default async function SecuritySettingsPage() {
  const session = await requireUser();
  const p = session.profile!;
  const twoFactorOn = p.two_factor_enabled;
  const hasRecoveryCode = !!p.recovery_code_hash;

  return (
    <div className="space-y-4">
      <BackLink href="/profile" label="My Profile" />
      <PageTitle title="Security Settings" subtitle={p.email} />

      <Card>
        <h2 className="font-bold">Change password</h2>
        <p className="mt-1 text-sm text-slate-500">
          Change the password you use to log in to the Admission Desk.
        </p>
        <div className="mt-4">
          <ChangePasswordForm />
        </div>
      </Card>

      <Card>
        <h2 className="font-bold">Two-factor authentication (2FA)</h2>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
          Status:
          <Badge tone={twoFactorOn ? "green" : "slate"}>{twoFactorOn ? "On" : "Off"}</Badge>
        </p>
        <p className="mt-2 text-sm text-slate-500">
          This setting records your two-factor preference. Two-factor is not
          enforced by the login flow yet — turning it on does not add a second
          login step, because the app has no 2FA verification step.
        </p>
        <form action={setTwoFactor} className="mt-3">
          <input type="hidden" name="enabled" value={twoFactorOn ? "off" : "on"} />
          <button type="submit" className={twoFactorOn ? btnGhost : btnPrimary}>
            {twoFactorOn ? "Turn off two-factor" : "Turn on two-factor"}
          </button>
        </form>
      </Card>

      <Card>
        <h2 className="font-bold">Recovery code</h2>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
          Status:
          <Badge tone={hasRecoveryCode ? "green" : "amber"}>
            {hasRecoveryCode ? "Recovery code set" : "No recovery code set"}
          </Badge>
        </p>
        <p className="mt-2 text-sm text-slate-500">
          Recovery codes are managed by the Super Admin. If no recovery code
          is set, ask the Super Admin to set one for your account.
        </p>
      </Card>

      <Card>
        <h2 className="font-bold">Signed-in account</h2>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <div><dt className="text-slate-500">Name</dt><dd className="font-semibold">{p.full_name}</dd></div>
          <div><dt className="text-slate-500">Email</dt><dd className="font-semibold">{p.email}</dd></div>
          <div><dt className="text-slate-500">Role</dt><dd className="font-semibold">{p.role}</dd></div>
          <div><dt className="text-slate-500">Mobile</dt><dd className="font-semibold">{p.mobile}</dd></div>
        </dl>
      </Card>
    </div>
  );
}
