"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Field } from "./AuthShell";
import { endLiveDemo, isLiveDemoBrowser } from "@/lib/liveDemo";

// Opening sign-in or sign-up ends the public live demo, so the real account flow is used.
function useEndLiveDemo() {
  useEffect(() => { if (isLiveDemoBrowser()) endLiveDemo(); }, []);
}

export function LoginForm({ admin = false, registered = false, confirmationRequired = false, verified = false, reset = false, notice = "" }: { admin?: boolean; registered?: boolean; confirmationRequired?: boolean; verified?: boolean; reset?: boolean; notice?: string }) {
  useEndLiveDemo();
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message] = useState(
    reset ? "Password updated. Sign in with your new password."
      : verified ? "Email confirmed. Sign in with your email and password."
      : registered && confirmationRequired ? "Account created. Check your inbox and confirm your email before signing in."
        : registered ? "Your account is ready. Sign in with your email and password."
          : "",
  );

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(e.currentTarget);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), password: form.get("password"), admin }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to sign in.");
      router.replace(result.redirectTo);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="welcome">{admin ? "PulseNet platform access" : "Welcome back to your workspace"}</div>
      <h2 className="login-title">{admin ? "Admin sign in" : "Login"}</h2>
      {notice && <p role="status" style={{ margin: "0 0 20px", fontSize: 13 }}>{notice}</p>}
      {message && <p role="status" style={{ margin: "0 0 20px", fontSize: 13 }}>{message}</p>}
      <Field label="Email" name="email" type="email" required autoComplete="email" />
      <Field label="Password" name="password" password required autoComplete="current-password" />
      <div className="forgot"><Link href="/forgot-password">Forgot password?</Link></div>
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      {!admin && <a className="btn ghost demo-btn" href="/demo">Try the live demo</a>}
      {!admin && <div className="foot">New to PulseNet? <Link href="/signup" style={{ textDecoration: "underline" }}>Create an account</Link></div>}
    </form>
  );
}

export function ForgotPasswordForm() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [expired, setExpired] = useState(false);
  useEffect(() => { setExpired(new URLSearchParams(window.location.search).get("expired") === "1"); }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(e.currentTarget);
    try {
      const response = await fetch("/api/auth/forgot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email") }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to send the reset email.");
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to send the reset email.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="welcome">Reset your password</div>
      <h2 className="login-title">Forgot password</h2>
      {expired && !sent && <p role="status" style={{ margin: "0 0 20px", fontSize: 13 }}>That reset link has expired. Enter your email to get a new one.</p>}
      {sent ? (
        <p role="status" style={{ margin: "0 0 24px", fontSize: 15 }}>If an account uses that email, a reset link is on its way. Open it on this device to choose a new password.</p>
      ) : (
        <>
          <Field label="Email" name="email" type="email" required autoComplete="email" />
          {error && <p className="err" role="alert">{error}</p>}
          <button className="btn" type="submit" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
        </>
      )}
      <div className="foot"><Link href="/login" style={{ textDecoration: "underline" }}>Back to sign in</Link></div>
    </form>
  );
}

export function ResetPasswordForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password") || "");
    if (password !== String(form.get("confirm") || "")) { setError("The two passwords do not match."); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/auth/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to update the password.");
      router.replace("/login?reset=1");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update the password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="welcome">Almost done</div>
      <h2 className="login-title">New password</h2>
      <Field label="New password" name="password" password required minLength={8} autoComplete="new-password" />
      <Field label="Confirm new password" name="confirm" password required minLength={8} autoComplete="new-password" />
      <div className="hint" style={{ margin: "-16px 0 24px" }}>Must be at least 8 characters</div>
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : "Save new password"}</button>
      <div className="foot"><Link href="/forgot-password" style={{ textDecoration: "underline" }}>Link expired? Get a new one</Link></div>
    </form>
  );
}

export function SignupForm({ invite = "" }: { invite?: string }) {
  useEndLiveDemo();
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const formElement = e.currentTarget;
    const form = new FormData(formElement);
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          business: form.get("business"), name: form.get("name"), email: form.get("email"),
          phone: form.get("phone"), password: form.get("password"), invite: Boolean(invite),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to create account.");
      formElement.reset();
      router.replace(result.confirmationRequired ? "/login?created=1&confirm=1" : "/login?created=1");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create account.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <h2 className="auth-title">{invite ? "Join your team" : "Create your Account"}</h2>
      {invite && <p className="hint" style={{ margin: "-8px 0 20px" }}>You were invited to a business on PulseNet. Create your login with this email to join it.</p>}
      {!invite && <Field label="Business name" name="business" placeholder="Your business Ltd" required autoComplete="organization" />}
      <Field label="Full name" name="name" placeholder="Your name" required autoComplete="name" />
      <Field label="Work email" name="email" type="email" placeholder="you@company.com" required autoComplete="email" defaultValue={invite || undefined} readOnly={Boolean(invite)} />
      <Field label="Phone" name="phone" type="tel" placeholder="Phone number" autoComplete="tel" />
      <Field label="Password" name="password" placeholder="Create a password" password required minLength={8} autoComplete="new-password" />
      <div className="hint" style={{ margin: "-16px 0 24px" }}>Must be at least 8 characters</div>
      <p className="hint" style={{ margin: "-12px 0 20px", lineHeight: 1.5 }}>By creating an account you agree to the <Link href="/terms" style={{ textDecoration: "underline" }}>Terms of use</Link> and confirm you have read the <Link href="/privacy" style={{ textDecoration: "underline" }}>Privacy policy</Link>.</p>
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn" type="submit" disabled={busy}>{busy ? "Creating account…" : invite ? "Join team" : "Create account"}</button>
      {!invite && <a className="btn ghost demo-btn" href="/demo">Try the live demo first</a>}
      <div className="foot">Already have an account? <Link href="/login">Login</Link></div>
    </form>
  );
}
