import type { ReactNode } from "react";

const ROLES = [
  { title: "Callers", body: "Log your day, track dials and sets, and see where you rank." },
  { title: "Clients", body: "Live results from every caller working your offers." },
];

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex overflow-auto bg-white">
      <aside className="relative hidden flex-1 overflow-hidden bg-slate-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="auth-blob auth-blob-a" />
        <div className="auth-blob auth-blob-b" />
        <div className="auth-blob auth-blob-c" />
        <p className="auth-rise relative text-lg font-semibold tracking-tight">Kairoos</p>
        <div className="relative max-w-md space-y-8">
          <h2 className="auth-rise text-4xl font-semibold leading-tight tracking-tight" style={{ animationDelay: "120ms" }}>
            Every call,
            <br />
            <span className="bg-gradient-to-r from-sky-300 to-indigo-300 bg-clip-text text-transparent">accounted for.</span>
          </h2>
          <div className="space-y-3">
            {ROLES.map((role, index) => (
              <div
                key={role.title}
                className="auth-rise rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur"
                style={{ animationDelay: `${320 + index * 140}ms` }}
              >
                <p className="font-medium">{role.title}</p>
                <p className="text-sm text-slate-300">{role.body}</p>
              </div>
            ))}
          </div>
        </div>
        <p className="auth-rise relative text-xs text-slate-400" style={{ animationDelay: "700ms" }}>
          Use the email your team lead invited you with.
        </p>
      </aside>

      <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-slate-50 px-4 py-10">
        <p className="text-lg font-semibold tracking-tight text-slate-900 lg:hidden">Kairoos</p>
        <div className="auth-rise text-center" style={{ animationDelay: "80ms" }}>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
          <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
        </div>
        <div className="auth-rise" style={{ animationDelay: "200ms" }}>
          {children}
        </div>
      </main>
    </div>
  );
}
