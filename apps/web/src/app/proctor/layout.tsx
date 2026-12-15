import { RoleLayout } from "@/components/layout/role-layout";

export default function Layout({ children }: LayoutProps<"/proctor">) {
  return <RoleLayout role="proctor" allow={"proctor"}>{children}</RoleLayout>;
}
