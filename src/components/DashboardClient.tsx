"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Inbox,
  MessageSquare,
  PlugZap,
  TrendingUp,
  Users,
} from "lucide-react";
import type { ChannelType } from "@/lib/types";
import { CHANNEL_LABELS, timeAgo, truncate } from "@/lib/utils";
import { EmptyState, ErrorState, Loading, PageHead, StatusPill } from "@/components/ui";

interface DashboardData {
  counts: {
    contacts: number;
    open: number;
    pending: number;
    resolved: number;
    leads: number;
    messages: number;
  };
  byChannel: Array<{ channel: string; count: number }>;
  recent: Array<{
    id: string;
    channel: string;
    status: string;
    contact?: { name?: string };
    contactName?: string;
    lastMessage?: { body?: string };
    lastMessageAt?: string;
  }>;
}

const EMPTY_COUNTS: DashboardData["counts"] = {
  contacts: 0,
  open: 0,
  pending: 0,
  resolved: 0,
  leads: 0,
  messages: 0,
};

export function DashboardClient() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    fetch("/api/dashboard")
      .then(async (response) => {
        if (!response.ok) throw new Error("No se pudieron cargar las métricas");
        return response.json() as Promise<DashboardData>;
      })
      .then((payload) => {
        setData({
          counts: { ...EMPTY_COUNTS, ...(payload.counts ?? {}) },
          byChannel: Array.isArray(payload.byChannel) ? payload.byChannel : [],
          recent: Array.isArray(payload.recent) ? payload.recent : [],
        });
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Error al cargar el dashboard");
        setData(null);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => load(), [load]);

  const counts = data?.counts ?? EMPTY_COUNTS;
  const metrics = [
    { label: "Contactos", value: counts.contacts, icon: Users, foot: "En tu espacio de trabajo" },
    { label: "Conversaciones abiertas", value: counts.open, icon: Inbox, foot: "Requieren atención" },
    { label: "Pendientes", value: counts.pending, icon: Clock3, foot: "En espera de respuesta" },
    { label: "Resueltas", value: counts.resolved, icon: CheckCircle2, foot: "Cerradas correctamente" },
    { label: "Leads", value: counts.leads, icon: TrendingUp, foot: "Oportunidades registradas" },
    { label: "Mensajes", value: counts.messages, icon: MessageSquare, foot: "Historial acumulado" },
  ];

  const maxChannel = Math.max(1, ...(data?.byChannel ?? []).map((item) => item.count));
  const hasActivity = Object.values(counts).some((value) => value > 0) || (data?.recent?.length ?? 0) > 0;

  return (
    <div className="page">
      <PageHead
        title="Dashboard"
        description="Actividad real de tu espacio de trabajo, actualizada desde el servidor."
        actions={
          <>
            <Link href="/inbox" className="btn btn-primary">
              <Inbox size={15} /> Ir a la bandeja
            </Link>
            <button type="button" className="btn" onClick={load} disabled={loading}>
              Actualizar
            </button>
          </>
        }
      />

      {error ? <ErrorState message={error} onRetry={load} /> : null}

      {loading ? (
        <div className="grid" style={{ gridTemplateColumns: "repeat(3, minmax(0,1fr))" }}>
          {[0, 1, 2, 3, 4, 5].map((key) => (
            <div className="card pad" key={key}>
              <div className="skeleton skeleton-line" style={{ width: "55%" }} />
              <div className="skeleton skeleton-line" style={{ height: 26, width: "35%" }} />
              <div className="skeleton skeleton-line" style={{ width: "70%" }} />
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="metric-grid">
            {metrics.map(({ label, value, icon: Icon, foot }) => (
              <div className="card metric" key={label}>
                <div className="metric-top">
                  <span className="metric-label">{label}</span>
                  <span className="metric-icon"><Icon size={15} /></span>
                </div>
                <div className="metric-value">{value.toLocaleString("es-ES")}</div>
                <div className="metric-foot">{foot}</div>
              </div>
            ))}
          </div>

          {!hasActivity ? (
            <div className="card" style={{ marginBottom: 18 }}>
              <EmptyState
                icon={Inbox}
                title="Todavía no hay actividad"
                description="Cuando conectes un canal o crees contactos, aquí aparecerán las métricas en tiempo real."
                action={
                  <div className="row wrap" style={{ justifyContent: "center" }}>
                    <Link href="/integraciones" className="btn btn-primary btn-sm">
                      <PlugZap size={14} /> Conectar canales
                    </Link>
                    <Link href="/contactos" className="btn btn-sm">Crear contacto</Link>
                  </div>
                }
              />
            </div>
          ) : null}

          <div className="grid" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.25fr)" }}>
            <div className="card">
              <div className="card-head">
                <div>
                  <h2 className="card-title">Actividad por canal</h2>
                  <p className="card-desc">Distribución de conversaciones</p>
                </div>
              </div>
              <div className="card-body">
                {(data?.byChannel ?? []).length === 0 ? (
                  <EmptyState title="Sin datos por canal" description="Aún no hay conversaciones registradas." />
                ) : (
                  (data?.byChannel ?? []).map((item) => (
                    <div className="bar-row" key={item.channel}>
                      <span className="bar-label ellipsis">
                        {CHANNEL_LABELS[item.channel as ChannelType] ?? item.channel}
                      </span>
                      <div className="bar-track">
                        <div className="bar-fill" style={{ width: `${Math.max(4, (item.count / maxChannel) * 100)}%` }} />
                      </div>
                      <span className="bar-count">{item.count}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="card">
              <div className="card-head">
                <div>
                  <h2 className="card-title">Conversaciones recientes</h2>
                  <p className="card-desc">Últimos mensajes de tu equipo</p>
                </div>
                <Link href="/inbox" className="small row" style={{ color: "var(--primary)", fontWeight: 600 }}>
                  Ver bandeja <ArrowUpRight size={13} />
                </Link>
              </div>
              {(data?.recent ?? []).length === 0 ? (
                <EmptyState
                  icon={MessageSquare}
                  title="Sin conversaciones recientes"
                  description="Las conversaciones aparecerán aquí en cuanto llegue el primer mensaje."
                />
              ) : (
                <div>
                  {(data?.recent ?? []).map((conversation) => {
                    const name = conversation.contact?.name || conversation.contactName || "Contacto";
                    return (
                      <Link className="recent-row" href={`/inbox?conversation=${encodeURIComponent(conversation.id)}`} key={conversation.id}>
                        <div style={{ minWidth: 0 }}>
                          <div className="strong ellipsis">{name}</div>
                          <div className="muted ellipsis" style={{ fontSize: 11 }}>
                            {truncate(conversation.lastMessage?.body ?? "Sin mensajes", 72)}
                          </div>
                        </div>
                        <span className="small muted ellipsis">
                          {CHANNEL_LABELS[conversation.channel as ChannelType] ?? conversation.channel}
                        </span>
                        <StatusPill tone={conversation.status === "resolved" ? "green" : conversation.status === "pending" ? "amber" : "blue"}>
                          {conversation.status === "resolved" ? "Resuelta" : conversation.status === "pending" ? "Pendiente" : "Abierta"}
                        </StatusPill>
                        <span className="small muted">{timeAgo(conversation.lastMessageAt)}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
