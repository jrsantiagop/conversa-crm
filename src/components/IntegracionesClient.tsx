"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  Code2,
  Copy,
  ExternalLink,
  Facebook,
  Globe,
  Instagram,
  Mail,
  MessageCircle,
  Phone,
  PlugZap,
  Send,
  Settings2,
  Smartphone,
  Webhook,
  Workflow,
} from "lucide-react";
import type { ChannelDefinition, IntegrationStatus, WebhookEvent } from "@/lib/types";
import type { InboxView } from "@/lib/view-types";
import { cn, timeAgo } from "@/lib/utils";
import { Loading, PageHead, StatusPill, Toast, useToast } from "@/components/ui";

const ICONS: Record<string, typeof Globe> = {
  widget: Globe,
  whatsapp: MessageCircle,
  telegram: Send,
  instagram: Instagram,
  messenger: Facebook,
  email: Mail,
  sms: Smartphone,
  voice: Phone,
  api: Code2,
};

const COMING_SOON = new Set(["whatsapp", "instagram", "messenger", "email"]);
const ORDER = ["telegram", "api", "widget", "whatsapp", "instagram", "messenger", "email", "sms", "voice"];

interface SettingLite {
  key: string;
  status: IntegrationStatus;
  lastCheckedAt?: string;
  lastError?: string;
}

const STATUS_TEXT: Record<IntegrationStatus, { label: string; tone: "green" | "amber" | "red" | "slate"; dot: string }> = {
  connected: { label: "Conectado y verificado", tone: "green", dot: "ok" },
  pending: { label: "Configuración pendiente", tone: "amber", dot: "warn" },
  error: { label: "Error de conexión", tone: "red", dot: "bad" },
  coming_soon: { label: "Disponible próximamente", tone: "slate", dot: "" },
};

export function IntegracionesClient({
  definitions,
  initialInboxes,
}: {
  definitions: ChannelDefinition[];
  initialInboxes: InboxView[];
}) {
  const router = useRouter();
  const { toast, notify } = useToast();
  const [inboxes, setInboxes] = useState(initialInboxes);
  const [settings, setSettings] = useState<SettingLite[]>([]);
  const [events, setEvents] = useState<WebhookEvent[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [clearing, setClearing] = useState<Record<string, string[]>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");

  useEffect(() => setOrigin(window.location.origin), []);

  useEffect(() => {
    let alive = true;
    fetch("/api/integrations")
      .then(async (response) => {
        if (!response.ok) throw new Error("sin datos");
        return response.json() as Promise<SettingLite[] | { integrations: SettingLite[] }>;
      })
      .then((data) => {
        const list = Array.isArray(data) ? data : Array.isArray(data?.integrations) ? data.integrations : [];
        if (alive) setSettings(list);
      })
      .catch(() => {
        fetch("/api/state")
          .then((response) => (response.ok ? response.json() : null))
          .then((data: { integrations?: SettingLite[] } | null) => {
            if (alive && data?.integrations) setSettings(data.integrations);
          })
          .catch(() => undefined);
      })
      .finally(() => { if (alive) setLoadingMeta(false); });

    fetch("/api/webhook-events")
      .then(async (response) => (response.ok ? response.json() : []))
      .then((data: WebhookEvent[] | { events: WebhookEvent[] }) => {
        if (alive) setEvents(Array.isArray(data) ? data : Array.isArray(data?.events) ? data.events : []);
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const deliveredSources = useMemo(
    () => new Set(events.filter((event) => event.status === "delivered").map((event) => event.source)),
    [events],
  );
  const failedSources = useMemo(
    () => new Set(events.filter((event) => event.status === "failed").map((event) => event.source)),
    [events],
  );
  const settingFor = (key: string) => settings.find((item) => item.key === key) ?? null;

  function inboxFor(channel: string) {
    return inboxes.find((inbox) => inbox.channel === channel);
  }

  function statusOf(channel: string, definition?: ChannelDefinition): IntegrationStatus {
    const setting = settingFor(channel);
    if (setting?.status === "error") return "error";
    if (setting?.status === "connected") return "connected";
    if (channel === "n8n") return setting?.status ?? "pending";
    if (channel === "webhooks") {
      if (events.some((event) => event.status === "delivered")) return "connected";
      if (events.length > 0 && events.every((event) => event.status === "failed")) return "error";
      return "pending";
    }
    const inbox = inboxFor(channel);
    if (!inbox) return COMING_SOON.has(channel) ? "coming_soon" : "pending";
    const required = definition?.fields.filter((field) => field.required).map((field) => field.key) ?? [];
    const configured = inbox.enabled && required.every((key) => inbox.credentialKeys.includes(key));
    if (!configured) return COMING_SOON.has(channel) && inbox.credentialKeys.length === 0 ? "coming_soon" : "pending";
    if (deliveredSources.has(channel)) return "connected";
    return "pending";
  }

  function setDraft(key: string, value: string) {
    setDrafts((current) => ({ ...current, [key]: value }));
  }

  function toggleClear(key: string, fieldKey: string) {
    setClearing((current) => {
      const list = current[key] ?? [];
      return { ...current, [key]: list.includes(fieldKey) ? list.filter((item) => item !== fieldKey) : [...list, fieldKey] };
    });
  }

  async function save(definition: ChannelDefinition) {
    const inbox = inboxFor(definition.type);
    if (!inbox) return;
    setSaving(inbox.id);
    try {
      const credentials: Record<string, string> = {};
      for (const field of definition.fields) {
        const value = drafts[`${inbox.id}:${field.key}`];
        if (value && value.trim()) credentials[field.key] = value.trim();
      }
      const response = await fetch("/api/integrations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          inboxId: inbox.id,
          enabled: inbox.enabled,
          credentials,
          clear: clearing[inbox.id] ?? [],
        }),
      });
      const data = (await response.json()) as { inbox?: InboxView; error?: string };
      if (!response.ok || !data.inbox) throw new Error(data.error ?? "No se pudo guardar");
      setInboxes((current) => current.map((item) => (item.id === inbox.id ? { ...item, ...data.inbox } : item)));
      setDrafts({});
      setClearing({});
      setExpanded(null);
      notify(`${definition.name} guardado`, "success");
      router.refresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : "No se pudo guardar", "error");
    } finally {
      setSaving(null);
    }
  }

  function toggleEnabled(inboxId: string) {
    setInboxes((current) => current.map((item) => item.id === inboxId ? { ...item, enabled: !item.enabled } : item));
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify("Copiado al portapapeles", "success");
    } catch {
      notify("No se pudo copiar", "error");
    }
  }

  function statusPill(channel: string, definition?: ChannelDefinition) {
    const status = statusOf(channel, definition);
    const meta = STATUS_TEXT[status];
    return (
      <div className="channel-status">
        <span className={cn("status-dot", meta.dot)} />
        <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
      </div>
    );
  }

  const sortedDefinitions = definitions
    .slice()
    .sort((a, b) => {
      const ai = ORDER.indexOf(a.type);
      const bi = ORDER.indexOf(b.type);
      return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
    });

  return (
    <div className="page">
      <PageHead
        title="Integraciones"
        description="Conecta tus canales. Los estados se calculan con la configuración guardada y los eventos reales recibidos."
        actions={
          <Link href="/automatizaciones" className="btn">
            <Workflow size={15} /> Automatizaciones
          </Link>
        }
      />

      <div className="card pad" style={{ marginBottom: 18 }}>
        <div className="strong" style={{ marginBottom: 6 }}>Cómo conectar un canal</div>
        <ol className="muted small" style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8 }}>
          <li>Guarda los identificadores y tokens del proveedor y activa el canal.</li>
          <li>Copia la URL del webhook y regístrala en el panel del proveedor.</li>
          <li>Envía un mensaje de prueba: el estado pasa a «Conectado y verificado» cuando llega un evento entregado.</li>
        </ol>
      </div>

      <div className="priority-label">Prioridad de conexión</div>
      <div className="channel-grid" style={{ marginBottom: 24 }}>
        {/* n8n */}
        <div className="card channel-card">
          <div className="channel-head">
            <div className="channel-icon"><Workflow size={18} /></div>
            <div style={{ flex: 1 }}>
              <h3 className="channel-title">n8n</h3>
              <div className="channel-sub">Automatización y respuestas</div>
            </div>
          </div>
          {statusPill("n8n")}
          <p className="channel-desc">
            Motor de automatización externo. Su estado se lee de la configuración guardada; nunca se simula una conexión.
          </p>
          {settingFor("n8n")?.lastError ? (
            <div className="error-banner" style={{ marginBottom: 10 }}>{settingFor("n8n")?.lastError}</div>
          ) : null}
          <div className="channel-actions">
            <Link href="/automatizaciones" className="btn btn-sm">Ver estado y eventos <ExternalLink size={13} /></Link>
          </div>
        </div>

        {/* Webhooks */}
        <div className="card channel-card">
          <div className="channel-head">
            <div className="channel-icon"><Webhook size={18} /></div>
            <div style={{ flex: 1 }}>
              <h3 className="channel-title">Webhooks</h3>
              <div className="channel-sub">Recepción de eventos externos</div>
            </div>
          </div>
          {statusPill("webhooks")}
          <p className="channel-desc">
            {events.length === 0
              ? "Todavía no se ha recibido ningún evento. El estado cambiará cuando haya entregas reales."
              : `${events.length} eventos registrados · ${events.filter((event) => event.status === "delivered").length} entregados · ${events.filter((event) => event.status === "failed").length} fallidos.`}
          </p>
          {events.length ? (
            <div className="small muted">Último evento: {timeAgo(events[0].createdAt)}</div>
          ) : null}
          <div className="channel-actions">
            <Link href="/automatizaciones" className="btn btn-sm">Ver eventos <ExternalLink size={13} /></Link>
          </div>
        </div>
      </div>

      <div className="priority-label">Canales de mensajería</div>
      <div className="channel-grid">
        {sortedDefinitions.map((definition) => {
          const inbox = inboxFor(definition.type);
          const Icon = ICONS[definition.type] ?? MessageCircle;
          const webhook = origin ? `${origin}/api/webhooks/${definition.type}` : `/api/webhooks/${definition.type}`;
          const status = statusOf(definition.type, definition);
          const isComingSoon = status === "coming_soon";
          const canConfigure = Boolean(inbox) && !isComingSoon;
          const clearList = clearing[inbox?.id ?? ""] ?? [];
          return (
            <div className="card channel-card" key={definition.type}>
              <div className="channel-head">
                <div className="channel-icon"><Icon size={18} /></div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h3 className="channel-title">{definition.name}</h3>
                  <div className="channel-sub">{definition.type}</div>
                </div>
                {canConfigure && inbox ? (
                  <button
                    type="button"
                    className={cn("filter", inbox.enabled && "active")}
                    onClick={() => toggleEnabled(inbox.id)}
                    title={inbox.enabled ? "Desactivar canal" : "Activar canal"}
                  >
                    {inbox.enabled ? "Activo" : "Inactivo"}
                  </button>
                ) : null}
              </div>

              {statusPill(definition.type, definition)}
              {status === "pending" && inbox && inbox.enabled && definition.fields.some((field) => field.required && !inbox.credentialKeys.includes(field.key)) ? (
                <div className="small muted" style={{ marginTop: -4, marginBottom: 8 }}>
                  Faltan campos obligatorios para verificar este canal.
                </div>
              ) : null}
              {status === "pending" && inbox && inbox.enabled && definition.fields.filter((field) => field.required).every((field) => inbox.credentialKeys.includes(field.key)) && !deliveredSources.has(definition.type) ? (
                <div className="small muted" style={{ marginTop: -4, marginBottom: 8 }}>
                  Credenciales guardadas. Pendiente de un evento de prueba.
                </div>
              ) : null}
              {failedSources.has(definition.type) ? (
                <div className="small" style={{ color: "var(--danger)", marginTop: -4, marginBottom: 8 }}>Hay eventos fallidos recientes.</div>
              ) : null}

              <p className="channel-desc">{definition.description}</p>

              {definition.docsUrl?.startsWith("http") ? (
                <a className="small row" style={{ color: "var(--primary)", fontWeight: 600, marginBottom: 10 }} href={definition.docsUrl} target="_blank" rel="noreferrer">
                  Documentación oficial <ExternalLink size={12} />
                </a>
              ) : null}

              {canConfigure && inbox ? (
                <>
                  <div className="field">
                    <span className="label">URL del webhook</span>
                    <div className="row">
                      <div className="webhook-box" style={{ flex: 1 }}>{webhook}</div>
                      <button type="button" className="btn btn-icon btn-sm" title="Copiar URL" onClick={() => void copy(webhook)}>
                        <Copy size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="channel-actions">
                    <button type="button" className="btn btn-sm" onClick={() => setExpanded(expanded === inbox.id ? null : inbox.id)}>
                      <Settings2 size={14} /> {expanded === inbox.id ? "Ocultar campos" : "Configurar campos"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={saving === inbox.id}
                      onClick={() => void save(definition)}
                    >
                      <Check size={14} /> {saving === inbox.id ? "Guardando…" : "Guardar"}
                    </button>
                  </div>

                  {expanded === inbox.id ? (
                    <div className="config-fields">
                      {definition.fields.map((field) => {
                        const configured = inbox.credentialKeys.includes(field.key) && !clearList.includes(field.key);
                        const draftKey = `${inbox.id}:${field.key}`;
                        return (
                          <div className="field" key={field.key}>
                            <div className="row" style={{ justifyContent: "space-between" }}>
                              <label className="label" htmlFor={draftKey} style={{ marginBottom: 3 }}>
                                {field.label}{field.required ? " *" : ""}
                              </label>
                              {configured ? (
                                <button type="button" className="btn btn-sm btn-ghost btn-danger" onClick={() => toggleClear(inbox.id, field.key)}>
                                  {clearList.includes(field.key) ? "Restaurar" : "Limpiar"}
                                </button>
                              ) : null}
                            </div>
                            <input
                              id={draftKey}
                              className="input"
                              type={field.type === "password" ? "password" : "text"}
                              placeholder={configured ? "Configurado · dejar vacío para conservar" : field.placeholder}
                              value={drafts[draftKey] ?? ""}
                              onChange={(event) => setDraft(draftKey, event.target.value)}
                            />
                            {field.help ? <div className="help">{field.help}</div> : null}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="small muted">
                  {isComingSoon
                    ? "La conexión con este proveedor estará disponible próximamente. No se muestra como conectado sin configuración real."
                    : "Canal no disponible en este espacio."}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {loadingMeta ? <div style={{ marginTop: 12 }}><Loading label="Verificando estados con el servidor…" /></div> : null}
      <Toast message={toast} />
    </div>
  );
}
