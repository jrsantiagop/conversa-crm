# Integración con n8n

Flujo recomendado: **Telegram → CRM (`/api/webhooks/telegram`) → n8n → CRM (`/api/n8n/outbound`) → Telegram**.
El CRM es la fuente de verdad: registra el mensaje, decide el modo de la conversación y publica el evento. n8n solo genera la respuesta y la devuelve al CRM.

> Un mismo bot de Telegram **no debe tener su webhook en el CRM y en n8n a la vez**. El último `setWebhook` gana y el otro deja de recibir updates. Si n8n necesita el bot, apunta siempre Telegram al CRM y deja que el CRM llame a n8n. Consulta `docs/TELEGRAM_TEST.md`, paso 5.

## 1. Contrato que envía el CRM

Cuando `conversation.mode` es `automatic` (o no está definido), el CRM hace:

```http
POST <N8N_WEBHOOK_URL>
content-type: application/json
x-api-key: <API_KEY>
```

```json
{
  "event": "message.created",
  "contact_id": "cont_...",
  "conversation_id": "conv_...",
  "message_id": "msg_...",
  "channel": "telegram",
  "direction": "incoming",
  "automation_mode": "automatic",
  "content": "Hola, quiero información",
  "created_at": "2026-12-03T10:00:00.000Z",
  "reply_endpoint": "/api/n8n/outbound"
}
```

El resultado se guarda en un `WebhookEvent` (`event: telegram.update`, `source: telegram`) con `status: delivered` o `failed` y su `error` cuando aplica. En modo `human` no se envía nada a n8n.

## 2. Variables de entorno

| Lado | Variable | Uso |
| --- | --- | --- |
| CRM | `TELEGRAM_WEBHOOK_SECRET` (o credencial `secretToken`) | Validar la cabecera de Telegram |
| CRM | `N8N_WEBHOOK_URL` | URL completa del Webhook de n8n, p. ej. `https://<tu-n8n>/webhook/crm-telegram-message` |
| CRM | `API_KEY` | Valor enviado como `x-api-key` al llamar a n8n |
| n8n | `CRM_URL` | Origen del CRM, p. ej. `http://localhost:3000` o `https://<tu-dominio>` (sin barra final) |
| n8n | `API_KEY` | Debe ser **idéntico** al `API_KEY` del CRM; se envía como `x-api-key` al volver al CRM |

Define las variables de n8n en su entorno (o reemplaza las expresiones `{{ $env.… }}` por credenciales). No escribas valores reales en el JSON importado.

## 3. Importar el workflow

1. En n8n: **Workflows → Import from File** y selecciona `n8n-crm-integration.json` de la raíz del proyecto.
2. El import crea cuatro nodos: `Webhook → IF → Edit Fields → HTTP Request`. La rama falsa del IF queda sin conectar (descarta eventos que no cumplen el contrato).
3. Abre el nodo **Webhook** y comprueba el `path`: `crm-telegram-message`. La URL real será `https://<tu-n8n>/webhook/crm-telegram-message` (en local, `http://localhost:3000/webhook/crm-telegram-message`).
4. Copia esa URL y ponla en `N8N_WEBHOOK_URL` del CRM.
5. Activa el workflow (toggle **Active**) y guarda.
6. Si cambias el `path`, actualiza también `N8N_WEBHOOK_URL`; si cambias la API key, cámbiala en ambos lados.

## 4. Qué hace cada nodo

1. **Webhook** (`n8n-nodes-base.webhook`, POST): recibe el contrato. El cuerpo queda en `$json.body`.
2. **IF** (`n8n-nodes-base.if`): comprueba con AND que `$json.body.event === "message.created"` y `$json.body.automation_mode === "automatic"`.
3. **Edit Fields** (`n8n-nodes-base.set`): prepara `{ conversationId, body, senderName }`:
   - `conversationId` ← `$json.body.conversation_id`;
   - `body` ← `Hola, hemos recibido tu mensaje. Gracias por comunicarte con nosotros`;
   - `senderName` ← `Asistente n8n`.
4. **HTTP Request** (`n8n-nodes-base.httpRequest`): `POST {{ $env.CRM_URL }}/api/n8n/outbound`, cabecera `x-api-key: {{ $env.API_KEY }}` y cuerpo JSON con los tres campos anteriores.

## 5. Sustituir el texto fijo por un modelo de IA

El workflow trae una respuesta de ejemplo para validar el cableado. Para usar un modelo:

1. Inserta un nodo entre **IF** (salida true) y **Edit Fields**: por ejemplo **OpenAI → Message → Create** o un **HTTP Request** a tu proveedor de IA compatible.
2. Pasa como prompt `{{ $json.body.content }}` y, si necesitas contexto, `{{ $json.body.conversation_id }}` para recuperar el historial desde el CRM.
3. En **Edit Fields**, cambia el campo `body` por la salida del modelo, p. ej. `{{ $json.choices[0].message.content }}` o `{{ $json.reply }}`. Mantén `conversationId` y `senderName`.
4. Conecta el nuevo nodo a **Edit Fields** y vuelve a conectar **IF → nuevo nodo** en lugar de **IF → Edit Fields**.
5. El contrato de salida hacia `/api/n8n/outbound` no cambia: `{ conversationId, body, senderName }`. Así el CRM sigue registrando y enviando por Telegram exactamente igual.

## 6. Prueba simulada

1. Con el workflow activo, simula el evento del CRM (sin token real):

   ```bash
   curl -X POST "https://<tu-n8n>/webhook/crm-telegram-message" \
     -H "content-type: application/json" \
     -H "x-api-key: <API_KEY>" \
     -d '{
       "event": "message.created",
       "contact_id": "cont_demo",
       "conversation_id": "conv_demo",
       "message_id": "msg_demo",
       "channel": "telegram",
       "direction": "incoming",
       "automation_mode": "automatic",
       "content": "Hola, probando n8n",
       "created_at": "2026-12-03T10:00:00.000Z",
       "reply_endpoint": "/api/n8n/outbound"
     }'
   ```

2. En el historial de ejecuciones de n8n deben aparecer cuatro nodos en verde: Webhook, IF, Edit Fields y HTTP Request (200).
3. Prueba ahora el flujo completo enviando un mensaje real a Telegram según `docs/TELEGRAM_TEST.md`, paso 6. La respuesta del webhook del CRM debe traer `"n8n":"delivered"`.
4. Comprueba el mensaje en el chat y en `GET /api/conversations/<CONVERSATION_ID>/messages`.
5. Para verificar la ruta de salida de forma aislada usa `POST /api/conversations/<CONVERSATION_ID>/messages` (paso 8 de la guía de Telegram).

## 7. Troubleshooting

| Síntoma | Causa probable | Solución |
| --- | --- | --- |
| El IF sale por la rama falsa | El evento no es `message.created` o `automation_mode` es `human` | Revisa el payload recibido en el Webhook; en modo humano el CRM no debe disparar n8n. |
| Webhook devuelve 404 | Workflow desactivado o `path` distinto | Actívalo y comprueba `https://<tu-n8n>/webhook/crm-telegram-message`. |
| HTTP Request devuelve 401 | `x-api-key` distinto entre CRM y n8n | Usa el mismo valor de `API_KEY` en ambos entornos. |
| HTTP Request devuelve 404 | Falta el endpoint `/api/n8n/outbound` o `CRM_URL` mal formado | Confirma que el endpoint existe y que `CRM_URL` no termina en `/`. |
| El CRM responde `"n8n":"failed"` | `N8N_WEBHOOK_URL` inalcanzable o timeout de 8 s | Revisa la URL, la conectividad y el historial de n8n; el error exacto está en el `WebhookEvent`. |
| `delivery.delivered:false` en el CRM | Falta `botToken`, `chat_id` o el usuario no inició el chat | Configura las credenciales de Telegram y pide `/start` al usuario. |
| Llegan respuestas duplicadas | Se reenvió el mismo payload desde n8n | No reintentos manualmente el `message.created`; el CRM deduplica por `update_id`. |
| Mensajes entrantes que no llegan a n8n | Telegram apunta directamente a n8n | Un solo webhook por bot: Telegram → CRM → n8n. Usa `deleteWebhook` y `scripts/telegram-setup.mjs` para restaurarlo. |
| `$env.CRM_URL` no se resuelve | Variables de n8n no cargadas | Define `CRM_URL` y `API_KEY` en el entorno de n8n o usa credenciales en el nodo HTTP Request. |

## 8. Seguridad

1. El CRM valida a Telegram con `safeEqual` sobre `X-Telegram-Bot-Api-Secret-Token`.
2. El CRM envía `x-api-key` a n8n; n8n debe devolver la misma clave al llamar a `/api/n8n/outbound`.
3. No registres tokens ni secretos en los logs; `scripts/telegram-setup.mjs` ya los oculta.
4. Usa HTTPS tanto para el webhook del CRM como para el de n8n.
