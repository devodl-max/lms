import * as React from "react";
import type { LucideIcon } from "lucide-react";

/**
 * Server pages pass icons as components (icon={Trash2}). Components are functions and cannot cross the
 * server → client boundary, but rendered elements can. Shared wrappers call this to turn either form
 * into an element before handing it to a client component.
 */
export type IconProp = LucideIcon | React.ReactElement | null | undefined;

export function iconNode(icon: IconProp): React.ReactNode {
  if (!icon) return undefined;
  if (React.isValidElement(icon)) return icon;
  const Icon = icon as LucideIcon;
  return <Icon />;
}
