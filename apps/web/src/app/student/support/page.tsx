import { redirect } from "next/navigation";

/** Support moved into Helpcenter and Support (same login, own tickets only). */
export default function SupportPage() {
  redirect("/helpcenter?tab=tickets");
}
