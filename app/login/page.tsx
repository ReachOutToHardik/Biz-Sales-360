"use client";

import { useEffect, useState } from "react";
import MineScene from "@/components/MineScene";
import { BootScreen } from "@/components/BootScreen";

type DayTime = "morning" | "afternoon" | "evening" | "night";
const GREETING: Record<DayTime, string> = { morning: "Good morning", afternoon: "Good afternoon", evening: "Good evening", night: "Good evening" };

/** Time of day in India (IST), whatever timezone this device is set to. */
function indiaDayTime(): DayTime {
  const hour = Number(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  if (hour >= 5 && hour < 11) return "morning";
  if (hour >= 11 && hour < 16) return "afternoon";
  if (hour >= 16 && hour < 19) return "evening";
  return "night";
}

export default function LoginPage() {
  const [mode, setMode] = useState<"loading" | "login" | "setup">("loading");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dayTime, setDayTime] = useState<DayTime>("afternoon");

  useEffect(() => {
    // ?time=night etc. previews a look; otherwise follow India time and re-check every minute
    const forced = new URLSearchParams(window.location.search).get("time") as DayTime | null;
    if (forced && forced in GREETING) return setDayTime(forced);
    setDayTime(indiaDayTime());
    const t = setInterval(() => setDayTime(indiaDayTime()), 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    fetch("/api/auth", { cache: "no-store" })
      .then((r) => r.json())
      .then((m) => {
        if (m.needsSetup) setMode("setup");
        else if (m.role && m.home) window.location.replace(m.home);
        else setMode("login");
      })
      .catch(() => setMode("login"));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (mode === "setup" && password !== confirm) return setError("The two passwords don't match");
    setBusy(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: mode === "setup" ? "setup" : "login", email, password }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Could not log in");
      window.location.replace(body.home || "/");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  if (mode === "loading") return <BootScreen />;

  return (
    <div className="login-split">
      <section className="login-art" data-time={dayTime}>
        <div className="login-art-top">
          <div className="app-name">{GREETING[dayTime]} · Biz Sales 360</div>
          <h2>Projects, invoices and daily work reports in one place.</h2>
          <p>Office, project managers and site teams each log in here and see their own screen.</p>
        </div>
        <MineScene />
      </section>
      <div className="login-side">
      <form className="login-card" onSubmit={submit}>
        {/* Company logo (trimmed copy of public/mining360-logo.png) */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="login-form-logo" src="/mining360-logo-trim.png" alt="Mining 360 Services" onError={(e) => (e.currentTarget.style.display = "none")} />
        <h1>{mode === "setup" ? "Create the owner account" : "Log in"}</h1>
        <p className="muted">
          {mode === "setup"
            ? "This login sees everything: clients, invoices, payments, costs and the team. You'll create logins for your team in the Team page."
            : "Use the email and password your office gave you."}
        </p>

        <label>
          Email
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </label>
        <label>
          Password
          <span className="pw">
            <input
              type={show ? "text" : "password"}
              autoComplete={mode === "setup" ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={mode === "setup" ? 8 : undefined}
              required
            />
            <button type="button" className="link" onClick={() => setShow((s) => !s)}>{show ? "Hide" : "Show"}</button>
          </span>
        </label>
        {mode === "setup" && (
          <label>
            Confirm password
            <input type={show ? "text" : "password"} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
          </label>
        )}
        {mode === "setup" && <span className="muted hint">At least 8 characters.</span>}

        {error && <div className="login-error" role="alert">{error}</div>}
        <button className="btn login-btn" disabled={busy}>
          {busy ? "Please wait…" : mode === "setup" ? "Create account" : "Log in"}
        </button>
        <div className="login-foot">Forgot your password? Ask your office to reset it.</div>
      </form>
      </div>
    </div>
  );
}
