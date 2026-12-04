# Auditoría técnica de Conversa CRM

**Fecha de la instantánea:** 2026-12-03, ~21:20 (hora local).
**Alcance:** solo lectura. No se ejecutaron `npm install`, `npm run build` ni `npm run typecheck`. No se modificó ningún archivo distinto de este informe.
**Advertencia importante:** durante la auditoría otros flujos estaban escribiendo archivos en `src/` (se observaron cambios entre las 21:18 y 21:21 en `src/lib/db/*`, `src/app/api/**`, `src/components/*`, `.env.example` y `supabase/migrations/0002_auth_and_collaboration.sql`). Este documento describe **el estado observado en esa instantánea**; los puntos P0 deben reverificarse contra el código final antes de actuar.

---

## 1. Stack y dependencias reales

| Pieza | Valor real | Uso observado |
|---|---|---|
| `next` | `^15.5.0` | App Router, Route Handlers, `middleware.ts` (Edge), `force-dynamic` en casi todas las rutas |
| `react` / `react-dom` | `^19.0.0` | Componentes cliente (`"use client"`) y server components |
| `typescript` | `^5.7.2`, `strict: true`, `moduleResolution: "bundler"` | Alias `@/* → ./src/*`, `noEmit`, `incremental` |
| `pg` | `^8.13.1` | `PostgresStore` con `Pool` diferido, consultas parametrizadas |
| `zod` | `^3.24.1` | **Sí se usa**: `src/app/api/_lib/http.ts` (`parseBody`, `validate`) en contactos, conversaciones, notas, artículos, CRM, tags, equipos, n8n, login |
| `lucide-react` | `^0.468.0` | Iconografía en UI |
| `clsx` | `^2.1.1` | Declarada pero **no importada en `src/`**; `src/lib/utils.ts` implementa `cn()` a mano |
| `@types/*`, Node | `>=20.9.0` | CI usa Node 24 |

**Scripts reales** (`package.json`): `dev`, `build`, `start`, `typecheck`, `test:security` (`node --experimental-strip-types tests/security.test.ts`), `check:env`, `check:supabase`, `telegram:setup`. `.env.example` también referencia `scripts/smoke-test.mjs` (existe) con variables `SMOKE_TEST_*`.

**No hay**: ORM, proveedor de identidad, librería de colas/cron, librería de gráficos, framework de tests (solo el script de seguridad con `node:strip-types`), almacenamiento de objetos, SDKs de proveedores (todos los canales usan `fetch`).

**Configuración**: `next.config.ts` (`reactStrictMode`, `poweredByHeader: false`, `serverActions.bodySizeLimit = "5mb"`); `vercel.json` (framework Next.js, `iad1`, `cleanUrls`, `maxDuration: 15` para `src/app/api/**/route.ts`, cuatro cabeceras de seguridad); `.github/workflows/ci.yml` (checkout, Node 24, `npm ci`, `npm run typecheck`, `npm run build`; permisos `contents: read`).

---

## 2. Inventario: funcionalidades REALES vs SIMULADAS/PENDIENTES

| Área | Estado | Evidencia y matices |
|---|---|---|
| **Bandeja** | **Real (parcial)** | `src/components/InboxClient.tsx` + `src/app/inbox/page.tsx`: lista ordenada, filtros (`all/open/pending/unread/resolved`), búsqueda por nombre/último mensaje, prioridad, resolución/reapertura, no leído, asignación, etiquetas, modo `automatic/human` y pestaña de notas. No hay botón de *snooze* (el enum `snoozed` existe), ni actualización en tiempo real (solo `fetch` al seleccionar y `router.refresh()`). |
| **Canales (9 adaptadores)** | **Reales con salvedades** | `src/channels/*.ts`: widget, WhatsApp, Telegram, Instagram, Messenger, email (Resend), SMS y voz (Twilio), API interna. `normalize()` y `send()` reales vía `fetch`; `src/channels/registry.ts` centraliza verify/normalize/send. **Salvedades**: verificación fail-open en varios adaptadores (§4), `attachments` solo guarda una URL de Graph sin descargar el archivo, voz no mantiene audio (diseño serverless), el `inboxId` que envía el widget se ignora en el webhook genérico. |
| **Motor conversacional** | **Real** | `src/engine/handler.ts` (reglas → RAG TF-IDF → LLM → extractivo → fallback), `rules.ts` (3 reglas deterministas + parser JSON), `rag.ts` (tokenización, TF-IDF, citas), `llm.ts` (OpenAI-compatible con timeout). Handoff a humano y efectos (etiqueta/prioridad) reales. **Pendiente**: las reglas son constantes en código (`defaultRules`); `parseRulesConfig()` no se usa en ninguna ruta; no hay editor de reglas ni persistencia de reglas; los `embedding` nunca se generan (RAG es léxico, con un prior de +0.02 si el artículo trae vector). |
| **Persistencia** | **Real** | `src/lib/db/index.ts` elige Postgres si `DATABASE_URL`, si no JSON local; `local-store.ts` (mutex en `globalThis`, escritura atómica, colecciones nuevas: teams/tags/notes/webhookEvents/integrationSettings); `postgres-store.ts` (DDL parametrizado, mapeo snake→camel, idempotencia por `channel_message_id`). Esquema en `src/lib/db/schema.sql` y migraciones `0001_init.sql` + `0002_auth_and_collaboration.sql`. |
| **Auth** | **Real pero rota en la frontera web** | `src/app/api/_lib/auth.ts`: cookie HMAC con `scrypt`, expiración 7 días, `httpOnly/sameSite=lax/secure en prod`; `API_KEY` por `x-api-key`/Bearer; `publicUser()` quita `passwordHash`. Rutas `/api/auth/{login,logout,session}`, `/login` + `LoginClient.tsx` con credencial demo, `src/middleware.ts` protege páginas. **Fallos P0**: el token que emite la API (`v1.<b64url>.<firma b64url>`, payload con `sub/email/role`) **no coincide** con el que valida el middleware (`<b64url>.<firma hex>`, payload con `userId`, secreto derivado distinto, `AUTH_SECRET` vs `SESSION_SECRET`). Resultado: el middleware redirige a `/login` incluso tras iniciar sesión. Además los roles (`owner/admin/agent/viewer`) solo se comprueban como "autenticado": **no hay autorización por rol**. |
| **Equipos / etiquetas / notas** | **API y Store reales; UI parcial** | Rutas `/api/teams`, `/api/team-members`, `/api/tags`, `/api/tags/[id]`, `/api/conversations/[id]/notes`; tablas y RLS en `0002`. La bandeja gestiona etiquetas y notas. La navegación (`AppShell.tsx`) enlaza `/equipos`, `/etiquetas`, `/automatizaciones`, `/configuracion`, `/contactos`, `/pipeline`: **esos `page.tsx` no existen en la instantánea** (enlaces muertos). Pertenencia a equipos solo sembrada (`seed.ts`), sin UI de alta/baja. |
| **Webhooks** | **Reales (genérico + dedicado)** | `src/app/api/webhooks/[channel]/route.ts` (verificación, normalización, persistencia, auto-reply opcional) y `src/app/api/webhooks/telegram/route.ts` (exige `secret_token`, límite de 256 KB, dedup por `update_id`, `WebhookEvent`, publica a n8n, respeta `mode`). `/api/webhook-events` expone el registro (con auth). El genérico **no** usa `zod`, **no** limita tamaño y **no** comprueba `inbox.enabled`. |
| **n8n** | **Parcialmente real** | `telegram/route.ts` publica `message.created` a `N8N_WEBHOOK_URL` con `x-api-key: API_KEY` y timeout de 8 s; `/api/n8n/outbound/route.ts` recibe mensajes salientes con API key, respeta `mode` y registra idempotencia. **Pendiente**: envío síncrono dentro del webhook (riesgo de 15 s), sin cola/reintentos; `mode` por defecto `automatic`; `src/app/api/_lib/integrations.ts` comprueba `N8N_API_KEY` pero el código usa `API_KEY` (el indicador de "configurado" puede mentir). |
| **Dashboard** | **Real, mínimo** | `/api/dashboard` devuelve conteos (contactos, abiertas, pendientes, resueltas, leads, mensajes), `byChannel` y 5 conversaciones recientes; `/dashboard` + `DashboardClient.tsx`. Agregación en memoria (`Promise.all` de todos los mensajes): no escala. Sin rango de fechas, tiempo de primera respuesta/resolución ni gráficos. |
| **Pipeline / CRM** | **Simulado / incompleto** | `/crm` + `CrmClient.tsx` solo **crean y listan** deals y tareas. No hay change de etapa, kanban, completar tarea ni detalle. Los valores de la UI (`"Nuevo"`, `"En negociación"`, `"Ganado"`, `"Perdido"`) **no coinciden** con `DealStage` (`new`, `contacted`, `interested`, `quote_sent`, `negotiation`, `won`, `lost`) ni con el default SQL `'new'`. `/pipeline` no existe. |
| **Widget web** | **Real pero desprotegido** | `WidgetClient.tsx` envía a `/api/webhooks/widget`; `/api/widget/snippet` genera el snippet. Si se configura `identitySecret`, el widget propio **no envía** `X-Widget-Signature` y deja de funcionar. |

---

## 3. Fallos detectados

### 3.1 Qué compila / qué no

- **No ejecutado** `typecheck` ni `build` por instrucción explícita. Por inspección estática, en la instantánea las dos implementaciones (`LocalStore`, `PostgresStore`) ya exponen todos los métodos de `Store` (incluidos `getUserByEmail`, `deleteContact`, teams/tags/notes/webhookEvents/integrationSettings), por lo que **no se aprecia un error TS evidente de `implements Store`**. Esto corrige un estado anterior en el que ambas clases estaban incompletas.
- Sí hay un **fallo funcional de primer orden** que un build no detecta: el desajuste de formato de sesión entre `src/app/api/_lib/auth.ts` y `src/middleware.ts` (§2, P0).
- `src/middleware.ts` comenta que replica `src/lib/auth/index.ts`, **archivo que no existe** en la instantánea: hay dos implementaciones de sesión divergentes y ninguna fuente única de verdad.
- `src/app/conocimiento/page.tsx` y `src/app/crm/page.tsx` no están en el `matcher` del middleware: renderizan `getSnapshot()` en servidor **sin autenticación**.
- CI solo ejecuta `typecheck` + `build`: `npm run test:security` no está en el workflow, por lo que los helpers criptográficos pueden romperse sin fallar CI.

### 3.2 Qué datos se pierden en Vercel

- Con `DATABASE_URL` vacía, `local-store.ts` usa `join(tmpdir(), "conversa-crm", ".data")` cuando `process.env.VERCEL` está definido. El `/tmp` de una invocación **no se comparte con otras ni sobrevive al deploy**: mensajes, contactos, credenciales cifradas y eventos desaparecen. `/api/health` seguirá diciendo `storage: "local"`.
- `seedIfEmpty()` / `seedPostgresIfEmpty()` existen en `src/lib/db/index.ts` pero **no se llaman desde ningún punto de entrada** (no hay `src/instrumentation.ts`). En local el JSON se siembra solo; en Postgres una base nueva queda sin workspace, sin owner y sin los 9 inboxes → `/api/auth/login` no encuentra usuario y los webhooks devuelven `Canal no configurado`.
- Si se aplica solo `0001_init.sql`, faltan `password_hash`, `conversations.mode` y las 6 tablas nuevas: `PostgresStore` lanzará `relation ... does not exist` en `/api/state`, notas, equipos, etiquetas y eventos. Hay que aplicar **0001 y 0002**.
- Sin `CREDENTIALS_ENCRYPTION_KEY`, `src/lib/crypto.ts` deriva una clave fija de desarrollo: las credenciales guardadas quedan cifradas con una clave pública y, al rotar la clave, los valores antiguos se desciftran como `""` (pérdida silenciosa).
- `Conversation.mode` y `User.passwordHash` **sí se persistían ya** en el `PostgresStore` observado, pero solo tras aplicar 0002.

### 3.3 Qué no persiste

- Reglas del motor: `defaultRules` es un array en código; no hay tabla ni ruta para reglas configurables.
- `embedding` de artículos: columna JSONB y código preparado en `rag.ts`, pero `/api/articles` nunca calcula un vector.
- Estado de "snooze" y de timely metrics: el enum existe, la UI no lo expone.
- La deduplicación por `update_id` del webhook dedicado de Telegram depende de `WebhookEvent`: con un Store que no implemente `addWebhookEvent` fallaría; en la instantánea ambos lo implementan, pero el `findDuplicate` genérico usa `listWebhookEvents?.()` opcional, así que un backend incompleto degradaría a duplicados (la idempotencia de mensajes por `channelMessageId` sí se mantiene).
- Preferencias de widget/snippet, Presence/colaboración en tiempo real, CSAT y SLA: no implementados.

### 3.4 Qué está expuesto

- `getSnapshot()` (`src/lib/snapshot.ts`) devuelve `users` **sin sanear**: los server components `/inbox`, `/crm` y `/conocimiento` serializan el snapshot al cliente y `/api/state` lo responde. Aunque `/api/state` ya exige auth, el `passwordHash` (hash scrypt, no texto plano) llega al navegador, contraviniendo el comentario de `src/lib/types.ts` ("Nunca se envía al navegador").
- `/conocimiento` y `/crm` son **públicos** en la instantánea (fuera del matcher de middleware) y contienen artículos, contactos, conversaciones y deals.
- `/api/health` y `/api/widget/snippet` son públicos por diseño; el snippet solo genera JS inofensivo.
- Endpoint `/api/auth/session` devuelve `{ user: null }` sin 401: correcto para UI, pero revela nada sensible.
- La credencial demo (`owner@conversa.local` / `Demo1234!`) está **escrita en claro** en `src/components/LoginClient.tsx` y `src/lib/db/seed.ts`; si no se define `SEED_ADMIN_PASSWORD`, cualquier visitante puede entrar en local (y en producción si se siembra con valores por defecto).

---

## 4. Problemas de seguridad concretos (sin secretos)

1. **Sesión duplicada e incompatible (P0).** `src/app/api/_lib/auth.ts` firma `v1.<payload>.<firma base64url>` con `SESSION_SECRET || CREDENTIALS_ENCRYPTION_KEY || constante`; `src/middleware.ts` espera `<payload>.<firma hex>` con payload `userId`, derivada de `AUTH_SECRET` o `SHA256(label:CREDENTIALS_ENCRYPTION_KEY)`. El navegador nunca pasa el matcher. Además `.env.example` define `AUTH_SECRET`, que la API **no lee**, y no define `SESSION_SECRET`, que la API sí lee. No hay `src/lib/auth/index.ts` que unifique.
2. **Sin autorización por rol.** `requireApiUser()` solo comprueba identidad; cualquier sessión/API key puede `DELETE /api/contacts/[id]?confirm=true`, PATCHar cualquier conversación, modificar integraciones o publicar artículos. No hay comprobación de `owner/admin/agent/viewer`, ni de pertenencia al workspace más allá del `DEFAULT_WORKSPACE_ID` global.
3. **Webhooks fail-open.** En `src/channels/widget.ts`, `telegram.ts`, `api.ts`, `email.ts` y `meta.ts`, si no hay secreto configurado `verify()` devuelve `true`. `email.ts` acepta el webhook aunque haya secreto si no viene firma (`return true` al final). `src/channels/twilio.ts` devuelve `true` si no hay cabecera `X-Twilio-Signature`, o si no puede reconstruir la URL (el route handler no pasa la URL absoluta: `root.url` está vacío). `src/app/api/webhooks/[channel]/route.ts` no comprueba `inbox.enabled`, usa el primer inbox del canal aunque esté desactivado, no limita tamaño y valida el challenge de Meta con `===` (no tiempo constante). Solo `src/app/api/webhooks/telegram/route.ts` es estricto. **Cualquier anónimo puede inyectar mensajes/contactos** en la bandeja si el canal no tiene secreto.
4. **Hash de contraseña al cliente.** Ver §3.4. Sanear con `publicUser()` antes de `getSnapshot()`.
5. **Fallback de claves inseguro en producción.** `CREDENTIALS_ENCRYPTION_KEY` ausente → clave derivada de una constante; `SESSION_SECRET` ausente → usa la de cifrado o una constante. No hay "fail closed" en producción.
6. **Contraseña demo conocida y sin rate limiting.** `LoginClient.tsx` muestra las credenciales; `/api/auth/login` no limita intentos ni aplica backoff (scrypt ayuda, pero no evita fuerza bruta distribuida).
7. **Logout por GET** (`/api/auth/logout` expone `GET = POST`): susceptible a CSRF para cerrar sesión (impacto bajo, pero evitable).
8. **SSL sin verificación.** `postgres-store.ts` usa `ssl: { rejectUnauthorized: false }` para hosts remotos: expone la conexión a MITM si la red está comprometida.
9. **Indicadores de integración engañosos.** `N8N_API_KEY` vs `API_KEY` (§2) y `src/lib/utils.ts:workspaceId()` toma `DEFAULT_WORKSPACE_ID` global: no hay aislamiento multi-tenant real aunque el esquema tenga `workspace_id`.
10. **Widget suplantable.** `WidgetClient.tsx` permite elegir `externalContactId` y `externalMessageId` arbitrarios, y no firma el cuerpo; sin `identitySecret` cualquiera puede hacerse pasar por cualquier visitante.
11. **RLS parcial.** `0001_init.sql` deja RLS desactivado en las 9 tablas originales; `0002` la activa solo en las 6 nuevas. Es defendible porque el navegador nunca habla con Supabase, pero la cadena `DATABASE_URL` (service_role) es todo el perímetro: cualquier fuga equivale a acceso total.

---

## 5. Compatibilidad Vercel y qué falta para producción

**Compatible por diseño:** sin listeners persistentes, correo por webhook, cliente `pg` diferido, todas las rutas `force-dynamic`, `maxDuration: 15`, funciones puras en `src/channels/crypto.ts` y `src/lib/security/index.ts`, cabeceras de seguridad en `vercel.json`, region `iad1`.

**Falta / riesgos:**

- Configurar `DATABASE_URL` **pooled** y aplicar **0001 + 0002**; luego **sembrar** (llamando a `seedIfEmpty()` desde un `instrumentation.ts` o script) y cambiar `SEED_ADMIN_PASSWORD`.
- Unificar el secreto y formato de sesión (AUTH_SECRET/SESSION_SECRET) antes de desplegar.
- Definir `API_KEY` (la usan `/api/n8n/outbound`, `requireApiKey` y el dispatch a n8n), `N8N_WEBHOOK_URL`, `CREDENTIALS_ENCRYPTION_KEY` y los secretos de cada webhook. La plantilla y el código no concuerdan en varios nombres.
- El flujo Telegram→n8n es **síncrono**: verificación + escrituras + HTTP a n8n (8 s) + posible LLM (8 s) pueden acercarse o superar los 15 s. Hay que responder 2xx y diferir.
- `/api/health` solo reporta si `DATABASE_URL` existe: **no prueba conectividad**, por lo que un pool caído sigue devolviendo `status: ok`.
- Sin cola, cron, reintentos ni alertas de entrega; sin backup/restore ni plan de rotación de claves.
- CI no ejecuta `npm run test:security` ni `check:env`; agregar ambos como gate.
- Los enlaces `/contactos`, `/pipeline`, `/equipos`, `/etiquetas`, `/automatizaciones`, `/configuracion` del `AppShell` llevan a 404 en la instantánea.

---

## 6. Plan priorizado (estimación breve)

### P0 — Bloqueantes (1–2 días)
| Acción | Por qué | Est. |
|---|---|---|
| Unificar sesión: un solo módulo/formato/secreto compartido por Edge y Node (o quitar la validación de token del middleware y dejarla en el servidor); alinear `AUTH_SECRET`/`SESSION_SECRET` | Tras login, todas las páginas protegidas redirigen a `/login` | 4–6 h |
| Añadir `/conocimiento` y `/crm` al matcher del middleware (o proteger en servidor) y sanear `users` en `getSnapshot()` con `publicUser()` | Exposición de datos y de hashes | 2–3 h |
| Arranque que aplique/verifique 0001+0002 y llame a `seedIfEmpty()`; forzar cambio de `SEED_ADMIN_PASSWORD` en producción | Base Postgres vacía e inicio de sesión imposible | 3–4 h |
| Fail-closed de `CREDENTIALS_ENCRYPTION_KEY` y secreto de sesión en producción; eliminar credencial demo del UI o condicionarla a `NODE_ENV !== "production"` | Seguridad | 2 h |

### P1 — Importante (3–5 días)
| Acción | Est. |
|---|---|
| Webhooks fail-closed: secreto obligatorio, `inbox.enabled`, límite de bytes, `zod`, comparación en tiempo constante en el challenge de Meta, y firma del widget propio | 1–1,5 días |
| Autorización por rol y alcance por workspace en todas las rutas; `requireApiKey` por integración; rate limit en `/api/auth/login`; quitar logout por GET | 1 día |
| n8n fuera de la respuesta del webhook: cola/Cron con reintentos, `WebhookEvent` como registro de entrega, unificar `API_KEY`/`N8N_API_KEY` | 1 día |
| Sincronizar documentación (`README`, `ROADMAP`, `ARCHITECTURE`, `DEPLOYMENT`, `VERCEL`, `DATA_MODEL`) con el código real; añadir `test:security` y `check:env` al CI | 0,5 día |

### P2 — Completar producto (1–2 semanas)
- Crear las páginas que ya están en la navegación (contactos, pipeline, equipos, etiquetas, automatizaciones, configuración) y editar reglas desde UI con persistencia (~4–5 días).
- Alinear etapas de `DealStage`, añadir cambio de etapa/tareas completadas y dashboard con métricas reales y agregación SQL (~3 días).
- Generación de embeddings + búsqueda vectorial real,退 graceful a TF-IDF (~2 días).
- Pruebas de integración de canales/Store, backup/restore, runbook de incidentes y rotación de claves (~2 días).

---

## 7. Qué se conserva y qué se cambia (justificado)

**Se conserva:**
- **Next.js 15 + TS estricto + App Router**: ya compila la estructura y `vercel.json`/CI están alineados.
- **La abstracción `Store` y sus dos implementaciones**: permiten desarrollo sin servicios y producción en Postgres; ambas están completas y parametrizadas.
- **`schema.sql` + migraciones 0001/0002**: idempotentes, con índices, RLS en las tablas nuevas y columnas de auth/mode.
- **La capa de canales con `fetch` y contratos comunes**: adding un canal no obliga a tocar bandeja ni motor; no hay SDKs que inflar el bundle.
- **El motor por fases (reglas → RAG → LLM → fallback)**: es determinista por defecto (`BOT_AUTO_REPLY=false`) y deja el control humano.
- **Primitivas criptográficas** (`src/lib/security/index.ts`, `src/channels/crypto.ts`, `src/lib/crypto.ts`): tiempo constante, AES-256-GCM y helpers sin efectos de importación; solo hay que **usarlas de forma estricta**.
- **Idempotencia por `channelMessageId`** (UNIQUE + `ON CONFLICT DO NOTHING`) y `/api/health` sin dependencias.

**Se cambia:**
- **Autenticación**: de dos implementaciones divergentes a una fuente única de verdad; el middleware deja de validar un formato ajeno. Razón: es el bloqueo funcional P0 y la causa de que la UI parezca rota tras login.
- **`getSnapshot()`**: devolver `users` ya saneados (`publicUser`). Razón: un hash scrypt no es texto plano, pero sigue siendo material sensible y el propio tipo lo prohíbe.
- **Verificación de webhooks**: de "secreto opcional / fail-open" a "secreto obligatorio en producción". Razón: hoy cualquier persona puede inyectar mensajes si el canal está sin secreto; la guía `docs/SECURITY.md` ya lo advierte pero el código no lo aplica.
- **Bootstrap de datos**: de "sembrar en local, en Postgres quizá" a "sembrar siempre en生产 vía instrumentation". Razón: sin owner no hay login y sin inboxes no hay webhooks.
- **Nombres de variables**: `AUTH_SECRET` vs `SESSION_SECRET`, `API_KEY` vs `N8N_API_KEY`. Razón: los indicadores de "configurado" y el runtime usan variables distintas.
- **n8n síncrono → diferido** y **mode por defecto**: razón: límite de 15 s y riesgo de bucles/recursos.
- **Documentación**: `docs/ROADMAP.md`, `docs/ARCHITECTURE.md` y `docs/DEPLOYMENT.md` afirman que "no hay código399", rutas ni migraciones"; es **falso** en la instantánea. Mantenerlos actualizados evita que el siguiente desarrollador tome decisiones basadas en un estado inexistente.
- **CRM/pipeline**: de lista de creación a tablero con etapas alineadas al enum. Razón: hoy los valores de la UI no coinciden con el modelo ni con la BD.

---

### Nota final de honestidad

No se verificó la compilación: el alcance excluía `build`/`typecheck`. Los hallazgos de seguridad y de flujo se basan en lectura directa de las rutas y adaptadores citados. Dado que el repositorio estaba siendo modificado concurrentemente, **revalide los puntos P0 contra el árbol final** antes de corregirlos.
