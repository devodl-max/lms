/** Skeleton shown inside the student shell while a page streams in (keeps the sidebar usable on slow links). */
export default function StudentLoading() {
  const bar = "animate-pulse rounded-xl bg-muted";
  return (
    <div role="status" aria-live="polite" aria-label="Loading" data-testid="student-loading">
      <span className="sr-only">Loading…</span>
      <div className={`${bar} mb-6 h-28 rounded-2xl`} />
      <div className="ssu-card mb-6 grid gap-4 p-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => <div key={i} className="space-y-2"><div className={`${bar} h-3 w-24`} /><div className={`${bar} h-5 w-40`} /><div className={`${bar} h-2 w-full`} /></div>)}
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className={`${bar} h-20`} />)}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-2 lg:col-span-2">{[0, 1, 2].map((i) => <div key={i} className={`${bar} h-16`} />)}</div>
        <div className={`${bar} h-40`} />
      </div>
    </div>
  );
}
