export default function ProtectedLoading() {
  return (
    <main className="app-shell space-y-4" aria-busy="true">
      <section className="app-card p-4">
        <p className="text-sm font-semibold text-main">Working on your plan...</p>
        <p className="mt-1 text-sm text-soft">
          The app is loading the next view. If AI refinement is enabled, some steps can take a few seconds.
        </p>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <section key={index} className="app-card animate-pulse p-4">
            <div className="h-4 w-40 rounded bg-slate-200" />
            <div className="mt-3 h-3 w-56 rounded bg-slate-200" />
            <div className="mt-4 space-y-2">
              <div className="h-10 rounded bg-slate-200" />
              <div className="h-10 rounded bg-slate-100" />
              <div className="h-10 rounded bg-slate-100" />
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
