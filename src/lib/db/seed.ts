/**
 * Shared seed data for both persistence backends.
 * The identifiers are deterministic so seeding is idempotent.
 *
 * Todos los datos son de demostración: los contactos llevan el prefijo "Demo:"
 * y usan dominios reservados (example.com). No se siembra información real.
 * La contraseña del owner es SOLO de demo: se puede cambiar con la variable
 * de entorno SEED_ADMIN_PASSWORD y debe sustituirse en cualquier despliegue.
 */

import { hashPasswordSync } from "../auth";
import type {
  ChannelType,
  Contact,
  Conversation,
  Deal,
  Inbox,
  IntegrationSetting,
  InternalNote,
  KnowledgeArticle,
  Message,
  Tag,
  Task,
  Team,
  TeamMember,
  User,
  WebhookEvent,
  Workspace,
} from "../types";

export interface SeedData {
  workspaces: Workspace[];
  users: User[];
  contacts: Contact[];
  inboxes: Inbox[];
  conversations: Conversation[];
  messages: Message[];
  articles: KnowledgeArticle[];
  deals: Deal[];
  tasks: Task[];
  teams: Team[];
  teamMembers: TeamMember[];
  tags: Tag[];
  notes: InternalNote[];
  webhookEvents: WebhookEvent[];
  integrationSettings: IntegrationSetting[];
}

export const DEFAULT_WORKSPACE_ID = "default";
export const DEFAULT_OWNER_ID = "user-owner";

/** Contraseña de demostración explícitamente marcada; nunca usar en producción. */
export const DEMO_ADMIN_PASSWORD = "Demo1234!";

const CHANNELS: Array<{ type: ChannelType; name: string }> = [
  { type: "widget", name: "Web Widget" },
  { type: "whatsapp", name: "WhatsApp" },
  { type: "telegram", name: "Telegram" },
  { type: "instagram", name: "Instagram" },
  { type: "messenger", name: "Messenger" },
  { type: "email", name: "Email" },
  { type: "sms", name: "SMS" },
  { type: "voice", name: "Voice" },
  { type: "api", name: "API" },
];

/** Builds the initial dataset: one workspace, one owner and 9 disabled inboxes. */
export function createSeedData(now: string = new Date().toISOString()): SeedData {
  const workspaces: Workspace[] = [
    { id: DEFAULT_WORKSPACE_ID, name: "Default Workspace", slug: "default", createdAt: now },
  ];

  // SEED_ADMIN_PASSWORD solo afecta al usuario semilla; no se registra su valor.
  const demoPassword = process.env.SEED_ADMIN_PASSWORD?.trim() || DEMO_ADMIN_PASSWORD;
  const users: User[] = [
    {
      id: DEFAULT_OWNER_ID,
      name: "Owner",
      email: "owner@conversa.local",
      role: "owner",
      passwordHash: hashPasswordSync(demoPassword),
      createdAt: now,
    },
  ];

  const inboxes: Inbox[] = CHANNELS.map(({ type, name }) => ({
    id: `inbox-${type}`,
    workspaceId: DEFAULT_WORKSPACE_ID,
    name,
    channel: type,
    enabled: false,
    credentials: {},
    createdAt: now,
    updatedAt: now,
  }));

  // Equipos y etiquetas de ejemplo. Los IDs son estables para que el seed sea idempotente.
  const teams: Team[] = [
    {
      id: "team-support",
      workspaceId: DEFAULT_WORKSPACE_ID,
      name: "Soporte",
      description: "Equipo de ejemplo para atención al cliente",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "team-sales",
      workspaceId: DEFAULT_WORKSPACE_ID,
      name: "Ventas",
      description: "Equipo de ejemplo para oportunidades comerciales",
      createdAt: now,
      updatedAt: now,
    },
  ];

  const teamMembers: TeamMember[] = [
    {
      id: "team-member-support-owner",
      workspaceId: DEFAULT_WORKSPACE_ID,
      teamId: "team-support",
      userId: DEFAULT_OWNER_ID,
      role: "lead",
      createdAt: now,
    },
    {
      id: "team-member-sales-owner",
      workspaceId: DEFAULT_WORKSPACE_ID,
      teamId: "team-sales",
      userId: DEFAULT_OWNER_ID,
      role: "member",
      createdAt: now,
    },
  ];

  const tags: Tag[] = [
    { id: "tag-urgente", workspaceId: DEFAULT_WORKSPACE_ID, name: "urgente", color: "#ef4444", createdAt: now, updatedAt: now },
    { id: "tag-facturacion", workspaceId: DEFAULT_WORKSPACE_ID, name: "facturación", color: "#f59e0b", createdAt: now, updatedAt: now },
    { id: "tag-seguimiento", workspaceId: DEFAULT_WORKSPACE_ID, name: "seguimiento", color: "#3b82f6", createdAt: now, updatedAt: now },
  ];

  // Contactos ficticios: prefijo "Demo:" y correos en el dominio reservado example.com.
  const contacts: Contact[] = [
    {
      id: "contact-demo-ana",
      workspaceId: DEFAULT_WORKSPACE_ID,
      name: "Demo: Ana García",
      email: "demo.ana@example.com",
      phone: "+34 600 000 001",
      externalIds: {},
      attributes: { source: "demo", locale: "es" },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "contact-demo-luis",
      workspaceId: DEFAULT_WORKSPACE_ID,
      name: "Demo: Luis Martín",
      email: "demo.luis@example.com",
      phone: "+34 600 000 002",
      externalIds: {},
      attributes: { source: "demo", locale: "es" },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "contact-demo-marta",
      workspaceId: DEFAULT_WORKSPACE_ID,
      name: "Demo: Marta Ruiz",
      email: "demo.marta@example.com",
      externalIds: {},
      attributes: { source: "demo", locale: "es" },
      createdAt: now,
      updatedAt: now,
    },
  ];

  return {
    workspaces,
    users,
    contacts,
    inboxes,
    conversations: [] as Conversation[],
    messages: [] as Message[],
    articles: [] as KnowledgeArticle[],
    deals: [] as Deal[],
    tasks: [] as Task[],
    teams,
    teamMembers,
    tags,
    notes: [] as InternalNote[],
    webhookEvents: [] as WebhookEvent[],
    integrationSettings: [] as IntegrationSetting[],
  };
}
