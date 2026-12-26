import { redirect } from "next/navigation";

/**
 * The old desk page is superseded by "My Dashboard" (/home).
 * Kept as a redirect so the /desk route does not 404.
 */
export default function DeskPage() {
  redirect("/home");
}
