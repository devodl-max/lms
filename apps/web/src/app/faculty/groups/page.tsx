import type { Metadata } from "next";
import Link from "next/link";
import { Users } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/ui/blocks";
import { Badge } from "@/components/ui/badge";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Groups" };
export const dynamic = "force-dynamic";

/** Groups this faculty member belongs to (batch, tutorial, project groups), where they chat with learners. */
export default async function FacultyGroupsPage() {
  const user = await requireRole(["faculty", "admin", "super_admin"]);
  const admin = createAdminClient();
  const { data: mine } = await admin.from("group_members").select("group_id").eq("user_id", user.id);
  const ids = (mine ?? []).map((m) => m.group_id);
  const [{ data: groups }, { data: counts }] = await Promise.all([
    ids.length ? admin.from("groups").select("id, name, type, created_at").in("id", ids).order("name") : Promise.resolve({ data: [] as never[] }),
    ids.length ? admin.from("group_members").select("group_id").in("group_id", ids) : Promise.resolve({ data: [] as never[] }),
  ]);
  const size = new Map<string, number>();
  for (const c of counts ?? []) size.set(c.group_id, (size.get(c.group_id) ?? 0) + 1);
  return (
    <div>
      <PageHeader title="Groups" subtitle="Groups you are a member of. Chat with learners and follow the group wiki." icon={Users} crumbs={[{ label: "Faculty", href: "/faculty" }, { label: "Groups" }]} />
      {!(groups ?? []).length ? <EmptyState icon={Users} title="You are not in any group" description="The OL Cell adds faculty to batch and tutorial groups from Admin → Batches." /> : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="faculty-groups">
          {(groups ?? []).map((g) => (
            <li key={g.id}><Link href={`/faculty/groups/${g.id}`} className="block rounded-2xl border bg-card p-4 hover:border-primary">
              <div className="font-semibold">{g.name}</div>
              <div className="mt-1 flex gap-2 text-xs text-muted-foreground"><Badge variant="secondary">{g.type}</Badge> {size.get(g.id) ?? 0} members</div>
            </Link></li>
          ))}
        </ul>
      )}
    </div>
  );
}
