import { redirect } from "next/navigation";
import { Phone } from "lucide-react";
import HelpdeskPage from "@/app/helpdesk/page";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";
import { adminCtx, spStr } from "../_components/p2-lib";
import { ActionDialog } from "../_components/p2-client";
import { saveHelpdesk } from "./actions";

type Helpdesk = { email?: string; phone?: string; hours?: string; whatsapp?: string; escalation_email?: string; sla_hours?: number };

/** Admin view of the ticket queue (same queue as the helpdesk) plus the contact details shown in the Helpcenter. */
export default async function AdminSupportPage({ searchParams }: PageProps<"/admin/support">) {
  const sp = await searchParams;
  const { admin } = await adminCtx();
  const id = spStr(sp, "id") || spStr(sp, "ticket");
  if (/^[0-9a-f-]{36}$/.test(id)) redirect(`/helpcenter/${id}`);
  const { data: hd } = await admin.from("platform_settings").select("value").eq("key", "helpdesk").maybeSingle();
  const h = (hd?.value ?? {}) as Helpdesk;
  return (
    <div>
      <div className="mb-3 flex justify-end">
        <ActionDialog title="Helpdesk contacts" description="Shown in Helpcenter and Support" trigger={<Button variant="outline" size="sm"><Phone /> Helpdesk contacts</Button>} action={saveHelpdesk} submitLabel="Save">
          <Field label="Support email" required><Input type="email" name="email" defaultValue={h.email ?? "odl-support@srisriuniversity.edu.in"} required /></Field>
          <Field label="Phone" required><Input name="phone" defaultValue={h.phone ?? ""} required /></Field>
          <Field label="WhatsApp"><Input name="whatsapp" defaultValue={h.whatsapp ?? ""} /></Field>
          <Field label="Working hours" required><Input name="hours" defaultValue={h.hours ?? "Mon–Sat 9:00–18:00 IST"} required /></Field>
          <Field label="Escalation email"><Input type="email" name="escalation_email" defaultValue={h.escalation_email ?? ""} /></Field>
          <Field label="First-response time (hours)" required><Input type="number" name="sla_hours" min={1} max={168} defaultValue={h.sla_hours ?? 24} required /></Field>
        </ActionDialog>
      </div>
      <HelpdeskPage searchParams={Promise.resolve(sp)} />
    </div>
  );
}
