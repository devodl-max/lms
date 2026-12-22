/**
 * Where a notification's "Open" button goes. Older notifications (and some jobs) stored addresses that never
 * existed or belong to another role's workspace; those are mapped to the matching page of the reader's own role,
 * so "Open" never ends in "page not found".
 */
export function resolveNotificationLink(link: string, roles: readonly string[]): string {
  if (!link.startsWith("/")) return "/me/notifications";
  const staff = roles.some((r) => ["faculty", "admin", "super_admin", "mentor"].includes(r)) && !roles.includes("student");
  const [path, query = ""] = link.split("?");
  const q = query ? `?${query}` : "";

  if (/^\/student\/(classes|sessions)(\/.*)?$/.test(path)) return staff ? (roles.includes("faculty") ? "/faculty/sessions" : "/me") : "/student/classes";
  if (path === "/student/assessments") return "/student/assignments";
  if (path === "/student/support") return `/helpcenter${q}`;
  if (path === "/admin/support" && !roles.some((r) => r === "admin" || r === "super_admin")) return `/helpcenter${q}`;
  if (staff && roles.includes("faculty")) {
    const forum = path.match(/^\/student\/forums\/([0-9a-f-]{36})$/);
    if (forum) return `/faculty/forums/${forum[1]}`;
    const subject = path.match(/^\/student\/subjects\/([0-9a-f-]{36})/);
    if (subject) return `/faculty/subjects/${subject[1]}`;
  }
  if (staff && path.startsWith("/student/")) return "/me";
  return link;
}
