// Shared (server-safe) entry point for the admin part-1 action components.
// Keeps the `icon={SomeIcon}` API for server pages by rendering the icon before it reaches the client component.
import * as React from "react";
import { ActionDialog as ActionDialogClient, ActionButton as ActionButtonClient } from "./p1-action-dialog.client";
import { iconNode, type IconProp } from "./icon-node";

export type { ActionResult, DialogField } from "./p1-action-dialog.client";

type WithIcon<P> = Omit<P, "icon"> & { icon?: IconProp };

export function ActionDialog({ icon, ...props }: WithIcon<React.ComponentProps<typeof ActionDialogClient>>) {
  return <ActionDialogClient {...props} icon={iconNode(icon)} />;
}

export function ActionButton({ icon, ...props }: WithIcon<React.ComponentProps<typeof ActionButtonClient>>) {
  return <ActionButtonClient {...props} icon={iconNode(icon)} />;
}
