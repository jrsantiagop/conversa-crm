# Prueba real de Telegram con Conversa CRM

Guía para conectar un bot de Telegram, recibir mensajes en la bandeja del CRM, publicarlos en n8n y responder desde la bandeja. No se necesita SDK: solo Telegram Bot API y `fetch`.

> **Ruta dedicada:** `https://<tu-dominio>/api/webhooks/telegram` (en local, `http://localhost:3000/api/webhooks/telegram`).
> Esta ruta tiene prioridad sobre la genérica `/api/webhooks/[channel]` y **exige secreto** en todas las peticiones.

## 1. Requisitos

1. Node.js >= 20.9 y dependencias ya instaladas (`npm install`); no hace falta reinstalar nada.
2. `npm run dev` funcionando en `http://localhost:3000`.
3. Un bot creado con @BotFather y acceso a Telegram.
4. Para el bot real, una URL HTTPS pública (túnel o despliegue). Para simular el webhook no hace falta túnel.
5. Un inbox de canal `telegram` activo en `/integraciones`.

## 2. Crear el bot y el secreto

1. Abre el chat con **@BotFather**, envía `/newbot` y guarda el token que te devuelve (parecido a `<token-de-botfather>`). **No lo pegues en issues, capturas ni logs.**
2. Envía `/setprivacy` y elige `Disable` si quieres recibir todos los mensajes de grupos. En chats privados no hace falta.
3. Genera un secreto propio, largo y aleatorio, por ejemplo con `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. En esta guía se llama `<SECRETO_TELEGRAM>`; nunca es un token real.

El secreto debe estar **en un solo lugar** y coincidir con el `secret_token` registrado en Telegram:

- variables de entorno: `TELEGRAM_WEBHOOK_SECRET=<SECRETO_TELEGRAM>`; o
- credencial `secretToken` del inbox en `/integraciones` (se guarda cifrada; requiere `CREDENTIALS_ENCRYPTION_KEY`).

Si configuras ambos, gana la credencial del inbox. La ruta dedicada falla en cerrado si no hay secreto: responde `503`.

## 3. Configurar credenciales y arrancar

1. Copia `.env.example` a `.env.local` y completa, como mínimo:

   ```dotenv
   DEFAULT_WORKSPACE_ID=default
   CREDENTIALS_ENCRYPTION_KEY=<clave-de-cifrado-de-32-bytes-en-hex>
   TELEGRAM_BOT_TOKEN=<token-de-botfather>
   TELEGRAM_WEBHOOK_SECRET=<SECRETO_TELEGRAM>
   N8N_WEBHOOK_URL=https://<tu-n8n>/webhook/crm-telegram-message
   API_KEY=<clave-compartida-con-n8n>
   ```

2. Arranca la app: `npm run dev`.
3. En `/integraciones`, revisa la tarjeta de Telegram: `botToken` y `secretToken` deben coincidir con lo anterior. `defaultChatId` es opcional (destinatario por defecto).
4. Comprueba que la ruta existe con la verificación GET del paso 4.

## 4. Verificar el webhook con GET

1. La ruta acepta el secreto por query (`?secret_token=`) o por cabecera `X-Telegram-Bot-Api-Secret-Token`:

   ```bash
   curl "http://localhost:3000/api/webhooks/telegram?secret_token=<SECRETO_TELEGRAM>"
   ```

2. Respuesta esperada: `{"ok":true}`. **La respuesta nunca contiene el secreto**, ni siquiera en errores.
3. Sin secreto o con un valor distinto: `401 {"error":"No autorizado"}`.
4. Sin secreto configurado en el servidor: `503 {"error":"Telegram no configurado: falta TELEGRAM_WEBHOOK_SECRET"}`.

> Telegram no usa este GET como handshake; es una comprobación manual del despliegue. El envío real siempre es POST con la cabecera secreta.

## 5. Registrar el webhook con el script existente

1. Expón el puerto 3000 con un túnel HTTPS, por ejemplo `ngrok http 3000`. La URL pública será `https://<tu-tunel>.ngrok-free.app/api/webhooks/telegram`.
2. Desde la raíz del proyecto ejecuta el script que ya existe (no lo reconstruyas):

   ```bash
   node --env-file=.env.local scripts/telegram-setup.mjs https://<tu-tunel>.ngrok-free.app/api/webhooks/telegram
   ```

3. El script llama a `getMe` y `setWebhook` con `allowed_updates: ["message","edited_message"]` y, si existe, `secret_token`. Imprime el username del bot, **nunca el token**.
4. Comprueba el estado con:

   ```bash
   curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getWebhookInfo"
   ```

### ⚠️ No compartir el bot entre CRM y n8n

Un mismo bot **no debe tener su webhook apuntando al CRM y a n8n a la vez**: el último `setWebhook` sobrescribe el anterior y dejarás de recibir mensajes en uno de los dos sitios. El script siempre llama a `setWebhook` sin preguntar: úsalo solo cuando seas consciente de ese cambio. Para cambiar de destino, ejecuta primero `deleteWebhook` y después registra la nueva URL; para volver al CRM, ejecuta el script de nuevo. Si usas n8n como orquestador, la integración correcta es **Telegram → CRM → n8n** (el CRM publica `message.created`), no Telegram → n8n directamente.

## 6. Probar con un mensaje real

1. Abre un chat con el bot y envía `/start` y luego `Hola, probando el CRM`.
2. El mensaje aparece en la bandeja como contacto de Telegram con nombre, texto y conversación creada.
3. La respuesta del webhook debe ser similar a:

   ```json
   {
     "ok": true,
     "update_id": 100001,
     "contactId": "cont_...",
     "conversationId": "conv_...",
     "messageId": "msg_...",
     "automation_mode": "automatic",
     "n8n": "delivered"
   }
   ```

4. Repite exactamente el mismo mensaje: Telegram enviará otro `update_id`, pero si reenvías el **mismo** `update_id` verás `{"ok":true,"duplicate":true}` y no se creará nada nuevo.
5. Mensajes sin `text` ni `caption` (sticker, foto sin texto) responden `{"ok":true,"ignored":true}` y no se registran.

## 7. Modo humano vs. automático

1. En `automatic` (valor por defecto cuando `conversation.mode` no está definido), el CRM publica el contrato `message.created` en `N8N_WEBHOOK_URL` con la cabecera `x-api-key`. El resultado queda en el `WebhookEvent` (`status: delivered` o `failed` + `error`).
2. En `human`, el CRM **solo registra** el mensaje: no llama a n8n y no envía respuesta automática. La respuesta incluye `"n8n":"skipped"`.
3. El motor conversacional del CRM tampoco responde automáticamente en esta ruta (`autoReply:false`): las respuestas las decide n8n o un operador desde la bandeja.

## 8. Verificar la respuesta saliente desde la bandeja

El endpoint existente `POST /api/conversations/[id]/messages` ya llama a `sendViaChannel`; con Telegram usa `sendMessage` con `chat_id` = `contact.externalIds.telegram` (o `defaultChatId` como respaldo).

1. Copia el `conversationId` del paso 6.
2. Ejecuta:

   ```bash
   curl -X POST "http://localhost:3000/api/conversations/<CONVERSATION_ID>/messages" \
     -H "content-type: application/json" \
     -d '{"body":"Respuesta de prueba desde el CRM","authorName":"Operador"}'
   ```

3. Revisa el campo `delivery`: debe ser `{"delivered":true,"externalMessageId":"..."}`.
4. Comprueba que el mensaje llega al chat de Telegram y que aparece en `GET /api/conversations/<CONVERSATION_ID>/messages`.
5. Si `delivery.delivered` es `false`, el propio `delivery.error` indica la causa (credenciales, `chat_id` o permisos del bot). Telegram exige que el usuario haya iniciado el chat con `/start` antes de que el bot pueda escribirle.

## 9. Simular el webhook sin Telegram

Guarda esto como `simular-telegram.mjs` en la raíz (bórralo después). Los IDs son de ejemplo:

```js
const payload = {
  update_id: 100001,
  message: {
    message_id: 42,
    from: { id: 987654321, is_bot: false, first_name: "Ana", last_name: "Pérez" },
    chat: { id: 987654321, first_name: "Ana", type: "private" },
    date: 1730000000,
    text: "Hola, quiero probar el CRM",
  },
};

const headers = { "content-type": "application/json" };
if (process.env.TELEGRAM_WEBHOOK_SECRET) {
  headers["x-telegram-bot-api-secret-token"] = process.env.TELEGRAM_WEBHOOK_SECRET;
}

const response = await fetch("http://localhost:3000/api/webhooks/telegram", {
  method: "POST",
  headers,
  body: JSON.stringify(payload),
});
console.log(response.status, await response.text());
```

Ejecútalo con `node --env-file=.env.local simular-telegram.mjs`. Repetir la ejecución con el mismo `update_id` debe devolver `duplicate:true`. Para probar un mensaje editado, cambia `message` por `edited_message`.

## 10. Troubleshooting

| Síntoma | Causa probable | Solución |
| --- | --- | --- |
| `401 {"error":"No autorizado"}` | Falta `X-Telegram-Bot-Api-Secret-Token`, no coincide, o se usó GET sin `?secret_token=` | Usa exactamente el mismo valor que `TELEGRAM_WEBHOOK_SECRET` (o `secretToken` del inbox). |
| `503 Telegram no configurado` | No hay secreto configurado | Define `TELEGRAM_WEBHOOK_SECRET` o la credencial `secretToken`. |
| `404 Canal no configurado` | No hay inbox activo de canal `telegram` | Crea/habilita el inbox desde `/integraciones`. |
| `{"ok":true,"ignored":true}` | Payload sin `message`/`edited_message` o sin `text`/`caption` | Envía un mensaje con texto; las fotos sin caption se ignoran. |
| `{"ok":true,"duplicate":true}` | `update_id` ya registrado | Comportamiento esperado; cambia el `update_id` para simular un mensaje nuevo. |
| `"n8n":"failed"` con `n8nError` | `N8N_WEBHOOK_URL` caído, `API_KEY` distinto o timeout de 8 s | Revisa la URL del workflow importado y que n8n use la misma `API_KEY`; consulta `docs/N8N_INTEGRATION.md`. |
| `"n8n":"skipped"` | `conversation.mode === "human"` o falta `N8N_WEBHOOK_URL` | Cambia el modo de la conversación o configura la URL de n8n. |
| `delivery.delivered:false` al responder | Falta `botToken`, `chat_id` inválido o el usuario no inició el chat | Configura credenciales/`defaultChatId` y pide al usuario que envíe `/start`. |
| Deja de llegar nada tras ejecutar n8n | El bot tiene el webhook apuntando a n8n | Usa un solo destino: Telegram → CRM → n8n. `deleteWebhook` y vuelve a ejecutar `scripts/telegram-setup.mjs`. |
| `getMe: Unauthorized` | Token inválido o revocado | Genera uno nuevo con `/token` en BotFather y actualiza las credenciales. |

### Comandos útiles

```bash
# Ver URL, secreto configurado y errores recientes (nunca imprime el secreto)
curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getWebhookInfo"

# Quitar el webhook (volver a getUpdates)
curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/deleteWebhook"
```

Sustituye siempre los valores literales por variables de entorno; no pegues tokens ni secretos reales en la terminal, la documentación ni un issue.
