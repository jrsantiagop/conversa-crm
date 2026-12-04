"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, Plus, Trash2, UserPlus, UsersRound } from "lucide-react";
import type { Team, TeamMember } from "@/lib/types";
import { cn, initials, timeAgo } from "@/lib/utils";
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Loading,
  Modal,
  PageHead,
  StatusPill,
  Toast,
  useToast,
} from "@/components/ui";

interface TeamWithMembers extends Team {
  members?: TeamMember[];
}

interface LiteUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

function asTeams(data: TeamWithMembers[] | { teams: TeamWithMembers[] } | null): TeamWithMembers[] {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.teams)) return data.teams;
  return [];
}

export function EquiposClient({ users }: { users: LiteUser[] }) {
  const { toast, notify } = useToast();
  const [teams, setTeams] = useState<TeamWithMembers[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [memberTeam, setMemberTeam] = useState<TeamWithMembers | null>(null);
  const [userId, setUserId] = useState("");
  const [memberRole, setMemberRole] = useState<"lead" | "member">("member");
  const [confirm, setConfirm] = useState<TeamWithMembers | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    fetch("/api/teams")
      .then(async (response) => {
        if (!response.ok) throw new Error("No se pudieron cargar los equipos");
        return response.json() as Promise<TeamWithMembers[] | { teams: TeamWithMembers[] }>;
      })
      .then((data) => setTeams(asTeams(data)))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Error al cargar equipos"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => load(), [load]);

  async function create() {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/teams", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: name.trim(), description: description.trim() }),
      });
      const data = (await response.json()) as TeamWithMembers & { team?: TeamWithMembers; error?: string };
      if (!response.ok) throw new Error(data.error ?? "No se pudo crear el equipo");
      const created = data.team ?? data;
      setTeams((current) => [{ ...created, members: [] }, ...current]);
      setName("");
      setDescription("");
      setCreating(false);
      notify("Equipo creado", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "No se pudo crear el equipo", "error");
    } finally {
      setBusy(false);
    }
  }

  async function addMember() {
    if (!memberTeam || !userId || busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/team-members", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ teamId: memberTeam.id, userId, role: memberRole }),
      });
      const data = (await response.json()) as { member?: TeamMember; error?: string };
      if (!response.ok) throw new Error(data.error ?? "No se pudo añadir el miembro");
      const member = data.member ?? ({
        id: `${memberTeam.id}:${userId}`,
        teamId: memberTeam.id,
        userId,
        role: memberRole,
      } as TeamMember);
      setTeams((current) => current.map((team) => team.id === memberTeam.id
        ? { ...team, members: [...(team.members ?? []), member] }
        : team));
      setMemberTeam(null);
      setUserId("");
      setMemberRole("member");
      notify("Miembro añadido", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "No se pudo añadir el miembro", "error");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm || busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/teams/${confirm.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("El servidor no permite eliminar este equipo");
      setTeams((current) => current.filter((team) => team.id !== confirm.id));
      setExpanded((current) => (current === confirm.id ? null : current));
      setConfirm(null);
      notify("Equipo eliminado", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "No se pudo eliminar el equipo", "error");
    } finally {
      setBusy(false);
    }
  }

  const userName = (id: string) => users.find((user) => user.id === id)?.name ?? id.slice(0, 8);

  return (
    <div className="page">
      <PageHead
        title="Equipos"
        description="Organiza a tu equipo y asigna responsables a las conversaciones."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            <Plus size={15} /> Nuevo equipo
          </button>
        }
      />

      <div className="card">
        {error ? <div style={{ padding: "14px 16px 0" }}><ErrorState message={error} onRetry={load} /></div> : null}
        {loading ? <Loading label="Cargando equipos…" /> : teams.length === 0 ? (
          <EmptyState
            icon={UsersRound}
            title="Sin equipos"
            description="Crea un equipo para agrupar a las personas que atienden a tus clientes."
            action={<button type="button" className="btn btn-primary btn-sm" onClick={() => setCreating(true)}><Plus size={14} /> Crear equipo</button>}
          />
        ) : (
          <div className="team-list">
            {teams.map((team) => {
              const open = expanded === team.id;
              return (
                <div key={team.id}>
                  <div className="team-row">
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={() => setExpanded(open ? null : team.id)}
                      aria-label={open ? "Contraer miembros" : "Ver miembros"}
                    >
                      <ChevronDown size={15} style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 120ms" }} />
                    </button>
                    <div className="avatar sm navy"><UsersRound size={13} /></div>
                    <div className="team-head">
                      <div className="strong">{team.name}</div>
                      <div className="small muted">{team.description || "Sin descripción"} · Creado {timeAgo(team.createdAt)}</div>
                    </div>
                    <StatusPill tone="slate">{(team.members ?? []).length} miembros</StatusPill>
                    <button type="button" className="btn btn-sm" onClick={() => { setMemberTeam(team); setUserId(""); }}>
                      <UserPlus size={14} /> Añadir miembro
                    </button>
                    <button type="button" className="btn btn-sm btn-ghost btn-danger" onClick={() => setConfirm(team)} aria-label={`Eliminar ${team.name}`}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                  {open ? (
                    <div className="member-list">
                      {(team.members ?? []).length === 0 ? (
                        <div className="small muted" style={{ padding: "6px 0" }}>Este equipo todavía no tiene miembros.</div>
                      ) : (
                        (team.members ?? []).map((member) => (
                          <div className="member-row" key={member.id}>
                            <div className="avatar sm">{initials(userName(member.userId))}</div>
                            <span className="strong" style={{ flex: 1 }}>{userName(member.userId)}</span>
                            <StatusPill tone={member.role === "lead" ? "blue" : "neutral"}>
                              {member.role === "lead" ? "Responsable" : "Miembro"}
                            </StatusPill>
                          </div>
                        ))
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {creating ? (
        <Modal
          title="Nuevo equipo"
          onClose={() => setCreating(false)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setCreating(false)} disabled={busy}>Cancelar</button>
              <button type="button" className="btn btn-primary" onClick={() => void create()} disabled={busy || !name.trim()}>
                {busy ? <><span className="spinner" /> Creando…</> : "Crear equipo"}
              </button>
            </>
          }
        >
          <Field label="Nombre *">
            <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="Atención al cliente" />
          </Field>
          <Field label="Descripción">
            <textarea className="textarea" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Equipo encargado de…" />
          </Field>
        </Modal>
      ) : null}

      {memberTeam ? (
        <Modal
          title={`Añadir miembro a ${memberTeam.name}`}
          onClose={() => setMemberTeam(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setMemberTeam(null)} disabled={busy}>Cancelar</button>
              <button type="button" className="btn btn-primary" onClick={() => void addMember()} disabled={busy || !userId}>
                {busy ? <><span className="spinner" /> Añadiendo…</> : "Añadir"}
              </button>
            </>
          }
        >
          <Field label="Persona">
            <select className="select" value={userId} onChange={(event) => setUserId(event.target.value)}>
              <option value="">Selecciona una persona</option>
              {users.map((user) => <option key={user.id} value={user.id}>{user.name} · {user.email}</option>)}
            </select>
          </Field>
          <Field label="Rol en el equipo">
            <div className="row wrap">
              {(["member", "lead"] as const).map((role) => (
                <button
                  key={role}
                  type="button"
                  className={cn("filter", memberRole === role && "active")}
                  onClick={() => setMemberRole(role)}
                >
                  {role === "lead" ? "Responsable" : "Miembro"}
                </button>
              ))}
            </div>
          </Field>
        </Modal>
      ) : null}

      {confirm ? (
        <ConfirmDialog
          title="Eliminar equipo"
          message={`¿Eliminar el equipo ${confirm.name}? Los miembros no se borrarán, solo su asociación al equipo.`}
          busy={busy}
          onConfirm={() => void remove()}
          onCancel={() => setConfirm(null)}
        />
      ) : null}
      <Toast message={toast} />
    </div>
  );
}
