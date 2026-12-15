/** Mustache-lite rendering for notification_templates: replaces {{var}} with vars[var] (missing -> ""). */
export type TemplateVars = Record<string, string | number | boolean | null | undefined>;

export function renderTemplate(template: string | null | undefined, vars: TemplateVars = {}): string {
  if (!template) return "";
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, key: string) => {
    const v = vars[key];
    return v === null || v === undefined ? "" : String(v);
  });
}
