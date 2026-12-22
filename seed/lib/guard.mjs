// The demo seeds delete and recreate programmes, subjects and learner data. Once real course content has been
// imported (scripts/content-import), running them would destroy it, so they stop unless --force-demo is passed.
export async function refuseOnRealContent(db) {
  if (process.argv.includes('--force-demo')) return;
  const r = await db.query(`select count(*)::int n from public.content_items where file_ref ~ '^[a-z]+/[A-Z]+[0-9]+/unit-[0-9]+[.]pdf$'`);
  if (r.rows[0].n > 0) {
    console.error(`Refusing to run: this database holds imported course content (${r.rows[0].n} study-material items).\n` +
      'The demo seeds would delete or overwrite it. Re-run with --force-demo only on a throwaway database.');
    await db.end();
    process.exit(1);
  }
}
