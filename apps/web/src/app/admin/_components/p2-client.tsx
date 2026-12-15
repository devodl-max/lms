// Shared (server-safe) entry point for the admin part-2 client components.
// ActionButton accepts `icon={SomeIcon}` from server pages and renders it before crossing into the client component.
import * as React from "react";
import { ActionButton as ActionButtonClient } from "./p2-client.client";
import { iconNode, type IconProp } from "./icon-node";

export { ActionDialog, ActionForm, Pager, FilterBar, SelectionProvider, useSelection, RowCheck, HeadCheck, BulkButton, SecretReveal, JsonBlock } from "./p2-client.client";
export type { ActionResult } from "./p2-client.client";

export function ActionButton({ icon, ...props }: Omit<React.ComponentProps<typeof ActionButtonClient>, "icon"> & { icon?: IconProp }) {
  return <ActionButtonClient {...props} icon={iconNode(icon)} />;
}
