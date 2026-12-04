/**
 * Contratos compartidos de Conversa CRM.
 * Todos los módulos (API, canales, motor, UI) importan desde aquí.
 */

export type ChannelType =
  | "widget"
  | "whatsapp"
  | "telegram"
  | "instagram"
  | "messenger"
  | "email"
  | "sms"
  | "voice"
  | "api";

export type ConversationStatus = "open" | "pending" | "resolved" | "snoozed";
export type Priority = "low" | "normal" | "high" | "urgent";
export type Role = "owner" | "admin" | "agent" | "viewer";
export type AutomationMode = "automatic" | "human";
export type DealStage =
  | "new"
  | "contacted"
  | "interested"
  | "quote_sent"
  | "negotiation"
  | "won"
  | "lost";
export type IntegrationStatus = "connected" | "pending" | "error" | "coming_soon";
export type WebhookEventStatus = "pending" | "delivered" | "failed";

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  avatarUrl?: string;
  /** scrypt hash: "scrypt:<salt>:<hash>". Nunca se envía al navegador. */
  passwordHash?: string;
  createdAt?: string;
}

export interface Contact {
  id: string;
  workspaceId: string;
  name: string;
  email?: string;
  phone?: string;
  /** Identificadores externos por canal, p. ej. { telegram: "12345" } */
  externalIds: Record<string, string>;
  /** Atributos personalizados del CRM */
  attributes: Record<string, string | number | boolean | null>;
  createdAt: string;
  updatedAt: string;
}

export interface Attachment {
  name: string;
  url: string;
  mime?: string;
  size?: number;
}

export interface Message {
  id: string;
  conversationId: string;
  direction: "inbound" | "outbound";
  senderType: "contact" | "agent" | "bot" | "system";
  authorName?: string;
  body: string;
  attachments?: Attachment[];
  /** ID del proveedor para idempotencia */
  channelMessageId?: string;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

export interface Conversation {
  id: string;
  workspaceId: string;
  inboxId: string;
  channel: ChannelType;
  contactId: string;
  subject?: string;
  status: ConversationStatus;
  priority: Priority;
  assigneeId?: string;
  labels: string[];
  unread: boolean;
  /** "human" bloquea respuestas automáticas de n8n/bot; por defecto "automatic". */
  mode?: AutomationMode;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
  metadata?: Record<string, unknown>;
}

export interface Inbox {
  id: string;
  workspaceId: string;
  name: string;
  channel: ChannelType;
  enabled: boolean;
  /** Valores cifrados en reposo; nunca se envían al cliente sin desencriptar en servidor */
  credentials: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeArticle {
  id: string;
  workspaceId: string;
  title: string;
  content: string;
  locale: string;
  published: boolean;
  showInSearch: boolean;
  embedding?: number[];
  createdAt: string;
  updatedAt: string;
}

export interface Deal {
  id: string;
  workspaceId: string;
  contactId: string;
  title: string;
  value: number;
  currency: string;
  stage: string;
  ownerId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Task {
  id: string;
  workspaceId: string;
  title: string;
  done: boolean;
  dueAt?: string;
  assigneeId?: string;
  contactId?: string;
  dealId?: string;
  conversationId?: string;
  createdAt: string;
}

export interface CredentialField {
  key: string;
  label: string;
  type: "text" | "password" | "url" | "select" | "textarea";
  placeholder?: string;
  help?: string;
  required?: boolean;
  options?: Array<{ value: string; label: string }>;
}

export interface ChannelDefinition {
  type: ChannelType;
  name: string;
  description: string;
  docsUrl?: string;
  fields: CredentialField[];
  /** Indica si el canal puede recibir mensajes mediante webhook */
  inbound: boolean;
  /** Indica si el canal puede enviar mensajes mediante API */
  outbound: boolean;
}

/** Evento normalizado que todos los canales producen */
export interface InboundMessage {
  channel: ChannelType;
  inboxId?: string;
  externalMessageId: string;
  externalContactId: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  body: string;
  attachments?: Attachment[];
  timestamp?: string;
  subject?: string;
  raw?: unknown;
}

export interface OutboundResult {
  externalMessageId?: string;
  delivered: boolean;
  error?: string;
}

export interface Team {
  id: string;
  workspaceId: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TeamMember {
  id: string;
  workspaceId: string;
  teamId: string;
  userId: string;
  role: "lead" | "member";
  createdAt: string;
}

export interface Tag {
  id: string;
  workspaceId: string;
  name: string;
  color: string;
  createdAt: string;
  updatedAt: string;
}

/** Nota privada del equipo. Nunca se envía al cliente. */
export interface InternalNote {
  id: string;
  workspaceId: string;
  conversationId?: string;
  contactId?: string;
  authorId: string;
  authorName?: string;
  body: string;
  createdAt: string;
}

export interface WebhookEvent {
  id: string;
  workspaceId: string;
  event: string;
  source: string;
  payload: Record<string, unknown>;
  status: WebhookEventStatus;
  error?: string;
  createdAt: string;
  processedAt?: string;
}

export interface IntegrationSetting {
  id: string;
  workspaceId: string;
  /** Clave única: "telegram", "n8n", "api", "whatsapp", etc. */
  key: string;
  config: Record<string, unknown>;
  status: IntegrationStatus;
  lastCheckedAt?: string;
  lastError?: string;
  updatedAt: string;
}

/** Interfaz de persistencia. Implementaciones: local JSON y Postgres. */
export interface Store {
  listWorkspaces(): Promise<Workspace[]>;
  upsertWorkspace(workspace: Workspace): Promise<Workspace>;
  listUsers(): Promise<User[]>;
  upsertUser(user: User): Promise<User>;
  getUserByEmail(email: string): Promise<User | null>;

  listConversations(workspaceId: string): Promise<Conversation[]>;
  getConversation(id: string): Promise<Conversation | null>;
  upsertConversation(conversation: Conversation): Promise<Conversation>;

  listMessages(conversationId: string): Promise<Message[]>;
  getMessageByExternalId(channelMessageId: string): Promise<Message | null>;
  addMessage(message: Message): Promise<Message>;

  listContacts(workspaceId: string): Promise<Contact[]>;
  getContact(id: string): Promise<Contact | null>;
  upsertContact(contact: Contact): Promise<Contact>;
  deleteContact(id: string): Promise<void>;

  listInboxes(workspaceId: string): Promise<Inbox[]>;
  getInbox(id: string): Promise<Inbox | null>;
  upsertInbox(inbox: Inbox): Promise<Inbox>;
  deleteInbox(id: string): Promise<void>;

  listArticles(workspaceId: string): Promise<KnowledgeArticle[]>;
  upsertArticle(article: KnowledgeArticle): Promise<KnowledgeArticle>;

  listDeals(workspaceId: string): Promise<Deal[]>;
  upsertDeal(deal: Deal): Promise<Deal>;
  listTasks(workspaceId: string): Promise<Task[]>;
  upsertTask(task: Task): Promise<Task>;

  listTeams(workspaceId: string): Promise<Team[]>;
  upsertTeam(team: Team): Promise<Team>;
  listTeamMembers(workspaceId: string): Promise<TeamMember[]>;
  upsertTeamMember(member: TeamMember): Promise<TeamMember>;

  listTags(workspaceId: string): Promise<Tag[]>;
  upsertTag(tag: Tag): Promise<Tag>;
  deleteTag(id: string): Promise<void>;

  listNotes(workspaceId: string, conversationId?: string): Promise<InternalNote[]>;
  upsertNote(note: InternalNote): Promise<InternalNote>;

  listWebhookEvents(workspaceId: string): Promise<WebhookEvent[]>;
  addWebhookEvent(event: WebhookEvent): Promise<WebhookEvent>;

  listIntegrationSettings(workspaceId: string): Promise<IntegrationSetting[]>;
  upsertIntegrationSetting(setting: IntegrationSetting): Promise<IntegrationSetting>;
}
