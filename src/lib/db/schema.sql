-- Conversa CRM — PostgreSQL schema
-- Idempotent: safe to run more than once.
-- Apply with: psql "$DATABASE_URL" -f src/lib/db/schema.sql
-- Timestamps are stored as ISO strings by the application; TIMESTAMPTZ is used
-- so PostgreSQL can normalize and index them. IDs are TEXT (UUID strings or
-- the stable seed id "default").

-- ---------------------------------------------------------------------------
-- Workspaces and users
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS workspaces (
  id         TEXT PRIMARY KEY,
  name       TEXT        NOT NULL,
  slug       TEXT        NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE workspaces IS 'Tenant root. The local JSON mode seeds a workspace with id "default".';
COMMENT ON COLUMN workspaces.slug IS 'URL-safe unique workspace identifier.';

CREATE TABLE IF NOT EXISTS users (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL UNIQUE,
  role       TEXT NOT NULL DEFAULT 'agent'
             CHECK (role IN ('owner', 'admin', 'agent', 'viewer')),
  avatar_url TEXT
);

COMMENT ON TABLE users IS 'CRM users. Roles mirror src/lib/types.ts.';

-- Authentication columns added by the 0002 migration. ALTER ... IF NOT EXISTS
-- keeps this script idempotent for databases created with the original schema.
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ;

COMMENT ON COLUMN users.password_hash IS 'scrypt hash "scrypt:<salt>:<hash>"; never send this column to the browser.';
COMMENT ON COLUMN users.created_at IS 'ISO timestamp supplied by the application.';

-- ---------------------------------------------------------------------------
-- Contacts
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS contacts (
  id           TEXT        PRIMARY KEY,
  workspace_id TEXT        NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name         TEXT        NOT NULL,
  email        TEXT,
  phone        TEXT,
  external_ids JSONB       NOT NULL DEFAULT '{}'::jsonb,
  attributes   JSONB       NOT NULL DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON COLUMN contacts.external_ids IS 'Per-channel external identifiers, e.g. {"telegram": "12345"}.';
COMMENT ON COLUMN contacts.attributes IS 'Custom CRM attributes; indexed with GIN for @> / ? lookups.';

CREATE INDEX IF NOT EXISTS contacts_workspace_email_idx
  ON contacts (workspace_id, lower(email)) WHERE email IS NOT NULL;
CREATE INDEX IF NOT EXISTS contacts_email_idx
  ON contacts (email);
CREATE INDEX IF NOT EXISTS contacts_workspace_created_idx
  ON contacts (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS contacts_external_ids_gin_idx
  ON contacts USING GIN (external_ids);
CREATE INDEX IF NOT EXISTS contacts_attributes_gin_idx
  ON contacts USING GIN (attributes);

-- ---------------------------------------------------------------------------
-- Inboxes
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS inboxes (
  id           TEXT        PRIMARY KEY,
  workspace_id TEXT        NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name         TEXT        NOT NULL,
  channel      TEXT        NOT NULL
               CHECK (channel IN ('widget', 'whatsapp', 'telegram', 'instagram',
                                  'messenger', 'email', 'sms', 'voice', 'api')),
  enabled      BOOLEAN     NOT NULL DEFAULT false,
  credentials  JSONB       NOT NULL DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON COLUMN inboxes.credentials IS 'AES-256-GCM encrypted values; never send this column to the browser.';

CREATE INDEX IF NOT EXISTS inboxes_workspace_channel_idx
  ON inboxes (workspace_id, channel);

-- ---------------------------------------------------------------------------
-- Conversations
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS conversations (
  id              TEXT        PRIMARY KEY,
  workspace_id    TEXT        NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  inbox_id        TEXT        NOT NULL REFERENCES inboxes(id) ON DELETE CASCADE,
  channel         TEXT        NOT NULL
                  CHECK (channel IN ('widget', 'whatsapp', 'telegram', 'instagram',
                                     'messenger', 'email', 'sms', 'voice', 'api')),
  contact_id      TEXT        NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  subject         TEXT,
  status          TEXT        NOT NULL DEFAULT 'open'
                  CHECK (status IN ('open', 'pending', 'resolved', 'snoozed')),
  priority        TEXT        NOT NULL DEFAULT 'normal'
                  CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  assignee_id     TEXT        REFERENCES users(id) ON DELETE SET NULL,
  labels          JSONB       NOT NULL DEFAULT '[]'::jsonb,
  unread          BOOLEAN     NOT NULL DEFAULT true,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata        JSONB
);

COMMENT ON TABLE conversations IS 'One thread per contact/channel; last_message_at drives inbox ordering.';
COMMENT ON COLUMN conversations.labels IS 'Array of label strings stored as JSONB.';

-- "automatic" allows bot/n8n replies; "human" blocks them.
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'automatic';

DO $conversations_mode$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conname = 'conversations_mode_check' AND conrelid = 'conversations'::regclass
  ) THEN
    ALTER TABLE conversations
      ADD CONSTRAINT conversations_mode_check CHECK (mode IN ('automatic', 'human'));
  END IF;
END
$conversations_mode$;

COMMENT ON COLUMN conversations.mode IS 'Automation mode: automatic (default) or human (bot replies disabled).';

CREATE INDEX IF NOT EXISTS conversations_mode_idx
  ON conversations (workspace_id, mode) WHERE mode = 'human';
CREATE INDEX IF NOT EXISTS conversations_workspace_status_last_message_idx
  ON conversations (workspace_id, status, last_message_at DESC);
CREATE INDEX IF NOT EXISTS conversations_workspace_inbox_idx
  ON conversations (workspace_id, inbox_id);
CREATE INDEX IF NOT EXISTS conversations_contact_idx
  ON conversations (contact_id);
CREATE INDEX IF NOT EXISTS conversations_assignee_idx
  ON conversations (assignee_id) WHERE assignee_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Messages
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS messages (
  id                 TEXT        PRIMARY KEY,
  conversation_id    TEXT        NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  direction          TEXT        NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  sender_type        TEXT        NOT NULL
                     CHECK (sender_type IN ('contact', 'agent', 'bot', 'system')),
  author_name        TEXT,
  body               TEXT        NOT NULL,
  attachments        JSONB,
  channel_message_id TEXT        UNIQUE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata           JSONB
);

COMMENT ON COLUMN messages.channel_message_id IS 'Provider message id; UNIQUE gives webhook idempotency.';
COMMENT ON COLUMN messages.attachments IS 'Array of {name, url, mime?, size?}.';

CREATE INDEX IF NOT EXISTS messages_conversation_created_idx
  ON messages (conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS messages_created_idx
  ON messages (created_at DESC);

-- ---------------------------------------------------------------------------
-- Knowledge base
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS knowledge_articles (
  id             TEXT        PRIMARY KEY,
  workspace_id   TEXT        NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title          TEXT        NOT NULL,
  content        TEXT        NOT NULL,
  locale         TEXT        NOT NULL DEFAULT 'es',
  published      BOOLEAN     NOT NULL DEFAULT false,
  show_in_search BOOLEAN     NOT NULL DEFAULT true,
  embedding      JSONB,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON COLUMN knowledge_articles.embedding IS 'Vector stored as JSON array; swap for pgvector vector type when available.';

CREATE INDEX IF NOT EXISTS knowledge_articles_workspace_published_idx
  ON knowledge_articles (workspace_id, published, locale);

-- ---------------------------------------------------------------------------
-- Deals and tasks
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS deals (
  id           TEXT        PRIMARY KEY,
  workspace_id TEXT        NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  contact_id   TEXT        NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  title        TEXT        NOT NULL,
  value        NUMERIC(14, 2) NOT NULL DEFAULT 0,
  currency     TEXT        NOT NULL DEFAULT 'EUR',
  stage        TEXT        NOT NULL DEFAULT 'new',
  owner_id     TEXT        REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS deals_workspace_stage_idx
  ON deals (workspace_id, stage);
CREATE INDEX IF NOT EXISTS deals_contact_idx
  ON deals (contact_id);

CREATE TABLE IF NOT EXISTS tasks (
  id              TEXT        PRIMARY KEY,
  workspace_id    TEXT        NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title           TEXT        NOT NULL,
  done            BOOLEAN     NOT NULL DEFAULT false,
  due_at          TIMESTAMPTZ,
  assignee_id     TEXT        REFERENCES users(id) ON DELETE SET NULL,
  contact_id      TEXT        REFERENCES contacts(id) ON DELETE SET NULL,
  deal_id         TEXT        REFERENCES deals(id) ON DELETE SET NULL,
  conversation_id TEXT        REFERENCES conversations(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tasks_workspace_due_idx
  ON tasks (workspace_id, due_at ASC NULLS LAST, created_at DESC);
CREATE INDEX IF NOT EXISTS tasks_assignee_idx
  ON tasks (assignee_id) WHERE assignee_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Collaboration: teams, tags, internal notes
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS teams (
  id           TEXT        PRIMARY KEY,
  workspace_id TEXT        NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name         TEXT        NOT NULL,
  description  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name)
);

COMMENT ON TABLE teams IS 'Support/sales teams scoped to a workspace.';

CREATE INDEX IF NOT EXISTS teams_workspace_created_idx
  ON teams (workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS team_members (
  id           TEXT        PRIMARY KEY,
  workspace_id TEXT        NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  team_id      TEXT        NOT NULL REFERENCES teams(id) ON UPDATE CASCADE ON DELETE CASCADE,
  user_id      TEXT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role         TEXT        NOT NULL DEFAULT 'member' CHECK (role IN ('lead', 'member')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (team_id, user_id)
);

COMMENT ON TABLE team_members IS 'Membership of a user in a team; one row per user per team.';

CREATE INDEX IF NOT EXISTS team_members_workspace_idx
  ON team_members (workspace_id);
CREATE INDEX IF NOT EXISTS team_members_user_idx
  ON team_members (user_id);

CREATE TABLE IF NOT EXISTS tags (
  id           TEXT        PRIMARY KEY,
  workspace_id TEXT        NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name         TEXT        NOT NULL,
  color        TEXT        NOT NULL DEFAULT '#3b82f6',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name)
);

COMMENT ON TABLE tags IS 'Workspace-scoped labels used to classify conversations and contacts.';

CREATE INDEX IF NOT EXISTS tags_workspace_created_idx
  ON tags (workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS internal_notes (
  id              TEXT        PRIMARY KEY,
  workspace_id    TEXT        NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  conversation_id TEXT        REFERENCES conversations(id) ON DELETE CASCADE,
  contact_id      TEXT        REFERENCES contacts(id) ON DELETE CASCADE,
  author_id       TEXT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_name     TEXT,
  body            TEXT        NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE internal_notes IS 'Private team notes. They must never be sent to customers or channels.';

CREATE INDEX IF NOT EXISTS internal_notes_workspace_conversation_idx
  ON internal_notes (workspace_id, conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS internal_notes_contact_idx
  ON internal_notes (contact_id) WHERE contact_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS internal_notes_author_idx
  ON internal_notes (author_id);

-- ---------------------------------------------------------------------------
-- Observability and integrations
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS webhook_events (
  id           TEXT        PRIMARY KEY,
  workspace_id TEXT        NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  event        TEXT        NOT NULL,
  source       TEXT        NOT NULL,
  payload      JSONB       NOT NULL DEFAULT '{}'::jsonb,
  status       TEXT        NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending', 'delivered', 'failed')),
  error        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ
);

COMMENT ON TABLE webhook_events IS 'Inbound webhook log; the stable id gives delivery idempotency.';
COMMENT ON COLUMN webhook_events.payload IS 'Raw normalized payload stored as JSONB; never log secrets here.';

CREATE INDEX IF NOT EXISTS webhook_events_workspace_created_idx
  ON webhook_events (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS webhook_events_status_idx
  ON webhook_events (status);
CREATE INDEX IF NOT EXISTS webhook_events_payload_gin_idx
  ON webhook_events USING GIN (payload);

CREATE TABLE IF NOT EXISTS integration_settings (
  id              TEXT        PRIMARY KEY,
  workspace_id    TEXT        NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  key             TEXT        NOT NULL,
  config          JSONB       NOT NULL DEFAULT '{}'::jsonb,
  status          TEXT        NOT NULL DEFAULT 'coming_soon'
                  CHECK (status IN ('connected', 'pending', 'error', 'coming_soon')),
  last_checked_at TIMESTAMPTZ,
  last_error      TEXT,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, key)
);

COMMENT ON TABLE integration_settings IS 'One configuration row per integration key within a workspace.';
COMMENT ON COLUMN integration_settings.config IS 'Non-secret settings only; channel credentials live in inboxes.credentials (encrypted).';

CREATE INDEX IF NOT EXISTS integration_settings_workspace_updated_idx
  ON integration_settings (workspace_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS integration_settings_config_gin_idx
  ON integration_settings USING GIN (config);

-- ---------------------------------------------------------------------------
-- Row Level Security on the new tables
-- ---------------------------------------------------------------------------
-- RLS se activa en las seis tablas nuevas. La política es permisiva SOLO para
-- service_role (el rol que usa el servidor), porque la autorización real la
-- hace la aplicación filtrando cada consulta por workspace_id.
-- service_role tiene BYPASSRLS en Supabase, así que la política es
-- documentación/defensa en profundidad, no la barrera de seguridad principal.
-- Nunca expongas la clave service_role ni DATABASE_URL al navegador.
-- anon/authenticated no tienen política: con RLS activo ven cero filas (fail closed).

DO $rls$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'teams', 'team_members', 'tags',
    'internal_notes', 'webhook_events', 'integration_settings'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);

    -- En Postgres estándar no existe el rol service_role; solo creamos la
    -- política cuando el rol está disponible (Supabase lo proporciona).
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
      IF NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_policies
        WHERE schemaname = current_schema()
          AND tablename = table_name
          AND policyname = 'service_role_full_access'
      ) THEN
        EXECUTE format(
          'CREATE POLICY service_role_full_access ON %I FOR ALL TO service_role USING (true) WITH CHECK (true)',
          table_name
        );
      END IF;
    END IF;
  END LOOP;
END
$rls$;
