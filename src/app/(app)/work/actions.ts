"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";

function isCoordinator(session: Awaited<ReturnType<typeof requireUser>>) {
  return session.profile?.role === "super_admin" || session.profile?.role === "coordinator";
}

export async function createProject(formData: FormData) {
  const session = await requireUser();
  if (!isCoordinator(session)) return;
  const name = String(formData.get("name") ?? "").trim();
  const department = String(formData.get("department") ?? "SU Admission");
  const category = String(formData.get("category") ?? "").trim();
  const priority = String(formData.get("priority") ?? "medium");
  const deadline = String(formData.get("deadline") ?? "") || null;
  if (!name) return;
  const supabase = await createServerSupabase();
  const code = "AD-" + Math.random().toString(36).slice(2, 7).toUpperCase();
  await supabase.from("projects").insert({
    code,
    name,
    department,
    category,
    status: "in_progress",
    priority,
    progress: 0,
    deadline,
  });
  revalidatePath("/work/projects");
}

export async function createTask(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const title = String(formData.get("title") ?? "").trim();
  const projectId = String(formData.get("project_id") ?? "") || null;
  const assigneeId = String(formData.get("assigned_to") ?? "") || null;
  const priority = String(formData.get("priority") ?? "medium");
  const dueDate = String(formData.get("due_date") ?? "") || null;
  const est = Number(formData.get("estimated_hours") ?? 0) || null;
  if (!title) return;
  const supabase = await createServerSupabase();

  let projectName = "";
  if (projectId) {
    const { data: p } = await supabase.from("projects").select("name").eq("id", projectId).single();
    projectName = p?.name ?? "";
  }
  let assigneeName = "";
  if (assigneeId) {
    const { data: o } = await supabase.from("profiles_public").select("full_name").eq("id", assigneeId).single();
    assigneeName = o?.full_name ?? "";
  }
  const code = "T-" + Math.random().toString(36).slice(2, 7).toUpperCase();
  await supabase.from("tasks").insert({
    code,
    title,
    project_id: projectId,
    project_name: projectName,
    assigned_to: assigneeId,
    assigned_to_name: assigneeName,
    assigned_by: session.profile?.full_name ?? "",
    status: "todo",
    priority,
    due_date: dueDate,
    estimated_hours: est,
    hours_logged: 0,
  });
  revalidatePath("/work/tasks");
}

export async function updateTaskStatus(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !["todo", "in_progress", "review", "completed"].includes(status)) return;
  const supabase = await createServerSupabase();
  await supabase.from("tasks").update({ status }).eq("id", id);
  revalidatePath("/work/tasks");
}

export async function logTime(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const taskId = String(formData.get("task_id") ?? "") || null;
  const taskTitle = String(formData.get("task_title") ?? "").trim();
  const projectName = String(formData.get("project_name") ?? "").trim();
  const startAt = String(formData.get("start_at") ?? "");
  const endAt = String(formData.get("end_at") ?? "") || null;
  if (!startAt) return;
  const hours = endAt
    ? Math.max(0, (new Date(endAt).getTime() - new Date(startAt).getTime()) / 3600000)
    : null;
  const supabase = await createServerSupabase();
  await supabase.from("timelogs").insert({
    user_id: session.authId,
    user_name: session.profile?.full_name ?? "",
    task_id: taskId,
    task_title: taskTitle,
    project_name: projectName,
    start_at: startAt,
    end_at: endAt,
    hours: hours !== null ? Math.round(hours * 100) / 100 : null,
  });
  if (taskId && hours !== null) {
    const { data: task } = await supabase.from("tasks").select("hours_logged").eq("id", taskId).single();
    await supabase
      .from("tasks")
      .update({ hours_logged: (task?.hours_logged ?? 0) + Math.round(hours * 100) / 100 })
      .eq("id", taskId);
  }
  revalidatePath("/work/timesheet");
}

export async function createTicket(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const priority = String(formData.get("priority") ?? "medium");
  const channel = String(formData.get("channel") ?? "").trim();
  const type = String(formData.get("type") ?? "").trim();
  if (!title) return;
  const supabase = await createServerSupabase();
  await supabase.from("tickets").insert({
    title,
    description,
    status: "open",
    priority,
    channel,
    type,
    assigned_to: "",
  });
  revalidatePath("/work/tickets");
}

export async function updateTicketStatus(formData: FormData) {
  const session = await requireUser();
  if (!isCoordinator(session)) return;
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !["open", "pending", "resolved", "closed"].includes(status)) return;
  const supabase = await createServerSupabase();
  await supabase.from("tickets").update({ status }).eq("id", id);
  revalidatePath("/work/tickets");
}

export async function createEvent(formData: FormData) {
  const session = await requireUser();
  if (!isCoordinator(session)) return;
  const title = String(formData.get("title") ?? "").trim();
  const eventDate = String(formData.get("event_date") ?? "");
  const startTime = String(formData.get("start_time") ?? "") || null;
  const endTime = String(formData.get("end_time") ?? "") || null;
  const location = String(formData.get("location") ?? "").trim();
  if (!title || !eventDate) return;
  const supabase = await createServerSupabase();
  await supabase.from("events").insert({
    title,
    event_date: eventDate,
    start_time: startTime,
    end_time: endTime,
    location,
    status: "upcoming",
  });
  revalidatePath("/work/events");
}

export async function createNotice(formData: FormData) {
  const session = await requireUser();
  if (!isCoordinator(session)) return;
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  const category = String(formData.get("category") ?? "General");
  const isUrgent = formData.get("is_urgent") === "on";
  if (!title) return;
  const supabase = await createServerSupabase();
  await supabase.from("notices").insert({
    title,
    body,
    category,
    is_urgent: isUrgent,
  });
  revalidatePath("/work/notices");
}

export async function createKbArticle(formData: FormData) {
  const session = await requireUser();
  if (!isCoordinator(session)) return;
  const categoryId = String(formData.get("category_id") ?? "");
  const categoryName = String(formData.get("category_name") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  if (!title || !body) return;
  const supabase = await createServerSupabase();
  let catId = categoryId;
  let catName = categoryName;
  if (catId) {
    const { data: cat } = await supabase.from("kb_categories").select("name").eq("id", catId).single();
    catName = cat?.name ?? catName;
  } else if (catName) {
    const { data: cat } = await supabase
      .from("kb_categories")
      .insert({ name: catName })
      .select("id")
      .single();
    catId = cat?.id ?? "";
  }
  if (!catId) return;
  await supabase.from("kb_articles").insert({
    category_id: catId,
    category_name: catName,
    title,
    body,
  });
  revalidatePath("/work/knowledge");
}
