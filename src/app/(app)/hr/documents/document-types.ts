/** Employee document types. Moved here from actions.ts: "use server" files may only export async functions. */
export const DOCUMENT_TYPES = [
  "NID Card",
  "Passport",
  "Appointment Letter",
  "CV / Resume",
  "Academic Certificate",
  "Experience Certificate",
  "Photo",
  "Other",
] as const;
