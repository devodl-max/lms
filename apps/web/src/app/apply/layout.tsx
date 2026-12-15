import { notFound } from "next/navigation";
import { admissionsEnabled } from "@/lib/features";

/** Admission module (archived): admissions run on the separate SSU admissions portal. See lib/features.ts. */
export default function ApplyLayout({ children }: { children: React.ReactNode }) {
  if (!admissionsEnabled()) notFound();
  return children;
}
