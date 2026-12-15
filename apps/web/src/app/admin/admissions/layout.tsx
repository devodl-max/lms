import { notFound } from "next/navigation";
import { admissionsEnabled } from "@/lib/features";

/** Admission queue (archived): applications are processed on the separate SSU admissions portal. */
export default function AdmissionsLayout({ children }: { children: React.ReactNode }) {
  if (!admissionsEnabled()) notFound();
  return children;
}
