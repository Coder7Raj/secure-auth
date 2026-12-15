import { ShieldCheck } from "lucide-react";

export default function AuthPageLayout({ children }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-7 flex items-center justify-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <ShieldCheck size={23} />
          </div>

          <span className="text-xl font-bold tracking-tight text-slate-900">
            SecureAuth
          </span>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          {children}
        </section>

        <p className="mt-6 text-center text-xs text-slate-400">
          Protected by SecureAuth
        </p>
      </div>
    </main>
  );
}
