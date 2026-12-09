"use client";

import { useState } from "react";
import {
  ArrowUpRight,
  Database,
  KeyRound,
  Plus,
  ShieldCheck,
  UserPlus,
  Zap,
} from "lucide-react";
import type { Role } from "@/lib/types";
import { initials, timeAgo } from "@/lib/utils";
import {
  EmptyState,
  Field,
  Modal,
  PageHead,
  StatusPill,
  Toast,
  useToast,
} from "@/components/ui";

interface LiteUser {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt?: string;
}

interface WorkspaceInfo {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
}

const ROLE_LABEL: Record<string, { label: string; tone: "blue" | "green" | "slate" | "amber" }> = {
  owner: { label: "Propietario", tone: "green" },
  admin: { label: "Administrador", tone: "blue" },
  agent: { label: "Agente", tone: "slate" },
  viewer: { label: "Observador", tone: "amber" },
};

const QUICK_LINKS = [
  {
    href: "/integraciones",
    title: "Integraciones",
    description: "Conecta Telegram, WhatsApp, Instagram, email y el widget web.",
  },
  {
    href: "/automatizaciones",
    title: "Automatizaciones",
    description: "Configura respuestas automáticas y flujos con n8n.",
  },
  {
    href: "/equipos",
    title: "Equipos",
    description: "Organiza a las personas que atienden a tus clientes.",
  },
];

export function ConfiguracionClient({
  workspace,
  users: initialUsers,
  storage,
}: {
  workspace: WorkspaceInfo;
  users: LiteUser[];
  storage: "postgres" | "local";
}) {
  const { toast, notify } = useToast();
  const [users, setUsers] = useState<LiteUser[]>(initialUsers);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Exclude<Role, "owner">>("admin");

  const demoUser = users.find((user) => user.email.toLowerCase() === "owner@conversa.local");

  async function createUser() {
    if (busy || !name.trim() || !email.trim() || password.length < 8) return;
    setBusy(true);
    try {
      const response = await fetch("/api/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), password, role }),
      });
      const data = (await response.json()) as LiteUser & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "No se pudo crear el usuario");
      setUsers((current) => [...current, data]);
      setName("");
      setEmail("");
      setPassword("");
      setRole("admin");
      setCreating(false);
      notify("Usuario creado", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "No se pudo crear el usuario", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <PageHead
        title="Configuración"
        description="Espacio de trabajo, usuarios y credenciales de acceso."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            <UserPlus size={15} /> Nuevo usuario
          </button>
        }
      />

      {/* Espacio de trabajo */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head">
          <div>
            <h2 className="card-title">Espacio de trabajo</h2>
            <p className="card-desc">Datos generales de esta instancia de Conversa CRM.</p>
          </div>
          <StatusPill tone={storage === "postgres" ? "green" : "amber"} dot>
            {storage === "postgres" ? "PostgreSQL (Supabase)" : "JSON local (efímero)"}
          </StatusPill>
        </div>
        <div className="card-body">
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
            <div className="info-card" style={{ background: "var(--surface-2, #f8fafc)", borderRadius: 10 }}>
              <div className="info-title"><Database size={14} /> Nombre</div>
              <p className="info-text">{workspace.name}</p>
            </div>
            <div className="info-card" style={{ background: "var(--surface-2, #f8fafc)", borderRadius: 10 }}>
              <div className="info-title"><ShieldCheck size={14} /> Identificador</div>
              <p className="info-text">{workspace.id} · {workspace.slug}</p>
            </div>
            <div className="info-card" style={{ background: "var(--surface-2, #f8fafc)", borderRadius: 10 }}>
              <div className="info-title"><Zap size={14} /> Creado</div>
              <p className="info-text">{timeAgo(workspace.createdAt)}</p>
            </div>
          </div>
          {storage === "local" ? (
            <div className="info-banner" style={{ marginTop: 14 }}>
              Los datos se guardan en archivos locales que se borran en cada despliegue. Configura
              <code> DATABASE_URL</code> (Supabase) para persistencia real.
            </div>
          ) : null}
        </div>
      </div>

      {/* Usuarios */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head">
          <div>
            <h2 className="card-title">Usuarios y accesos</h2>
            <p className="card-desc">Personas con acceso al CRM. Las contraseñas se guardan cifradas (scrypt).</p>
          </div>
          <StatusPill tone="slate">{users.length} usuarios</StatusPill>
        </div>
        <div className="card-body" style={{ paddingTop: 6 }}>
          <div className="team-list">
            {users.map((user) => {
              const roleInfo = ROLE_LABEL[user.role] ?? { label: user.role, tone: "slate" as const };
              return (
                <div className="team-row" key={user.id}>
                  <div className="avatar sm navy">{initials(user.name)}</div>
                  <div className="team-head">
                    <div className="strong">{user.name}</div>
                    <div className="small muted">
                      {user.email}
                      {user.createdAt ? ` · Alta ${timeAgo(user.createdAt)}` : ""}
                    </div>
                  </div>
                  <StatusPill tone={roleInfo.tone}>{roleInfo.label}</StatusPill>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Credencial demo */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head">
          <div>
            <h2 className="card-title">Credencial de demostración</h2>
            <p className="card-desc">Usuario semilla creado automáticamente en el primer arranque.</p>
          </div>
        </div>
        <div className="card-body">
          {demoUser ? (
            <div className="team-row" style={{ borderRadius: 10, border: "1px solid var(--border, #e5e7eb)" }}>
              <div className="avatar sm"><KeyRound size={13} /></div>
              <div className="team-head">
                <div className="strong">{demoUser.email}</div>
                <div className="small muted">Contraseña: Demo1234! · recomendable cambiarla en producción</div>
              </div>
              <StatusPill tone="green" dot>Activa</StatusPill>
            </div>
          ) : (
            <EmptyState
              icon={KeyRound}
              title="Credencial demo no encontrada"
              description="El usuario semilla owner@conversa.local no existe en esta base de datos."
            />
          )}
        </div>
      </div>

      {/* Accesos rápidos */}
      <div className="card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Accesos rápidos</h2>
            <p className="card-desc">Secciones habituales de configuración.</p>
          </div>
        </div>
        <div className="card-body">
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
            {QUICK_LINKS.map((link) => (
              <a key={link.href} href={link.href} className="info-card" style={{ textDecoration: "none", color: "inherit", border: "1px solid var(--border, #e5e7eb)", borderRadius: 10 }}>
                <div className="info-title">
                  {link.title} <ArrowUpRight size={14} />
                </div>
                <p className="info-text">{link.description}</p>
              </a>
            ))}
          </div>
        </div>
      </div>

      {creating ? (
        <Modal
          title="Nuevo usuario"
          description="Recibirá acceso con el rol seleccionado."
          onClose={() => setCreating(false)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setCreating(false)} disabled={busy}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void createUser()}
                disabled={busy || !name.trim() || !email.trim() || password.length < 8}
              >
                {busy ? <><span className="spinner" /> Creando…</> : <><Plus size={14} /> Crear usuario</>}
              </button>
            </>
          }
        >
          <Field label="Nombre *">
            <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ana García" />
          </Field>
          <Field label="Email *">
            <input
              className="input"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="ana@empresa.com"
            />
          </Field>
          <Field label="Contraseña *" hint="Mínimo 8 caracteres. Se guarda cifrada con scrypt.">
            <input
              className="input"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
              autoComplete="new-password"
            />
          </Field>
          <Field label="Rol">
            <div className="row wrap">
              {(["admin", "agent", "viewer"] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`filter${role === item ? " active" : ""}`}
                  onClick={() => setRole(item)}
                >
                  {ROLE_LABEL[item].label}
                </button>
              ))}
            </div>
          </Field>
        </Modal>
      ) : null}

      <Toast message={toast} />
    </div>
  );
}
