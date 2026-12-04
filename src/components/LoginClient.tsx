"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle, Eye, EyeOff, Inbox, LockKeyhole, Mail, MessageSquareText, PlugZap } from "lucide-react";

const DEMO = { email: "owner@conversa.local", password: "Demo1234!" };

export function LoginClient() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!email.trim() || !password) {
      setError("Introduce tu email y contraseña.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        user?: { id: string };
        error?: string;
        ok?: boolean;
      };
      if (!response.ok || (!data.user && !data.ok)) {
        throw new Error(data.error ?? "No se pudo iniciar sesión. Revisa tus credenciales.");
      }
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo conectar con el servidor.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <section className="auth-left">
        <Link href="/dashboard" className="auth-brand">
          <span className="brand-mark">C</span>
          Conversa CRM
        </Link>
        <div className="auth-left-body">
          <h2 className="auth-headline">Todas tus conversaciones, en un solo lugar.</h2>
          <p className="auth-copy">
            Conecta tus canales, responde desde una bandeja unificada y convierte cada conversación
            en una oportunidad comercial real.
          </p>
          <div className="auth-points">
            <div className="auth-point"><span><Inbox size={14} /></span> Bandeja unificada multi-canal</div>
            <div className="auth-point"><span><MessageSquareText size={14} /></span> Notas internas privadas</div>
            <div className="auth-point"><span><PlugZap size={14} /></span> Integraciones y webhooks</div>
          </div>
        </div>
        <div className="auth-foot">Conversa CRM · Espacio de trabajo seguro</div>
      </section>

      <section className="auth-right">
        <div className="auth-card">
          <h1 className="auth-title">Bienvenido de nuevo</h1>
          <p className="auth-sub">Inicia sesión para continuar en tu espacio de trabajo.</p>

          <form className="auth-form" onSubmit={submit}>
            {error ? (
              <div className="auth-error" role="alert">
                <AlertCircle size={15} style={{ flex: "0 0 15px", marginTop: 1 }} />
                <span>{error}</span>
              </div>
            ) : null}

            <div className="field">
              <label className="label" htmlFor="login-email">Email</label>
              <div className="search-wrap">
                <Mail size={15} className="search-icon" />
                <input
                  id="login-email"
                  className="input"
                  type="email"
                  autoComplete="username"
                  placeholder="tu@empresa.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  disabled={busy}
                />
              </div>
            </div>

            <div className="field">
              <label className="label" htmlFor="login-password">Contraseña</label>
              <div className="search-wrap">
                <LockKeyhole size={15} className="search-icon" />
                <input
                  id="login-password"
                  className="input"
                  type={visible ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={busy}
                  style={{ paddingRight: 36 }}
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  style={{ position: "absolute", right: 3, top: 2, height: 28, width: 28 }}
                  onClick={() => setVisible((value) => !value)}
                  aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
                >
                  {visible ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={busy} style={{ marginTop: 6, padding: "10px 12px" }}>
              {busy ? <><span className="spinner" /> Iniciando sesión…</> : "Iniciar sesión"}
            </button>
          </form>

          <div className="auth-help">
            <div className="strong" style={{ marginBottom: 3 }}>Credenciales demo</div>
            <div>Email: <code>{DEMO.email}</code></div>
            <div>Contraseña: <code>{DEMO.password}</code></div>
            <button
              type="button"
              className="btn btn-sm"
              style={{ marginTop: 8 }}
              onClick={() => { setEmail(DEMO.email); setPassword(DEMO.password); setError(""); }}
            >
              Rellenar automáticamente
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
