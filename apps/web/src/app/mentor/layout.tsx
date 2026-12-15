import { RoleLayout } from "@/components/layout/role-layout";

export default function Layout({ children }: LayoutProps<"/mentor">) {
  return <RoleLayout role="mentor" allow={"mentor"}>{children}</RoleLayout>;
}
