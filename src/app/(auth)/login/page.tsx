import LoginForm from "../LoginForm";

export const dynamic = "force-dynamic";

const URL_ERRORS: Record<string, string> = {
  "not-approved":
    "Your registration has not been approved yet. You will be able to log in once a Super Admin or Coordinator approves it.",
  profile: "Profile not found — please contact the Coordinator.",
  "reset-link":
    "The password reset link has expired or is invalid — please request a new link.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;

  return (
    <LoginForm urlError={params.error ? URL_ERRORS[params.error] : undefined} />
  );
}
