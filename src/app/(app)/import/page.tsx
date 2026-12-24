import { requireRole } from "@/lib/auth";
import ImportForm from "./ImportForm";

export const dynamic = "force-dynamic";

/** CSV import is for Super Admin / Coordinator only — officers cannot import. */
export default async function ImportPage() {
  await requireRole(["super_admin", "coordinator"]);
  return <ImportForm />;
}
