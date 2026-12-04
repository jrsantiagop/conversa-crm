# API de Conversa CRM

Base URL local: `http://localhost:3000`. Todas las respuestas son JSON. Los mensajes
de error están en español y siguen la forma `{ "error": "...", "code"?: "...", "details"?: ... }`.

## Autenticación

| Mecanismo | Uso | Detalle |
| --- | --- | --- |
| Cookie de sesión | Panel web | `conversa_session` (httpOnly, SameSite=Lax, 7 días). Se obtiene en `POST /api/auth/login`. |
| API key | Integraciones y automatizaciones | `Authorization: Bearer <API_KEY>` o `x-api-key: <API_KEY>`, comparada en tiempo constante con `process.env.API_KEY`. |

Son públicos: `POST /api/auth/login`, `GET /api/auth/logout`, `GET /api/auth/session`,
`/api/health`, `/api/webhooks/*` y `/api/widget/*`. El resto exige sesión o API key.

Códigos: `400` validación/JSON, `401` sin credenciales, `403` permiso insuficiente,
`404` recurso inexistente, `409` conflicto (confirmación, automatización desactivada),
`500` error interno.

La contraseña nunca se devuelve: las respuestas de usuario omiten `passwordHash`.

---

## Autenticación

### `POST /api/auth/login`

Inicia sesión y fija la cookie `conversa_session`.

- **Auth:** ninguna.
- **Headers:** `Content-Type: application/json`.
- **Body:** `{ "email": "string (email)", "password": "string" }`.
- **Respuesta 200:** `{ "user": { "id", "name", "email", "role", "avatarUrl?", "createdAt?" } }` + `Set-Cookie`.
- **Errores:** `400` JSON/email inválido; `401` credenciales incorrectas.

```bash
curl -i -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"owner@conversa.local","password":"Demo1234!"}' -c cookies.txt
```

### `GET /api/auth/logout`

Expira la cookie de sesión. **Auth:** ninguna. **Respuesta 200:** `{ "ok": true }`.

```bash
curl -i -b cookies.txt http://localhost:3000/api/auth/logout
```

### `GET /api/auth/session`

- **Auth:** ninguna. **Respuesta 200:** `{ "user": {...} | null }`.

```bash
curl -b cookies.txt http://localhost:3000/api/auth/session
```

---

## Dashboard

### `GET /api/dashboard`

Métricas reales calculadas desde el Store (sin datos de ejemplo).

- **Auth:** sesión o API key.
- **Respuesta 200:**
  ```json
  {
    "counts": {
      "contacts": 0,
      "open": 0,
      "pending": 0,
      "resolved": 0,
      "leads": 0,
      "messages": 0
    },
    "byChannel": [{ "channel": "widget", "count": 0 }],
    "recent": [
      {
        "id": "conv_...", "channel": "widget", "status": "open",
        "mode": "automatic", "subject": "...", "contactId": "...",
        "contactName": "...", "lastMessageAt": "...", "messageCount": 0
      }
    ]
  }
  ```
  `leads` = deals en etapa `new` o `contacted`; `messages` = total de mensajes;
  `recent` = 5 conversaciones ordenadas por `lastMessageAt`.
- **Errores:** `401`.

```bash
curl -b cookies.txt http://localhost:3000/api/dashboard
```

### `GET /api/state`

Snapshot completo para el frontend: `workspace`, `users`, `conversations` (cada una con
`mode`, por defecto `"automatic"`), `contacts`, `inboxes` (sin secretos, solo `credentialKeys`),
`articles`, `deals`, `tasks`, `counts`, más `teams`, `tags`, `notes`, `webhookEvents` e
`integrationSettings` (vistas seguras, sin valores de configuración).

- **Auth:** sesión o API key. **Errores:** `401`.

```bash
curl -b cookies.txt http://localhost:3000/api/state
```

---

## Contactos

### `GET /api/contacts`

Lista contactos. Búsqueda de duplicados:

- **Query:** `duplicate=email|phone&value=<texto>` (ambos obligatorios juntos).
- **Respuesta 200:** array de contactos; con `duplicate`, solo los que coinciden
  (comparación insensible a mayúsculas). Array vacío = sin duplicados.
- **Errores:** `400` parámetros inválidos; `401`.

```bash
curl -b cookies.txt 'http://localhost:3000/api/contacts?duplicate=email&value=juan%40example.com'
```

### `POST /api/contacts`

- **Auth:** sesión o API key. **Headers:** `Content-Type: application/json`.
- **Body:** `{ "name": "string", "email?": "string", "phone?": "string",
  "attributes?": { [key: string]: string|number|boolean|null },
  "externalIds?": { [channel: string]: string } }`.
- **Respuesta 201:** el `Contact` creado.
- **Errores:** `400` validación; `401`.

```bash
curl -b cookies.txt -X POST http://localhost:3000/api/contacts \
  -H 'Content-Type: application/json' \
  -d '{"name":"Juan Pérez","email":"juan@example.com","attributes":{"origen":"web"}}'
```

### `GET /api/contacts/[id]`

- **Auth:** sesión o API key. **Respuesta 200:** `Contact`. **Errores:** `401`, `404`.

```bash
curl -b cookies.txt http://localhost:3000/api/contacts/contact_123
```

### `PATCH /api/contacts/[id]`

- **Body (parcial):** `name`, `email`, `phone`, `attributes`, `externalIds`.
  `attributes` y `externalIds` se fusionan superficialmente con los existentes.
  Enviar `""` en `email`/`phone` los elimina. Para etiquetas usa `attributes`:
  `labels` pertenece a las conversaciones, no a los contactos.
- **Respuesta 200:** `Contact` actualizado. **Errores:** `400`, `401`, `404`.

```bash
curl -b cookies.txt -X PATCH http://localhost:3000/api/contacts/contact_123 \
  -H 'Content-Type: application/json' \
  -d '{"name":"Juan Pérez","attributes":{"vip":true}}'
```

### `DELETE /api/contacts/[id]`

- **Auth:** sesión o API key. **Query obligatoria:** `confirm=true`.
- **Sin confirmar:** `409` `{ "error": "Se requiere confirmación...", "code": "confirmation_required" }`.
- **Respuesta 200:** `{ "ok": true, "id": "..." }`. **Errores:** `401`, `404`, `409`.

```bash
curl -b cookies.txt -X DELETE 'http://localhost:3000/api/contacts/contact_123?confirm=true'
```

---

## Etiquetas

### `GET /api/tags`

Lista etiquetas. **Auth:** sesión/API key. **Errores:** `401`.

```bash
curl -b cookies.txt http://localhost:3000/api/tags
```

### `POST /api/tags`

- **Body:** `{ "name": "string", "color?": "string" }` (color por defecto `#6366f1`).
- **Respuesta 201:** `Tag`. **Errores:** `400`, `401`.

```bash
curl -b cookies.txt -X POST http://localhost:3000/api/tags \
  -H 'Content-Type: application/json' -d '{"name":"Urgente","color":"#ef4444"}'
```

### `DELETE /api/tags/[id]`

- **Respuesta 200:** `{ "ok": true, "id": "..." }`. **Errores:** `401`, `404`.

```bash
curl -b cookies.txt -X DELETE http://localhost:3000/api/tags/tag_123
```

---

## Equipos

### `GET /api/teams`

Lista equipos. **Auth:** sesión/API key. **Errores:** `401`.

```bash
curl -b cookies.txt http://localhost:3000/api/teams
```

### `POST /api/teams`

- **Body:** `{ "name": "string", "description?": "string" }`.
- **Respuesta 201:** `Team`. **Errores:** `400`, `401`.

```bash
curl -b cookies.txt -X POST http://localhost:3000/api/teams \
  -H 'Content-Type: application/json' -d '{"name":"Soporte","description":"Atención al cliente"}'
```

### `POST /api/team-members`

- **Body:** `{ "teamId": "string", "userId": "string", "role?": "lead"|"member" }`
  (por defecto `member`). Si el usuario ya pertenece al equipo se devuelve el
  miembro existente con `duplicate: true`.
- **Respuesta 201 / 200:** `{ "member": TeamMember, "duplicate": boolean }`.
- **Errores:** `400`, `401`, `404` (equipo o usuario inexistente).

```bash
curl -b cookies.txt -X POST http://localhost:3000/api/team-members \
  -H 'Content-Type: application/json' \
  -d '{"teamId":"team_123","userId":"user-owner","role":"lead"}'
```

---

## Conversaciones

### `GET /api/conversations/[id]/notes`

Notas internas de la conversación. **Auth:** sesión/API key.
**Respuesta 200:** array de `InternalNote`. **Errores:** `401`, `404`.

```bash
curl -b cookies.txt http://localhost:3000/api/conversations/conv_123/notes
```

### `POST /api/conversations/[id]/notes`

Crea una nota privada. El `authorId`/`authorName` se toman de la sesión.
**Las notas nunca se envían al canal del cliente.**

- **Body:** `{ "body": "string" }`.
- **Respuesta 201:** `InternalNote`. **Errores:** `400`, `401`, `404`.

```bash
curl -b cookies.txt -X POST http://localhost:3000/api/conversations/conv_123/notes \
  -H 'Content-Type: application/json' -d '{"body":"Cliente espera respuesta del técnico"}'
```

### `PATCH /api/conversations/[id]`

- **Body (parcial):** `status` (`open|pending|resolved|snoozed`),
  `priority` (`low|normal|high|urgent`), `assigneeId`, `labels` (`string[]`),
  `unread` (`boolean`), `subject`, `mode` (`automatic|human`).
  `mode: "human"` bloquea las respuestas automáticas de n8n/bot.
- **Respuesta 200:** `Conversation` actualizada. **Errores:** `400`, `401`, `404`.

```bash
curl -b cookies.txt -X PATCH http://localhost:3000/api/conversations/conv_123 \
  -H 'Content-Type: application/json' -d '{"mode":"human","status":"pending"}'
```

### `GET /api/conversations/[id]/messages`

Mensajes de la conversación. **Respuesta 200:** array de `Message`.
**Errores:** `401`, `404`.

```bash
curl -b cookies.txt http://localhost:3000/api/conversations/conv_123/messages
```

### `POST /api/conversations/[id]/messages`

Envía un mensaje de agente por el canal configurado.

- **Body:** `{ "body": "string", "authorName?": "string" }`.
- **Respuesta 200:** `{ "message": Message, "delivery": { "delivered", "error?" } }`.
- **Errores:** `400`, `401`, `404`.

```bash
curl -b cookies.txt -X POST http://localhost:3000/api/conversations/conv_123/messages \
  -H 'Content-Type: application/json' -d '{"body":"Hola, ¿en qué puedo ayudarte?"}'
```

### `POST /api/conversations/[id]/suggest`

Sugiere una respuesta usando el motor conversacional; **no envía** el mensaje.

- **Respuesta 200:** `{ "reply", "rankedArticles": [{id,title,score}], "autoReplyEnabled" }`.
- **Errores:** `401`, `404`.

```bash
curl -b cookies.txt -X POST http://localhost:3000/api/conversations/conv_123/suggest
```

---

## Automatización (n8n)

### `POST /api/n8n/outbound` — webhook saliente a n8n

Registra en el CRM un mensaje generado por n8n u otra automatización. Es el
**extremo final del flujo**: nunca reenvía el mensaje a n8n, por lo que no se
producen ciclos de retroalimentación.

- **Auth:** obligatoria mediante `x-api-key: <API_KEY>` (no acepta cookie).
- **Headers:** `Content-Type: application/json`, `x-api-key`.
- **Body:**
  ```json
  {
    "conversationId": "conv_123",
    "messageId": "n8n-run-456",
    "body": "Tu pedido está listo",
    "senderName": "Asistente"
  }
  ```
  `messageId` es opcional y actúa como clave de idempotencia.
- **Comportamiento:**
  1. Valida el body con zod.
  2. Verifica que la conversación exista (`404`).
  3. Si `mode === "human"`, responde `409` con `code: "automation_disabled"`.
  4. Si `messageId` ya fue registrado en un `WebhookEvent` (`event="n8n.outbound"`,
     `source="n8n"`), devuelve el resultado anterior sin duplicar el mensaje.
  5. Guarda el mensaje como `direction: "outbound"`, `senderType: "bot"` y
     registra el `WebhookEvent` con estado `delivered`.
  6. Actualiza `lastMessageAt` y `unread` de la conversación.
- **Respuesta 200:**
  ```json
  { "ok": true, "messageId": "msg_...", "n8nMessageId": "n8n-run-456", "duplicate": false }
  ```
  En duplicados, `duplicate: true` y `messageId` es el mensaje original.
- **Errores:** `400` validación; `401` API key inválida; `404` conversación no
  encontrada; `409` automatización desactivada.

```bash
curl -X POST http://localhost:3000/api/n8n/outbound \
  -H 'Content-Type: application/json' \
  -H 'x-api-key: TU_API_KEY' \
  -d '{"conversationId":"conv_123","messageId":"n8n-run-456","body":"Tu pedido está listo","senderName":"Asistente"}'
```

### `GET /api/webhook-events`

Eventos recientes registrados (incluye los de n8n outbound).

- **Auth:** sesión o API key. **Query opcional:** `limit` (1–500, por defecto 50).
- **Respuesta 200:** array de `WebhookEvent`, ordenado por `createdAt` descendente.
- **Errores:** `401`.

```bash
curl -b cookies.txt 'http://localhost:3000/api/webhook-events?limit=20'
```

---

## Integraciones

### `GET /api/integrations/[key]`

Estado real de una integración (`telegram`, `n8n`, `api` u otra configurada).
Se deriva de `IntegrationSetting` y de las variables de entorno correspondientes
(`TELEGRAM_BOT_TOKEN`, `N8N_WEBHOOK_URL`/`N8N_API_KEY`, `API_KEY`).
**Nunca devuelve secretos ni valores de configuración**, solo `configKeys`.

- **Auth:** sesión o API key.
- **Respuesta 200:**
  ```json
  {
    "key": "telegram", "id": "int_...", "status": "connected",
    "configured": true, "source": "env", "configKeys": [],
    "lastCheckedAt": "...", "lastError": "...", "updatedAt": "..."
  }
  ```
- **Errores:** `400` clave vacía; `401`; `404` integración desconocida.

```bash
curl -b cookies.txt http://localhost:3000/api/integrations/telegram
```

### `POST /api/integrations`

Guarda credenciales de un inbox de canal (se cifran en reposo).

- **Auth:** sesión o API key.
- **Body:** `{ "inboxId": "string", "name?": "string", "enabled?": "boolean",
  "credentials?": { [key: string]: string }, "clear?": ["key"] }`.
- **Respuesta 200:** `{ "ok": true, "inbox": { id, name, channel, enabled, credentialKeys } }`.
  `credentialKeys` contiene solo nombres, nunca valores.
- **Errores:** `400` falta `inboxId`; `401`; `404` inbox no encontrado.

```bash
curl -b cookies.txt -X POST http://localhost:3000/api/integrations \
  -H 'Content-Type: application/json' \
  -d '{"inboxId":"inbox-telegram","enabled":true,"credentials":{"botToken":"..."}}'
```

---

## CRM y base de conocimiento (endpoints existentes)

### `POST /api/crm`

- **Auth:** sesión/API key. **Body:** `{ "kind": "deal"|"task", "title": "string",
  "value?": "number", "currency?": "string", "stage?": "string", "contactId?": "string",
  "dueAt?": "string" }`. Por defecto crea un deal en etapa `"Nuevo"`.
- **Respuesta 200:** `Deal` o `Task`. **Errores:** `400`, `401`.

```bash
curl -b cookies.txt -X POST http://localhost:3000/api/crm \
  -H 'Content-Type: application/json' \
  -d '{"kind":"deal","title":"Renovación","value":1200,"contactId":"contact_123"}'
```

### `POST /api/articles`

- **Body:** `{ "title": "string", "content": "string", "locale?": "string", "published?": "boolean" }`.
- **Respuesta 200:** `KnowledgeArticle`. **Errores:** `400`, `401`.

```bash
curl -b cookies.txt -X POST http://localhost:3000/api/articles \
  -H 'Content-Type: application/json' \
  -d '{"title":"Horarios","content":"Lunes a viernes de 9 a 18 h"}'
```

### `DELETE /api/articles?id=<id>`

Despublica el artículo (no lo borra físicamente). **Respuesta 200:** `{ "ok": true }`.
**Errores:** `400` sin `id`; `401`; `404`.

```bash
curl -b cookies.txt -X DELETE 'http://localhost:3000/api/articles?id=art_123'
```

### `GET /api/health`

Liveness sin dependencias; **sin autenticación**.
**Respuesta 200:** `{ "status": "ok", "timestamp", "storage", "version" }`.

```bash
curl http://localhost:3000/api/health
```
