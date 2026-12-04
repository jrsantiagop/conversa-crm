"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Inbox,
  LockKeyhole,
  Mail,
  MessageCircle,
  Phone,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Tag,
  UserRound,
  Webhook,
} from "lucide-react";
import type {
  ChannelType,
  Conversation,
  InternalNote,
  Message,
  Tag as TagRecord,
} from "@/lib/types";
import type { ConversationView } from "@/lib/view-types";
import { CHANNEL_LABELS, STATUS_LABELS, cn, initials, timeAgo, truncate } from "@/lib/utils";
import { EmptyState, ErrorState, Loading, StatusPill, Toast, useToast } from "@/components/ui";

type Filter = "all" | "open" | "pending" | "unread" | "resolved";

interface Suggestion {
  body: string;
  confidence: number;
  source: string;
  shouldHandoff: boolean;
}

interface InboxUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface ContactDraft {
  name: string;
  email: string;
  phone: string;
  company: string;
  commercialStatus: string;
}

const CHANNEL_ICON: Record<ChannelType, typeof MessageCircle> = {
  widget: MessageCircle,
  whatsapp: MessageCircle,
  telegram: Send,
  instagram: MessageCircle,
  messenger: MessageCircle,
  email: Mail,
  sms: MessageCircle,
  voice: Phone,
  api: Webhook,
};

const COMMERCIAL_STATUSES = ["Lead", "Contactado", "Oportunidad", "Cliente", "Sin estado"];

function formatDate(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("es-ES", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function InboxClient({
  conversations: initialConversations,
  counts,
  users,
}: {
  conversations: ConversationView[];
  counts: { open: number; pending: number; resolved: number; unread: number; contacts: number };
  users: InboxUser[];
}) {
  const router = useRouter();
  const { toast, notify } = useToast();
  const [conversations, setConversations] = useState(initialConversations);
  const [selectedId, setSelectedId] = useState<string | null>(initialConversations[0]?.id ?? null);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"reply" | "notes">("reply");
  const [messages, setMessages] = useState<Message[]>([]);
  const [messagesState, setMessagesState] = useState<"idle" | "loading" | "error">("idle");
  const [messagesVersion, setMessagesVersion] = useState(0);
  const [notes, setNotes] = useState<InternalNote[]>([]);
  const [noteDraft, setNoteDraft] = useState("");
  const [reply, setReply] = useState("");
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [tags, setTags] = useState<TagRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<ContactDraft | null>(null);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("conversation");
    if (id && initialConversations.some((item) => item.id === id)) setSelectedId(id);
  }, [initialConversations]);

  useEffect(() => {
    fetch("/api/tags")
      .then((response) => (response.ok ? response.json() : []))
      .then((data: TagRecord[] | { tags: TagRecord[] }) => {
        setTags(Array.isArray(data) ? data : Array.isArray(data?.tags) ? data.tags : []);
      })
      .catch(() => setTags([]));
  }, []);

  useEffect(() => {
    setNoteDraft("");
    setSuggestion(null);
    setTab("reply");
    if (!selectedId) {
      setMessages([]);
      setNotes([]);
      setDraft(null);
      return;
    }
    let alive = true;
    setMessagesState("loading");
    fetch(`/api/conversations/${selectedId}/messages`)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("No se pudo cargar"))))
      .then((data: Message[] | { messages: Message[] }) => {
        if (!alive) return;
        setMessages(Array.isArray(data) ? data : Array.isArray(data?.messages) ? data.messages : []);
        setMessagesState("idle");
      })
      .catch(() => { if (alive) setMessagesState("error"); });

    fetch(`/api/conversations/${selectedId}/notes`)
      .then((response) => (response.ok ? response.json() : []))
      .then((data: InternalNote[] | { notes: InternalNote[] }) => {
        if (alive) setNotes(Array.isArray(data) ? data : Array.isArray(data?.notes) ? data.notes : []);
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [selectedId, messagesVersion]);

  const selected = conversations.find((item) => item.id === selectedId) ?? null;

  useEffect(() => {
    if (!selected) { setDraft(null); return; }
    const attributes = selected.contact.attributes ?? {};
    setDraft({
      name: selected.contact.name ?? "",
      email: selected.contact.email ?? "",
      phone: selected.contact.phone ?? "",
      company: typeof attributes.company === "string" ? attributes.company : "",
      commercialStatus: typeof attributes.commercialStatus === "string" ? attributes.commercialStatus : "Lead",
    });
  }, [selected?.id, selected?.contact.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return conversations.filter((conversation) => {
      if (filter === "unread" && !conversation.unread) return false;
      if (filter !== "all" && filter !== "unread" && conversation.status !== filter) return false;
      if (!query) return true;
      return (
        conversation.contact.name.toLowerCase().includes(query) ||
        (conversation.lastMessage?.body ?? "").toLowerCase().includes(query) ||
        conversation.labels.some((label) => label.toLowerCase().includes(query))
      );
    });
  }, [conversations, filter, search]);

  async function patchConversation(partial: Partial<Conversation>, idOverride?: string) {
    const target = conversations.find((item) => item.id === (idOverride ?? selected?.id));
    if (!target) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/conversations/${target.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(partial),
      });
      if (!response.ok) throw new Error("No se pudo actualizar");
      const updated = (await response.json()) as Conversation;
      setConversations((current) =>
        current.map((item) => (item.id === target.id ? { ...item, ...updated } : item)),
      );
    } catch {
      notify("No se pudo actualizar la conversación", "error");
    } finally {
      setBusy(false);
    }
  }

  async function sendReply(override?: string) {
    const text = (override ?? reply).trim();
    if (!text || !selected || busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/conversations/${selected.id}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: text }),
      });
      const data = (await response.json()) as {
        message?: Message;
        delivery?: { delivered: boolean; error?: string };
        error?: string;
      };
      if (!response.ok || !data.message) throw new Error(data.error ?? "Error al enviar");
      setMessages((current) => [...current, data.message as Message]);
      setReply("");
      setSuggestion(null);
      notify(
        data.delivery?.delivered
          ? "Respuesta enviada por el canal"
          : `Guardada localmente · ${data.delivery?.error ?? "canal no conectado"}`,
        data.delivery?.delivered ? "success" : "default",
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : "No se pudo enviar", "error");
    } finally {
      setBusy(false);
    }
  }

  async function suggestReply() {
    if (!selected || busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/conversations/${selected.id}/suggest`, { method: "POST" });
      const data = (await response.json()) as { reply?: Suggestion; error?: string };
      if (!response.ok || !data.reply) throw new Error(data.error ?? "No se pudo sugerir");
      setSuggestion(data.reply);
      setTab("reply");
    } catch (error) {
      notify(error instanceof Error ? error.message : "No se pudo sugerir", "error");
    } finally {
      setBusy(false);
    }
  }

  async function saveNote() {
    if (!selected || !noteDraft.trim() || busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/conversations/${selected.id}/notes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: noteDraft.trim() }),
      });
      if (!response.ok) throw new Error("No se pudo guardar la nota");
      const created = (await response.json()) as InternalNote;
      setNotes((current) => [...current, created]);
      setNoteDraft("");
      notify("Nota interna guardada", "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "No se pudo guardar la nota", "error");
    } finally {
      setBusy(false);
    }
  }

  async function saveContact() {
    if (!selected || !draft) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/contacts/${selected.contact.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: draft.name,
          email: draft.email,
          phone: draft.phone,
          attributes: {
            ...(selected.contact.attributes ?? {}),
            company: draft.company,
            commercialStatus: draft.commercialStatus,
          },
        }),
      });
      if (!response.ok) throw new Error("No se pudo guardar el contacto");
      const payload = (await response.json()) as { contact?: ConversationView["contact"] } & ConversationView["contact"];
      const saved = payload.contact ?? payload;
      setConversations((current) =>
        current.map((item) =>
          item.id === selected.id ? { ...item, contact: { ...item.contact, ...saved } } : item,
        ),
      );
      notify("Contacto guardado", "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "No se pudo guardar el contacto", "error");
    } finally {
      setBusy(false);
    }
  }

  function toggleLabel(labelId: string) {
    if (!selected) return;
    const next = selected.labels.includes(labelId)
      ? selected.labels.filter((item) => item !== labelId)
      : [...selected.labels, labelId];
    void patchConversation({ labels: next });
  }

  const otherConversations = selected
    ? conversations.filter((item) => item.contactId === selected.contactId && item.id !== selected.id)
    : [];
  const visibleAttributes = selected
    ? Object.entries(selected.contact.attributes ?? {}).filter(
        ([key]) => !["company", "commercialStatus", "tags"].includes(key),
      )
    : [];

  return (
    <div className="page compact">
      <div className="page-head" style={{ marginBottom: 14 }}>
        <div>
          <h1 className="page-title">Bandeja de entrada</h1>
          <p className="page-desc">
            {counts.open} abiertas · {counts.pending} pendientes · {counts.unread} sin leer · {counts.contacts} contactos
          </p>
        </div>
      </div>

      <div className="inbox-layout">
        {/* ---------- Panel izquierdo ---------- */}
        <section className="inbox-panel list">
          <div className="panel-head">
            <div className="panel-title">
              <span>Conversaciones</span>
              <span className="badge">{filtered.length}</span>
            </div>
            <div className="panel-tools">
              <div className="search-wrap">
                <Search size={14} className="search-icon" />
                <input
                  className="input"
                  placeholder="Buscar por nombre, mensaje o etiqueta…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
              <div className="filters" style={{ marginTop: 9 }}>
                {(["all", "open", "pending", "unread", "resolved"] as Filter[]).map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={cn("filter", filter === item && "active")}
                    onClick={() => setFilter(item)}
                  >
                    {item === "all" ? "Todas" : item === "unread" ? "No leídas" : STATUS_LABELS[item]}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="conv-list">
            {filtered.length === 0 ? (
              <EmptyState
                icon={Inbox}
                title="Sin conversaciones"
                description="No hay resultados para este filtro o todavía no ha llegado ningún mensaje."
              />
            ) : (
              filtered.map((conversation) => {
                const Icon = CHANNEL_ICON[conversation.channel] ?? MessageCircle;
                return (
                  <button
                    key={conversation.id}
                    type="button"
                    className={cn("conv-item", selectedId === conversation.id && "selected")}
                    onClick={() => {
                      setSelectedId(conversation.id);
                      if (conversation.unread) void patchConversation({ unread: false }, conversation.id);
                    }}
                  >
                    <div className="conv-top">
                      <div className="avatar sm">{initials(conversation.contact.name)}</div>
                      <div className="conv-name ellipsis">{conversation.contact.name}</div>
                      <Icon size={13} className="faint" />
                      {conversation.unread ? <span className="unread-mark" /> : null}
                    </div>
                    <div className="conv-preview ellipsis">
                      {conversation.lastMessage?.body || "Sin mensajes todavía"}
                    </div>
                    <div className="conv-meta">
                      <span className="badge badge-slate">{CHANNEL_LABELS[conversation.channel]}</span>
                      <span className={cn(conversation.status === "resolved" && "badge badge-green")}>
                        {STATUS_LABELS[conversation.status]}
                      </span>
                      {conversation.labels.slice(0, 1).map((label) => (
                        <span className="badge badge-blue" key={label}>{label}</span>
                      ))}
                      <span style={{ marginLeft: "auto" }}>{timeAgo(conversation.lastMessageAt)}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* ---------- Panel central ---------- */}
        <section className="inbox-panel">
          {!selected ? (
            <EmptyState
              icon={MessageCircle}
              title="Selecciona una conversación"
              description="Elige una conversación de la lista para ver el historial completo y responder."
            />
          ) : (
            <>
              <div className="chat-head">
                <div className="avatar">{initials(selected.contact.name)}</div>
                <div style={{ minWidth: 0 }}>
                  <div className="chat-name">{selected.contact.name}</div>
                  <div className="chat-sub ellipsis">
                    {CHANNEL_LABELS[selected.channel]} · {STATUS_LABELS[selected.status]}
                    {selected.labels.length ? ` · ${selected.labels.join(", ")}` : ""}
                  </div>
                </div>
                <div className="chat-actions">
                  <select
                    className="select deal-select"
                    aria-label="Prioridad"
                    value={selected.priority}
                    disabled={busy}
                    onChange={(event) => patchConversation({ priority: event.target.value as Conversation["priority"] })}
                  >
                    <option value="low">Baja</option>
                    <option value="normal">Normal</option>
                    <option value="high">Alta</option>
                    <option value="urgent">Urgente</option>
                  </select>
                  <select
                    className="select deal-select"
                    aria-label="Modo de automatización"
                    value={selected.mode ?? "automatic"}
                    disabled={busy}
                    onChange={(event) => patchConversation({ mode: event.target.value as Conversation["mode"] })}
                  >
                    <option value="automatic">Automático</option>
                    <option value="human">Humano</option>
                  </select>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() =>
                      patchConversation({ status: selected.status === "resolved" ? "open" : "resolved" })
                    }
                  >
                    {selected.status === "resolved" ? <RotateCcw size={14} /> : <CheckCircle2 size={14} />}
                    {selected.status === "resolved" ? "Reabrir" : "Resolver"}
                  </button>
                </div>
              </div>

              {tab === "reply" ? (
                <div className="messages">
                  {messagesState === "loading" ? <Loading label="Cargando historial…" /> : null}
                  {messagesState === "error" ? (
                    <ErrorState message="No se pudo cargar el historial." onRetry={() => setMessagesVersion((v) => v + 1)} />
                  ) : null}
                  {messagesState === "idle" && messages.length === 0 ? (
                    <EmptyState icon={MessageCircle} title="Sin mensajes" description="Esta conversación todavía no tiene mensajes." />
                  ) : null}
                  {messagesState === "idle" && messages.map((message) => {
                    const author =
                      message.senderType === "bot"
                        ? "Bot"
                        : message.authorName || (message.direction === "inbound" ? selected.contact.name : "Tú");
                    return (
                      <div
                        key={message.id}
                        className={cn(
                          "msg",
                          message.direction === "outbound" && message.authorName !== "Bot" && "outbound",
                          message.senderType === "bot" && "bot",
                        )}
                      >
                        <div className="msg-head">
                          <span>{author}</span>
                          <span className="msg-time">{formatDate(message.createdAt)}</span>
                        </div>
                        <div className="msg-body">{message.body}</div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="messages">
                  <div className="info-banner" style={{ margin: 0 }}>
                    <LockKeyhole size={15} style={{ flex: "0 0 15px", marginTop: 2 }} />
                    <span>
                      <strong>Notas internas:</strong> solo visibles para tu equipo. Nunca se envían al cliente ni a los canales conectados.
                    </span>
                  </div>
                  {notes.length === 0 ? (
                    <EmptyState icon={LockKeyhole} title="Sin notas internas" description="Añade contexto para tu equipo sobre esta conversación." />
                  ) : (
                    notes.map((note) => (
                      <div className="note-item" key={note.id} style={{ alignSelf: "stretch", maxWidth: "none" }}>
                        <div className="note-head">
                          <span className="strong">{note.authorName ?? "Equipo"}</span>
                          <span>{formatDate(note.createdAt)}</span>
                        </div>
                        <div className="note-body">{note.body}</div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {suggestion && tab === "reply" ? (
                <div className="suggestion">
                  <div className="row wrap" style={{ marginBottom: 6 }}>
                    <Sparkles size={14} />
                    <span className="strong small">Sugerencia del motor</span>
                    <span className="badge badge-blue">{suggestion.source}</span>
                    <span className="badge">{Math.round(suggestion.confidence * 100)}% confianza</span>
                    {suggestion.shouldHandoff ? <span className="badge badge-amber">Derivar a humano</span> : null}
                  </div>
                  <div className="small" style={{ whiteSpace: "pre-wrap" }}>{suggestion.body}</div>
                  <div className="row wrap" style={{ marginTop: 9 }}>
                    <button type="button" className="btn btn-sm" onClick={() => setReply(suggestion.body)}>Usar en el editor</button>
                    <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => { setReply(""); void sendReply(suggestion.body); }}>
                      <Send size={13} /> Enviar
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => setSuggestion(null)}>Descartar</button>
                  </div>
                </div>
              ) : null}

              <div className="composer">
                <div className="tabs">
                  <button type="button" className={cn("tab", tab === "reply" && "active")} onClick={() => setTab("reply")}>
                    <MessageCircle size={14} /> Responder
                  </button>
                  <button type="button" className={cn("tab", tab === "notes" && "active")} onClick={() => setTab("notes")}>
                    <LockKeyhole size={14} /> Notas internas
                    {notes.length ? <span className="badge">{notes.length}</span> : null}
                  </button>
                </div>
                <div className="composer-body">
                  <textarea
                    className="textarea"
                    placeholder={tab === "reply" ? "Escribe tu respuesta…" : "Escribe una nota para tu equipo…"}
                    value={tab === "reply" ? reply : noteDraft}
                    onChange={(event) => tab === "reply" ? setReply(event.target.value) : setNoteDraft(event.target.value)}
                  />
                </div>
                <div className="composer-foot">
                  {tab === "reply" ? (
                    <>
                      <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void suggestReply()}>
                        <Sparkles size={14} /> Sugerir con IA
                      </button>
                      <span className="spacer" />
                      <span className="composer-hint">La respuesta se envía por el canal original</span>
                      <button type="button" className="btn btn-primary btn-sm" disabled={busy || !reply.trim()} onClick={() => void sendReply()}>
                        <Send size={14} /> Enviar
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="composer-hint">Privado · no se envía al cliente</span>
                      <span className="spacer" />
                      <button type="button" className="btn btn-primary btn-sm" disabled={busy || !noteDraft.trim()} onClick={() => void saveNote()}>
                        <LockKeyhole size={14} /> Guardar nota
                      </button>
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </section>

        {/* ---------- Panel derecho ---------- */}
        <section className="inbox-panel right">
          <div className="panel-head panel-title">
            <span>Contacto</span>
            {selected ? <span className="badge">{STATUS_LABELS[selected.status]}</span> : null}
          </div>
          {!selected || !draft ? (
            <EmptyState icon={UserRound} title="Sin selección" description="Selecciona una conversación para ver los datos del contacto." />
          ) : (
            <div className="side-scroll">
              <div className="row" style={{ marginBottom: 16 }}>
                <div className="avatar lg">{initials(draft.name || "?")}</div>
                <div style={{ minWidth: 0 }}>
                  <div className="strong">{draft.name || "Sin nombre"}</div>
                  <div className="small muted">{CHANNEL_LABELS[selected.channel]}</div>
                </div>
              </div>

              <div className="side-section">
                <div className="side-label">Datos de contacto</div>
                <div className="field">
                  <label className="label">Nombre</label>
                  <input className="input" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
                </div>
                <div className="field">
                  <label className="label">Email</label>
                  <input className="input" type="email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} />
                </div>
                <div className="field">
                  <label className="label">Teléfono</label>
                  <input className="input" value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} />
                </div>
                <div className="field">
                  <label className="label">Empresa</label>
                  <input className="input" value={draft.company} placeholder="Sin empresa" onChange={(event) => setDraft({ ...draft, company: event.target.value })} />
                </div>
                <div className="field">
                  <label className="label">Estado comercial</label>
                  <select className="select" value={draft.commercialStatus} onChange={(event) => setDraft({ ...draft, commercialStatus: event.target.value })}>
                    {COMMERCIAL_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label className="label">Responsable</label>
                  <select
                    className="select"
                    value={selected.assigneeId ?? ""}
                    disabled={busy}
                    onChange={(event) => void patchConversation({ assigneeId: event.target.value })}
                  >
                    <option value="">Sin asignar</option>
                    {users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
                  </select>
                </div>
                <button type="button" className="btn btn-primary btn-block btn-sm" disabled={busy} onClick={() => void saveContact()}>
                  Guardar cambios
                </button>
              </div>

              <div className="side-section">
                <div className="side-label">Etiquetas</div>
                {tags.length === 0 ? (
                  <div className="small muted">No hay etiquetas creadas. Crea una en Etiquetas.</div>
                ) : (
                  <div className="row wrap" style={{ gap: 5 }}>
                    {tags.map((tag) => (
                      <button
                        key={tag.id}
                        type="button"
                        className={cn("tag-chip", selected.labels.includes(tag.name) && "active")}
                        disabled={busy}
                        onClick={() => toggleLabel(tag.name)}
                      >
                        <span className="dot" style={{ color: tag.color }} />
                        {tag.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="side-section">
                <div className="side-label">Notas recientes</div>
                {notes.length === 0 ? (
                  <div className="small muted">Sin notas internas.</div>
                ) : (
                  notes.slice(-2).reverse().map((note) => (
                    <div key={note.id} style={{ marginBottom: 8 }}>
                      <div className="small">{truncate(note.body, 90)}</div>
                      <div className="tiny faint">{note.authorName ?? "Equipo"} · {timeAgo(note.createdAt)}</div>
                    </div>
                  ))
                )}
                <button type="button" className="btn btn-ghost btn-sm" style={{ paddingLeft: 0 }} onClick={() => setTab("notes")}>
                  Ver todas las notas <ArrowUpRight size={13} />
                </button>
              </div>

              <div className="side-section">
                <div className="side-label">Historial de conversaciones</div>
                {otherConversations.length === 0 ? (
                  <div className="small muted">Esta es la única conversación del contacto.</div>
                ) : (
                  otherConversations.map((item) => (
                    <button className="mini-row" key={item.id} type="button" onClick={() => setSelectedId(item.id)}>
                      <StatusPill tone={item.status === "resolved" ? "green" : item.status === "pending" ? "amber" : "blue"} dot>
                        {STATUS_LABELS[item.status]}
                      </StatusPill>
                      <span className="t small ellipsis">{truncate(item.lastMessage?.body ?? "Sin mensajes", 44)}</span>
                      <span className="tiny faint">{timeAgo(item.lastMessageAt)}</span>
                    </button>
                  ))
                )}
              </div>

              <div className="side-section">
                <div className="side-label">Atributos</div>
                {visibleAttributes.length === 0 ? (
                  <div className="small muted">Sin atributos personalizados.</div>
                ) : (
                  visibleAttributes.map(([key, value]) => (
                    <div className="side-line" key={key}>
                      <span>{key}</span>
                      <span className="strong">{String(value)}</span>
                    </div>
                  ))
                )}
                <div className="side-line" style={{ marginTop: 8 }}>
                  <span><Clock3 size={12} /> Último mensaje</span>
                  <span>{timeAgo(selected.lastMessageAt)}</span>
                </div>
                <div className="side-line">
                  <span><Tag size={12} /> Mensajes</span>
                  <span>{selected.messageCount}</span>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
      <Toast message={toast} />
    </div>
  );
}
