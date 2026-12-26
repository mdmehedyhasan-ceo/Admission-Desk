/** Shared deal types + stage list for the P2 (Deals & reporting) pages. */

export interface DealRow {
  id: string;
  name: string;
  lead_id: string | null;
  lead_name: string;
  contact_name: string;
  email: string;
  mobile: string;
  value: number;
  close_date: string | null;
  next_followup_at: string | null;
  agent_id: string | null;
  agent_name: string;
  watcher_id: string | null;
  watcher_name: string;
  stage: string;
  pipeline: string;
  category: string;
  product: string;
  created_at: string;
}

export interface DealStageRow {
  id: string;
  name: string;
  pipeline: string;
  stage_order: number;
  colour: string;
}

/** The seven DataBrandix pipeline stages, in kanban order. */
export const DEAL_STAGES: { name: string; colour: string }[] = [
  { name: "Lead Generated", colour: "#2563EB" },
  { name: "Call Touch", colour: "#D97706" },
  { name: "Initial Contact", colour: "#0891B2" },
  { name: "Schedule Appointment", colour: "#7C3AED" },
  { name: "Proposal Sent", colour: "#0D9488" },
  { name: "Win", colour: "#16A34A" },
  { name: "Lost", colour: "#DC2626" },
];

export const DEAL_STAGE_NAMES = DEAL_STAGES.map((s) => s.name);

export const DEAL_STAGE_COLOURS: Record<string, string> = Object.fromEntries(
  DEAL_STAGES.map((s) => [s.name, s.colour]),
);

/** Soft pill tone per deal stage (ui.tsx Pill tones). */
export const DEAL_STAGE_TONES: Record<
  string,
  "slate" | "blue" | "amber" | "green" | "red" | "teal" | "purple"
> = {
  "Lead Generated": "blue",
  "Call Touch": "amber",
  "Initial Contact": "teal",
  "Schedule Appointment": "purple",
  "Proposal Sent": "blue",
  Win: "green",
  Lost: "red",
};

export const PIPELINES = [
  { value: "sales", label: "Sales Pipeline" },
  { value: "call", label: "Call Recive" },
] as const;

export const CATEGORIES = [
  { value: "undergrad", label: "Undergrad" },
  { value: "postgraduate", label: "Postgraduate" },
] as const;

export function pipelineLabel(value: string): string {
  return PIPELINES.find((p) => p.value === value)?.label ?? value;
}

export function categoryLabel(value: string): string {
  return CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

/** Escape % _ \ so a user search term is a literal ilike match. */
export function escapeLike(input: string): string {
  return input.replace(/[%_\\]/g, (m) => `\\${m}`);
}
