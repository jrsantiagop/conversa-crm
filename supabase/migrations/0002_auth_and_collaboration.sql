-- =============================================================================
-- Conversa CRM — Migración 0002: autenticación y colaboración
-- =============================================================================
-- CÓMO APLICAR
--   Supabase Dashboard -> SQL Editor -> New query -> pegar todo este archivo -> Run.
--   Se ejecuta DESPUÉS de 0001_init.sql. Todos los objetos son idempotentes.
--
-- Esta migración refleja src/lib/db/schema.sql. Mantén ambos archivos
-- sincronizados cuando añadas columnas o tablas.
--
-- MODELO DE SEGURIDAD / RLS
--   El navegador NUNCA habla con Supabase directamente: solo el servidor
--   Next.js usa la cadena de conexión con credenciales de service_role.
--   Activamos RLS en las seis tablas nuevas y añadimos una política
--   permisiva SOLO para service_role. service_role tiene BYPASSRLS en
--   Supabase, por lo que la política no es la barrera principal: la
--   autorización real la aplica el servidor filtrando por workspace_id en
--   cada consulta (Store methods). La política queda como documentación y
--   defensa en profundidad para el caso de que se cambie el rol de conexión.
--   Los roles anon/authenticated NO tienen política: con RLS activo ven
--   cero filas (fail closed). Nunca expongas la clave service_role ni
--   DATABASE_URL al cliente.
--
-- Los IDs son TEXT; las marcas de tiempo TIMESTAMPTZ y la aplicación escribe
-- cadenas ISO. El contenido JSONB se serializa en el servidor.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Autenticación: hash de contraseña y modo de conversación
-- -----------------------------------------------------------------------------

ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ;

COMMENT ON COLUMN users.password_hash IS
  'Hash scrypt con formato "scrypt:<salt>:<hash>". Nunca enviar al navegador.';
COMMENT ON COLUMN users.created_at IS 'Marca ISO proporcionada por la aplicación.';

-- "automatic" permite respuestas del bot/n8n; "human" las bloquea.
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'automatic';

DO $mode_check$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conname = 'conversations_mode_check' AND conrelid = 'conversations'::regclass
  ) THEN
    ALTER TABLE conversations
      ADD CONSTRAINT conversations_mode_check CHECK (mode IN ('automatic', 'human'));
  END IF;
END
$mode_check$;

COMMENT ON COLUMN conversations.mode IS 'Modo de automatización: automatic (por defecto) o human.';

CREATE INDEX IF NOT EXISTS conversations_mode_idx
  ON conversations (workspace_id, mode) WHERE mode = 'human';

-- -----------------------------------------------------------------------------
-- 2. Equipos y pertenencia
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS teams (
  id           TEXT        PRIMARY KEY,
  workspace_id TEXT        NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name         TEXT        NOT NULL,
  description  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name)
);

COMMENT ON TABLE teams IS 'Equipos de soporte/ventas, siempre dentro de un workspace.';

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

COMMENT ON TABLE team_members IS 'Una fila por usuario y equipo; role distingue lead de member.';

CREATE INDEX IF NOT EXISTS team_members_workspace_idx
  ON team_members (workspace_id);
CREATE INDEX IF NOT EXISTS team_members_user_idx
  ON team_members (user_id);

-- -----------------------------------------------------------------------------
-- 3. Etiquetas y notas internas
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS tags (
  id           TEXT        PRIMARY KEY,
  workspace_id TEXT        NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name         TEXT        NOT NULL,
  color        TEXT        NOT NULL DEFAULT '#3b82f6',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name)
);

COMMENT ON TABLE tags IS 'Etiquetas del workspace para clasificar conversaciones y contactos.';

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

COMMENT ON TABLE internal_notes IS
  'Notas privadas del equipo. NUNCA se envían al cliente ni a los canales.';

CREATE INDEX IF NOT EXISTS internal_notes_workspace_conversation_idx
  ON internal_notes (workspace_id, conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS internal_notes_contact_idx
  ON internal_notes (contact_id) WHERE contact_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS internal_notes_author_idx
  ON internal_notes (author_id);

-- -----------------------------------------------------------------------------
-- 4. Webhooks e integraciones
-- -----------------------------------------------------------------------------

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

COMMENT ON TABLE webhook_events IS
  'Registro de webhooks entrantes; el id estable da idempotencia de entrega.';
COMMENT ON COLUMN webhook_events.payload IS
  'Payload normalizado como JSONB. No guardar secretos en esta columna.';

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

COMMENT ON TABLE integration_settings IS
  'Una configuración por clave de integración y workspace.';
COMMENT ON COLUMN integration_settings.config IS
  'Solo ajustes no secretos; las credenciales de canales van cifradas en inboxes.credentials.';

CREATE INDEX IF NOT EXISTS integration_settings_workspace_updated_idx
  ON integration_settings (workspace_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS integration_settings_config_gin_idx
  ON integration_settings USING GIN (config);

-- -----------------------------------------------------------------------------
-- 5. Row Level Security
-- -----------------------------------------------------------------------------
-- RLS activado en las seis tablas nuevas. Política permisiva únicamente para
-- service_role: el código del servidor ya filtra por workspace_id.
-- service_role tiene BYPASSRLS en Supabase; aun así la política se crea para
-- que el modelo de acceso quede explícito y para futuros cambios de rol.
-- anon/authenticated sin política = cero filas visibles (fail closed).

DO $rls$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'teams', 'team_members', 'tags',
    'internal_notes', 'webhook_events', 'integration_settings'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);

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
  END LOOP;
END
$rls$;

-- -----------------------------------------------------------------------------
-- Fin
-- -----------------------------------------------------------------------------
DO $done$
BEGIN
  RAISE NOTICE 'Migración 0002 lista: users.password_hash, conversations.mode y 6 tablas nuevas con RLS.';
  RAISE NOTICE 'El servidor filtra por workspace_id; no exponer la clave service_role al navegador.';
END
$done$;
