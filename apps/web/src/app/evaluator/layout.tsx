import { RoleLayout } from "@/components/layout/role-layout";

export default function Layout({ children }: LayoutProps<"/evaluator">) {
  return <RoleLayout role="evaluator" allow={"evaluator"}>{children}</RoleLayout>;
}
