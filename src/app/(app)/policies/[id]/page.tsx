import { notFound } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, BackLink } from "@/components/ui";
import { formatDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function PolicyDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireUser();
  const { id } = await params;
  const supabase = await createServerSupabase();

  const { data: policy } = await supabase
    .from("policies")
    .select("*")
    .eq("id", id)
    .single();
  if (!policy) notFound();

  return (
    <div className="space-y-4">
      <BackLink href="/policies" label="Policy Center" />
      <PageTitle title={policy.title} subtitle={`Department: ${policy.departments} • ${formatDateTime(policy.published_at)}`} />
      <Card>
        <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{policy.body || "No content yet."}</p>
      </Card>
    </div>
  );
}
