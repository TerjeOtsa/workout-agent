"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type Mode = "login" | "register";

type PasswordCheck = {
  label: string;
  ok: boolean;
};

function getPasswordChecks(password: string): PasswordCheck[] {
  return [
    { label: "12+ characters", ok: password.length >= 12 },
    { label: "Uppercase", ok: /[A-Z]/.test(password) },
    { label: "Lowercase", ok: /[a-z]/.test(password) },
    { label: "Number", ok: /[0-9]/.test(password) },
    { label: "Special char", ok: /[!@#$%^&*()_\-+=[\]{};:'\",.<>/?\\|`~]/.test(password) },
  ];
}

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const passwordChecks = useMemo(() => getPasswordChecks(password), [password]);
  const passwordStrength = passwordChecks.filter((check) => check.ok).length;
  const isPasswordStrong = passwordStrength === passwordChecks.length;

  const passwordStrengthLabel =
    passwordStrength <= 2 ? "Weak" : passwordStrength <= 4 ? "Good" : "Strong";

  const canSubmitRegister =
    name.trim().length > 0 && email.trim().length > 0 && isPasswordStrong && password === confirmPassword;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (mode === "register") {
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
      if (!isPasswordStrong) {
        setError("Please use a stronger password that satisfies all requirements.");
        return;
      }
      if (!name.trim()) {
        setError("Name is required for account creation.");
        return;
      }
    }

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
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`flex-1 rounded-md px-3 py-2 text-sm font-medium ${
                mode === "login" ? "bg-teal-500 text-slate-950" : "text-slate-300"
              }`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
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
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="w-full rounded-md border border-slate-600 bg-slate-900/70 px-3 py-2 pr-20 text-sm text-slate-100 placeholder:text-slate-500"
                  minLength={12}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md border border-slate-600 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </label>

            {mode === "register" ? (
              <>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-300">Confirm password</span>
                  <input
                    type={showPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    className="w-full rounded-md border border-slate-600 bg-slate-900/70 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                    minLength={12}
                    required
                  />
                </label>

                <div className="rounded-md border border-slate-700 bg-slate-900/40 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-medium text-slate-200">Password strength</p>
                    <p className="text-xs text-cyan-200">
                      {passwordStrengthLabel} ({passwordStrength}/5)
                    </p>
                  </div>
                  <div className="mb-2 grid grid-cols-5 gap-1">
                    {Array.from({ length: 5 }).map((_, index) => (
                      <div
                        // eslint-disable-next-line react/no-array-index-key
                        key={index}
                        className={`h-1.5 rounded-full ${
                          index < passwordStrength ? "bg-emerald-400" : "bg-slate-700"
                        }`}
                      />
                    ))}
                  </div>
                  <ul className="grid gap-1 text-xs text-slate-300 sm:grid-cols-2">
                    {passwordChecks.map((check) => (
                      <li key={check.label} className={check.ok ? "text-emerald-300" : "text-slate-400"}>
                        {check.ok ? "PASS" : "PENDING"} {check.label}
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            ) : null}

            {error ? <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
            <button
              type="submit"
              disabled={loading || (mode === "register" && !canSubmitRegister)}
              className="w-full rounded-md bg-teal-500 px-3 py-2 text-sm font-medium text-slate-950 disabled:opacity-60"
            >
              {loading ? "Working..." : mode === "login" ? "Sign in" : "Create account"}
            </button>
            <p className="text-xs text-slate-400">
              Secure email/password auth with server-side sessions. The first registered account gets admin access.
            </p>
          </form>
        </section>
      </div>
    </main>
  );
}
