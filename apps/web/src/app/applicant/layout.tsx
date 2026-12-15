import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { admissionsEnabled } from "@/lib/features";
import { PublicShell } from "@/components/layout/public-shell";

/** Minimal applicant portal shell: public header/footer + sign-out. */
export default async function ApplicantLayout({ children }: LayoutProps<"/applicant">) {
  if (!admissionsEnabled()) notFound();
  const user = await requireUser();
  return <PublicShell user={{ name: user.full_name, email: user.email }}>{children}</PublicShell>;
}
