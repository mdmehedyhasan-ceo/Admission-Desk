import { notFound } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { PageTitle, Card, BackLink } from "@/components/ui";
import { formatDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function KbArticlePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireUser();
  const { id } = await params;
  const supabase = await createServerSupabase();

  const { data: article } = await supabase
    .from("kb_articles")
    .select("*")
    .eq("id", id)
    .single();
  if (!article) notFound();

  return (
    <div className="space-y-4">
      <BackLink href="/work/knowledge" label="Knowledge Base" />
      <PageTitle
        title={article.title}
        subtitle={`${article.category_name} • ${formatDateTime(article.created_at)}`}
      />
      <Card>
        <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{article.body}</p>
      </Card>
    </div>
  );
}
