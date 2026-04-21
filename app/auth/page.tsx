"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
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

function getOauthErrorMessage(errorCode: string | null) {
  if (!errorCode) {
    return null;
  }

  if (errorCode === "google_not_configured") {
    return "Google sign-in is not configured yet.";
  }
  if (errorCode === "google_start_failed") {
    return "Google sign-in could not be started.";
  }
  if (errorCode === "google_access_denied") {
    return "Google sign-in was cancelled.";
  }
  if (errorCode === "google_state_invalid") {
    return "Google sign-in could not be verified. Please try again.";
  }
  if (errorCode === "google_email_unverified") {
    return "Your Google account email must be verified before it can be used here.";
  }
  if (errorCode === "google_account_conflict") {
    return "This Google account conflicts with an existing linked account.";
  }
  if (errorCode === "google_login_disabled") {
    return "Login is disabled for this account.";
  }
  if (errorCode === "google_callback_failed") {
    return "Google sign-in failed during callback.";
  }

  return "Authentication failed.";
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
  const [oauthErrorCode, setOauthErrorCode] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setOauthErrorCode(params.get("error"));
  }, []);

  const passwordChecks = useMemo(() => getPasswordChecks(password), [password]);
  const oauthErrorMessage = useMemo(() => getOauthErrorMessage(oauthErrorCode), [oauthErrorCode]);
  const passwordStrength = passwordChecks.filter((check) => check.ok).length;
  const isPasswordStrong = passwordStrength === passwordChecks.length;
  const passwordStrengthLabel =
    passwordStrength <= 2 ? "Weak" : passwordStrength <= 4 ? "Good" : "Strong";

  const canSubmitRegister =
    name.trim().length > 0 &&
    email.trim().length > 0 &&
    isPasswordStrong &&
    password === confirmPassword;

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
      const nextPath =
        typeof data.nextPath === "string" && data.nextPath.startsWith("/") ? data.nextPath : fallbackPath;
      router.push(nextPath);
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen px-4 py-6 md:px-6 md:py-10">
      <div className="app-shell">
        <div className="grid gap-4 lg:grid-cols-[1fr_420px]">
          <section className="app-card p-5 md:p-6">
            <p className="section-kicker">Local-first coaching</p>
            <h1 className="mt-2 max-w-xl text-3xl font-semibold tracking-tight text-main md:text-4xl">
              A calmer training app that plans your week, tracks overload, and keeps safety visible.
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-soft">
              Overload Coach turns everyday constraints into a usable training week. Log sessions, meals, and pain
              check-ins without digging through dense dashboards.
            </p>

            <div className="mt-6 grid gap-3 md:grid-cols-3">
              <div className="panel-soft p-4">
                <p className="section-kicker">Plan</p>
                <p className="mt-2 text-sm font-semibold text-main">Workout Planner</p>
                <p className="mt-2 text-sm leading-6 text-muted">Translate your schedule, split, equipment, and focus into a realistic week.</p>
              </div>
              <div className="panel-soft p-4">
                <p className="section-kicker">Track</p>
                <p className="mt-2 text-sm font-semibold text-main">Simple logging</p>
                <p className="mt-2 text-sm leading-6 text-muted">One exercise at a time with current records, session targets, and overload feedback.</p>
              </div>
              <div className="panel-soft p-4">
                <p className="section-kicker">Protect</p>
                <p className="mt-2 text-sm font-semibold text-main">Safety-first guidance</p>
                <p className="mt-2 text-sm leading-6 text-muted">Pain flags and training modifications stay conservative and never try to diagnose.</p>
              </div>
            </div>
          </section>

          <section className="app-card p-5 md:p-6">
            <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                  mode === "login" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                }`}
              >
                Log in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                }}
                className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                  mode === "register" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                }`}
              >
                Sign up
              </button>
            </div>

            <div className="mt-5">
              <p className="section-kicker">{mode === "login" ? "Welcome back" : "Create account"}</p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight text-main">
                {mode === "login" ? "Pick up where you left off" : "Start with a secure local account"}
              </h2>
              <p className="mt-2 text-sm leading-6 text-muted">
                {mode === "login"
                  ? "Use your email and password to open your calendar, session plans, and progress logs."
                  : "Registration uses stronger password rules and server-side sessions. The first account becomes admin."}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {mode === "register" ? (
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">Name</span>
                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    className="w-full px-3 py-3 text-sm"
                    placeholder="Your name"
                  />
                </label>
              ) : null}

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">Email</span>
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="w-full px-3 py-3 text-sm"
                  required
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">Password</span>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="w-full px-3 py-3 pr-20 text-sm"
                    minLength={12}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-200"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </label>

              {mode === "register" ? (
                <>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">
                      Confirm password
                    </span>
                    <input
                      type={showPassword ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      className="w-full px-3 py-3 text-sm"
                      minLength={12}
                      required
                    />
                  </label>

                  <div className="panel-soft p-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-semibold text-main">Password strength</p>
                      <p className="text-xs font-semibold text-teal-700">
                        {passwordStrengthLabel} ({passwordStrength}/5)
                      </p>
                    </div>
                    <div className="mt-3 grid grid-cols-5 gap-1.5">
                      {Array.from({ length: 5 }).map((_, index) => (
                        <div
                          // eslint-disable-next-line react/no-array-index-key
                          key={index}
                          className={`h-1.5 rounded-full ${
                            index < passwordStrength ? "bg-emerald-500" : "bg-slate-200"
                          }`}
                        />
                      ))}
                    </div>
                    <ul className="mt-3 grid gap-2 text-xs text-muted sm:grid-cols-2">
                      {passwordChecks.map((check) => (
                        <li key={check.label} className={check.ok ? "text-emerald-700" : "text-muted"}>
                          {check.ok ? "Ready" : "Needed"}: {check.label}
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              ) : null}

              {error ? <p className="callout-danger text-sm">{error}</p> : null}
              {!error && oauthErrorMessage ? <p className="callout-danger text-sm">{oauthErrorMessage}</p> : null}

              <button
                type="submit"
                disabled={loading || (mode === "register" && !canSubmitRegister)}
                className="btn-primary w-full"
              >
                {loading ? "Working..." : mode === "login" ? "Open app" : "Create account"}
              </button>

              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-xs font-semibold uppercase tracking-[0.18em] text-muted">or</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <a
                href="/api/auth/google/start"
                className="btn-secondary w-full justify-center"
              >
                Continue with Google
              </a>

              <p className="text-xs leading-5 text-muted">
                Email/password and Google sign-in both use server-side sessions. Keep secrets in environment variables, not in git.
              </p>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}
