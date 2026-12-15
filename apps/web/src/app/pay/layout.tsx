import { notFound } from "next/navigation";
import { admissionsEnabled } from "@/lib/features";

/** Admission fee checkout (archived with the admission module). Learner fees are paid from /student/fees. */
export default function PayLayout({ children }: { children: React.ReactNode }) {
  if (!admissionsEnabled()) notFound();
  return children;
}
