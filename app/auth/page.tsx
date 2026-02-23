"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

type Mode = "login" | "register";

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email,
          password,
          name,
        }),
      });

      const data = (await response.json()) as { error?: string; nextPath?: string };
      if (!response.ok) {
        throw new Error(data.error ?? "Authentication failed.");
      }

      const fallbackPath = mode === "login" ? "/calendar" : "/onboarding";
      const nextPath = typeof data.nextPath === "string" && data.nextPath.startsWith("/") ? data.nextPath : fallbackPath;
      router.push(nextPath);
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen p-6">
      <div className="mx-auto grid max-w-5xl gap-6 md:grid-cols-2">
        <section className="rounded-2xl border border-cyan-300/20 bg-gradient-to-br from-teal-700/80 via-cyan-700/70 to-sky-700/60 p-8 text-white shadow-[0_18px_60px_rgba(8,47,73,0.55)] backdrop-blur-md">
          <h1 className="text-3xl font-semibold tracking-tight">Overload Coach</h1>
          <p className="mt-3 text-sm text-emerald-100">
            Production-minded local MVP for progressive overload, nutrition coaching, and safety-first pain guidance.
          </p>
          <ul className="mt-6 space-y-2 text-sm text-cyan-100">
            <li>Build a weekly plan from your real-life constraints.</li>
            <li>Log sets, track strength trends, and follow weekly progression targets.</li>
            <li>Track meals and get pantry-first meal planning support.</li>
          </ul>
        </section>

        <section className="rounded-2xl border border-slate-500/40 bg-slate-950/55 p-6 text-slate-100 shadow-[0_16px_42px_rgba(2,6,23,0.55)] backdrop-blur-xl">
          <div className="mb-4 flex rounded-lg bg-slate-800/70 p-1">
            <button
              type="button"
              onClick={() => setMode("login")}
              className={`flex-1 rounded-md px-3 py-2 text-sm font-medium ${
                mode === "login" ? "bg-teal-500 text-slate-950" : "text-slate-300"
              }`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => setMode("register")}
              className={`flex-1 rounded-md px-3 py-2 text-sm font-medium ${
                mode === "register" ? "bg-teal-500 text-slate-950" : "text-slate-300"
              }`}
            >
              Register
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" ? (
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-300">Name</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="w-full rounded-md border border-slate-600 bg-slate-900/70 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                  placeholder="Your name"
                />
              </label>
            ) : null}
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-300">Email</span>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-md border border-slate-600 bg-slate-900/70 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                required
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-300">Password</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-md border border-slate-600 bg-slate-900/70 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                minLength={8}
                required
              />
            </label>
            {error ? <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-md bg-teal-500 px-3 py-2 text-sm font-medium text-slate-950 disabled:opacity-60"
            >
              {loading ? "Working..." : mode === "login" ? "Sign in" : "Create account"}
            </button>
            <p className="text-xs text-slate-400">
              Sign in with your own account credentials. The first registered account gets admin access.
            </p>
          </form>
        </section>
      </div>
    </main>
  );
}
