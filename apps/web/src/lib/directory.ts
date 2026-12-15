/**
 * Row of the `directory` view (migration 0032): who you may see — name, photo, roles — plus email/mobile for
 * staff only. `id` and `full_name` always come from profiles, so they are never null in practice.
 */
export type DirectoryRow = { id: string; full_name: string; photo_url: string | null; roles: string[]; email?: string | null; mobile?: string | null };
