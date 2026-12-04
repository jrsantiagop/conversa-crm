"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Info,
  ShieldCheck,
  Webhook,
  Workflow,
  XCircle,
} from "lucide-react";
import type { WebhookEvent } from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";
import { EmptyState, ErrorState, Loading, PageHead, StatusPill } from "@/components/ui";

type IntegrationStatus = "connected" | "pending" | "error" | "coming_soon";

interface IntegrationSettingLite {
  key: string;
  status: IntegrationStatus;
  lastCheckedAt?: string;
  lastError?: string;
}

const STATUS_META: Record<IntegrationStatus, { label: string; tone: "green" | "amber" | "red" | "slate"; dot: string }> = {
  connected: { label: "Conectado y verificado", tone: "green", dot: "ok" },
  pending: { label: "Configuración pendiente", tone: "amber", dot: "warn" },
  error: { label: "Error de conexión", tone: "red", dot: "bad" },
  coming_soon: { label: "Disponible próximamente", tone: "slate", dot: "" },
};

export function AutomatizacionesClient() {
  const [events, setEvents] = useState<WebhookEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState("");
  const [integration, setIntegration] = useState<IntegrationSettingLite | null>(null);
  const [n8nLoading, setN8nLoading] = useState(true);

  const loadEvents = useCallback(() => {
    setEventsLoading(true);
    setEventsError("");
    fetch("/api/webhook-events")
      .then(async (response) => {
        if (!response.ok) throw new Error("No se pudieron cargar los eventos");
        return response.json() as Promise<WebhookEvent[] | { events: WebhookEvent[] }>;
      })
      .then((data) => setEvents(Array.isArray(data) ? data : Array.isArray(data?.events) ? data.events : []))
      .catch((err: unknown) => {
        setEventsError(err instanceof Error ? err.message : "Error al cargar eventos");
        setEvents([]);
      })
      .finally(() => setEventsLoading(false));
  }, []);

  const loadN8n = useCallback(() => {
    setN8nLoading(true);
    fetch("/api/integrations")
      .then(async (response) => {
        if (!response.ok) throw new Error("sin datos");
        return response.json() as Promise<IntegrationSettingLite[] | { integrations: IntegrationSettingLite[] }>;
      })
      .then((data) => {
        const list = Array.isArray(data) ? data : Array.isArray(data?.integrations) ? data.integrations : [];
        setIntegration(list.find((item) => item.key === "n8n") ?? null);
      })
      .catch(() =>
        fetch("/api/state")
          .then((response) => (response.ok ? response.json() : null))
          .then((data: { integrations?: IntegrationSettingLite[] } | null) => {
            setIntegration(data?.integrations?.find((item) => item.key === "n8n") ?? null);
          })
          .catch(() => setIntegration(null)),
      )
      .finally(() => setN8nLoading(false));
  }, []);

  useEffect(() => { loadEvents(); loadN8n(); }, [loadEvents, loadN8n]);

  const n8nMeta = integration ? STATUS_META[integration.status] ?? STATUS_META.pending : null;

  return (
    <div className="page">
      <PageHead
        title="Automatizaciones"
        description="Estado de la automatización y actividad real de los webhooks recibidos."
        actions={
          <button type="button" className="btn" onClick={() => { loadEvents(); loadN8n(); }} disabled={eventsLoading || n8nLoading}>
            Actualizar estado
          </button>
        }
      />

      <div className="grid" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)" }}>
        <div className="card info-card">
          <div className="info-title"><Workflow size={17} /> Estado de n8n</div>
          {n8nLoading ? (
            <Loading label="Consultando estado…" />
          ) : n8nMeta && integration ? (
            <>
              <div className="row wrap" style={{ marginBottom: 8 }}>
                <span className={cn("status-dot", n8nMeta.dot)} />
                <StatusPill tone={n8nMeta.tone}>{n8nMeta.label}</StatusPill>
              </div>
              <p className="info-text">
                {integration.lastCheckedAt
                  ? `Última verificación: ${timeAgo(integration.lastCheckedAt)}.`
                  : "No hay una verificación reciente registrada."}
              </p>
              {integration.lastError ? <p className="info-text" style={{ color: "var(--danger)" }}>{integration.lastError}</p> : null}
            </>
          ) : (
            <>
              <div className="row wrap" style={{ marginBottom: 8 }}>
                <span className="status-dot" />
                <StatusPill tone="neutral">Sin verificar</StatusPill>
              </div>
              <p className="info-text">
                No hay datos de conexión de n8n disponibles. Configura la integración y verifícala desde Integraciones antes de confiar en este estado.
              </p>
            </>
          )}
          <div className="divider" />
          <p className="info-text">
            n8n recibe los eventos del motor y puede redactar respuestas automáticas. Si una conversación está en modo humano, esas respuestas no se envían al cliente.
          </p>
          <Link href="/integraciones" className="small row" style={{ color: "var(--primary)", fontWeight: 600, marginTop: 10 }}>
            Ver integraciones <ArrowUpRight size={13} />
          </Link>
        </div>

        <div className="card info-card">
          <div className="info-title"><ShieldCheck size={17} /> Modo humano</div>
          <p className="info-text">
            Cada conversación tiene un modo. En <strong>automático</strong> el motor puede sugerir y enviar respuestas.
            En <strong>humano</strong> se bloquean las respuestas automáticas y solo tu equipo escribe al cliente.
          </p>
          <ol className="step-list">
            <li>Abre una conversación en la bandeja.</li>
            <li>Selecciona «Automático» o «Humano» en la cabecera.</li>
            <li>El cambio se guarda al instante en la conversación.</li>
          </ol>
          <Link href="/inbox" className="small row" style={{ color: "var(--primary)", fontWeight: 600, marginTop: 12 }}>
            Ir a la bandeja <ArrowUpRight size={13} />
          </Link>
        </div>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <div className="card-head">
          <div>
            <h2 className="card-title">Eventos de webhook recientes</h2>
            <p className="card-desc">Registro real de entregas recibidas por el sistema</p>
          </div>
          <button type="button" className="btn btn-sm" onClick={loadEvents} disabled={eventsLoading}>
            <Webhook size={14} /> Actualizar
          </button>
        </div>
        {eventsError ? <div style={{ padding: "14px 16px 0" }}><ErrorState message={eventsError} onRetry={loadEvents} /></div> : null}
        {eventsLoading ? (
          <Loading label="Cargando eventos…" />
        ) : events.length === 0 ? (
          <EmptyState icon={Webhook} title="Sin eventos de webhook" description="Cuando un canal reciba un mensaje o un evento externo, aparecerá aquí." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Evento</th><th>Origen</th><th>Estado</th><th>Fecha</th><th>Detalle</th></tr>
              </thead>
              <tbody>
                {events.slice(0, 40).map((event) => (
                  <tr key={event.id}>
                    <td className="strong mono small">{event.event}</td>
                    <td className="small">{event.source}</td>
                    <td>
                      <StatusPill
                        tone={event.status === "delivered" ? "green" : event.status === "failed" ? "red" : "amber"}
                        dot
                      >
                        {event.status === "delivered" ? <CheckCircle2 size={12} /> : event.status === "failed" ? <XCircle size={12} /> : <Clock3 size={12} />}
                        {event.status === "delivered" ? "Entregado" : event.status === "failed" ? "Fallido" : "Pendiente"}
                      </StatusPill>
                    </td>
                    <td className="small muted">{timeAgo(event.createdAt)}</td>
                    <td className="small muted ellipsis" style={{ maxWidth: 220 }}>{event.error ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="info-banner" style={{ marginTop: 18 }}>
        <Info size={15} style={{ flex: "0 0 15px", marginTop: 2 }} />
        <span>
          Los estados mostrados proceden de los endpoints del servidor. Si un sistema no está configurado, se muestra como «Sin verificar» o «Configuración pendiente», nunca como conectado.
        </span>
      </div>
    </div>
  );
}
