import { RoleLayout } from "@/components/layout/role-layout";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <RoleLayout role="helpdesk" allow={["helpdesk", "admin"]}>{children}</RoleLayout>;
}
