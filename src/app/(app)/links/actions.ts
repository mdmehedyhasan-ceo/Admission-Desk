"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";

/** visible_to: 'everyone' = shared link, 'only_me' = personal link. */
const VISIBILITY = ["everyone", "only_me"] as const;

function revalidateLinks() {
  revalidatePath("/links");
  revalidatePath("/links/mine");
}

function normaliseUrl(raw: string): string | null {
  const url = raw.trim();
  if (!/^https?:\/\//i.test(url)) return null;
  return url;
}

export async function createLink(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const title = String(formData.get("title") ?? "").trim();
  const url = normaliseUrl(String(formData.get("url") ?? ""));
  const visibleTo = String(formData.get("visible_to") ?? "only_me");
  if (!title || !url) return;
  if (!VISIBILITY.includes(visibleTo as (typeof VISIBILITY)[number])) return;

  const supabase = await createServerSupabase();
  await supabase.from("external_links").insert({
    title,
    url,
    visible_to: visibleTo,
    created_by: session.authId,
  });
  revalidateLinks();
}

export async function updateLink(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const id = String(formData.get("id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const url = normaliseUrl(String(formData.get("url") ?? ""));
  const visibleTo = String(formData.get("visible_to") ?? "only_me");
  if (!id || !title || !url) return;
  if (!VISIBILITY.includes(visibleTo as (typeof VISIBILITY)[number])) return;

  const supabase = await createServerSupabase();
  // RLS allows the update only for the row owner or Super Admin.
  await supabase
    .from("external_links")
    .update({ title, url, visible_to: visibleTo })
    .eq("id", id);
  revalidateLinks();
}

export async function deleteLink(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const supabase = await createServerSupabase();
  // RLS allows the delete only for the row owner or Super Admin.
  await supabase.from("external_links").delete().eq("id", id);
  revalidateLinks();
}
