import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/supabase/server";
import { ROLE_HOME } from "@/lib/utils";

/** Role router: sends a signed-in user to the right workspace. Multi-role users land on the highest-privilege one. */
export default async function MePage({ searchParams }: PageProps<"/me">) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const sp = await searchParams;
  const order = ["super_admin", "admin", "faculty", "mentor", "evaluator", "proctor", "helpdesk", "student", "applicant"] as const;
  const primary = order.find((r) => user.roles.includes(r)) ?? "applicant";
  const staff = ["super_admin", "admin", "faculty", "mentor", "evaluator", "proctor", "helpdesk"].includes(primary);
  if (staff && !user.mfa_enrolled && !sp.skipmfa) redirect("/me/security?enrol=1");
  redirect(ROLE_HOME[primary] ?? "/me/profile");
}
