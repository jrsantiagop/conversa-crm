/**
 * Webhook dedicado de Telegram.
 *
 * Esta ruta tiene prioridad sobre `src/app/api/webhooks/[channel]/route.ts`.
 * Diferencias respecto al webhook genérico:
 *  - exige siempre el `secret_token` (cabecera `X-Telegram-Bot-Api-Secret-Token`);
 *  - deduplica por `update_id` usando `Store.addWebhookEvent`;
 *  - respeta `conversation.mode`: en `"human"` solo registra, nunca dispara n8n;
 *  - en `"automatic"` publica el contrato `message.created` en `N8N_WEBHOOK_URL`.
 *
 * Ninguna respuesta incluye el secreto ni el token del bot.
 */

import { NextResponse } from "next/server";
import { verifyAndNormalize } from "@/channels/registry";
import { asRecord, errorMessage, resolveCredential } from "@/channels/types";
import { decryptInboxCredentials } from "@/lib/crypto";
import { getStore } from "@/lib/db";
import { assertBodySize, safeEqual } from "@/lib/security";
import { handleInboundMessage } from "@/engine/handler";
import { workspaceId } from "@/lib/utils";
import type {
  AutomationMode,
  Inbox,
  Store,
  WebhookEvent,
  WebhookEventStatus,
} from "@/lib/types";

export const dynamic = "force-dynamic";

const SECRET_HEADER = "x-telegram-bot-api-secret-token";
const MAX_BODY_BYTES = 256 * 1024;
const REPLY_ENDPOINT = "/api/n8n/outbound";

interface N8nMessageCreated {
  event: "message.created";
  contact_id: string;
  conversation_id: string;
  message_id: string;
  channel: "telegram";
  direction: "incoming";
  automation_mode: AutomationMode;
  content: string;
  created_at: string;
  reply_endpoint: string;
}

interface DispatchResult {
  ok: boolean;
  status?: number;
  error?: string;
  skipped?: string;
}

async function findInbox(store: Store, wsId: string): Promise<Inbox | null> {
  const inboxes = await store.listInboxes(wsId);
  const telegram = inboxes.filter((inbox) => inbox.channel === "telegram");
  return telegram.find((inbox) => inbox.enabled) ?? telegram[0] ?? null;
}

/** Prioriza la credencial del inbox y, si no hay, la variable de entorno. */
function expectedSecret(inbox: Inbox | null): string {
  return resolveCredential(inbox?.credentials, "secretToken", "telegram").trim();
}

function unauthorized() {
  // No se devuelve ni el valor recibido ni el esperado.
  return NextResponse.json({ error: "No autorizado" }, { status: 401 });
}

function misconfigured() {
  return NextResponse.json(
    { error: "Telegram no configurado: falta TELEGRAM_WEBHOOK_SECRET" },
    { status: 503 },
  );
}

/**
 * Busca un `update_id` ya registrado. Los Stores pueden implementar deduplicación
 * propia en `addWebhookEvent`; esta lectura cubre el caso habitual y es
 * tolerante a backends que aún no exponen `listWebhookEvents`.
 */
async function findDuplicate(
  store: Store,
  wsId: string,
  updateId: string,
): Promise<WebhookEvent | null> {
  try {
    const events = await store.listWebhookEvents?.(wsId);
    if (!Array.isArray(events)) return null;
    return (
      events.find(
        (event) =>
          event.event === "telegram.update" &&
          event.source === "telegram" &&
          String(event.payload?.update_id ?? "") === updateId,
      ) ?? null
    );
  } catch {
    return null;
  }
}

/** Persiste (o actualiza) el evento. Nunca rompe la respuesta a Telegram. */
async function recordEvent(store: Store, event: WebhookEvent): Promise<void> {
  try {
    await store.addWebhookEvent(event);
  } catch (error) {
    console.warn("[telegram] no se pudo registrar el WebhookEvent:", errorMessage(error));
  }
}

/** Publica el evento en n8n. Nunca incluye credenciales en el error devuelto. */
async function dispatchToN8n(contract: N8nMessageCreated): Promise<DispatchResult> {
  const url = process.env.N8N_WEBHOOK_URL?.trim();
  if (!url) return { ok: true, skipped: "N8N_WEBHOOK_URL no configurada" };

  const apiKey = process.env.API_KEY?.trim();
  if (!apiKey) return { ok: false, error: "API_KEY no configurada en el CRM" };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
      },
      body: JSON.stringify(contract),
      signal: controller.signal,
    });
    if (!response.ok) {
      return { ok: false, status: response.status, error: `n8n respondió HTTP ${response.status}` };
    }
    return { ok: true, status: response.status };
  } catch (error) {
    const reason = controller.signal.aborted ? "tiempo de espera agotado" : errorMessage(error);
    return { ok: false, error: `No se pudo enviar a n8n: ${reason}` };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Verificación manual del webhook (por ejemplo desde un navegador).
 * El secreto se compara en tiempo constante y jamás se refleja en la respuesta.
 * Acepta `?secret_token=...` o la cabecera `X-Telegram-Bot-Api-Secret-Token`.
 */
export async function GET(request: Request) {
  const store = getStore();
  const wsId = workspaceId();
  const secret = expectedSecret(await findInbox(store, wsId));
  if (!secret) return misconfigured();

  const url = new URL(request.url);
  const provided =
    request.headers.get(SECRET_HEADER)?.trim() || url.searchParams.get("secret_token")?.trim() || "";
  if (!safeEqual(provided, secret)) return unauthorized();

  return NextResponse.json({ ok: true });
}

/** Entrada de updates de Telegram. Siempre responde 2xx tras autenticar. */
export async function POST(request: Request) {
  const store = getStore();
  const wsId = workspaceId();
  const inbox = await findInbox(store, wsId);
  if (!inbox) return NextResponse.json({ error: "Canal no configurado" }, { status: 404 });

  const plainInbox = decryptInboxCredentials(inbox);
  const secret = expectedSecret(plainInbox);
  if (!secret) return misconfigured();

  const provided = request.headers.get(SECRET_HEADER)?.trim() ?? "";
  if (!safeEqual(provided, secret)) return unauthorized();

  const rawBody = await request.text();
  if (!assertBodySize(rawBody, MAX_BODY_BYTES)) {
    return NextResponse.json({ error: "Cuerpo demasiado grande" }, { status: 413 });
  }

  let body: unknown;
  try {
    body = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    return NextResponse.json({ error: "JSON no válido" }, { status: 400 });
  }

  const update = asRecord(body);
  const rawUpdateId = update?.update_id;
  const updateId =
    typeof rawUpdateId === "number" && Number.isFinite(rawUpdateId)
      ? String(rawUpdateId)
      : typeof rawUpdateId === "string"
        ? rawUpdateId.trim()
        : "";
  if (!updateId) return NextResponse.json({ error: "Falta update_id" }, { status: 400 });

  const duplicate = await findDuplicate(store, wsId, updateId);
  if (duplicate) {
    return NextResponse.json({ ok: true, duplicate: true, update_id: updateId });
  }

  const createdAt = new Date().toISOString();
  // ID determinista: el Store deduplica por id, así que un reintento concurrente
  // devuelve el registro original en lugar de insertar otro.
  const eventId = `whevt_telegram_${updateId.replace(/[^A-Za-z0-9_-]/g, "_")}`;
  const eventPayload: Record<string, unknown> = { update_id: updateId };
  const rawMessage = asRecord(update?.message) ?? asRecord(update?.edited_message);
  if (rawMessage) {
    const rawChat = asRecord(rawMessage.chat);
    if (rawMessage.message_id !== undefined) eventPayload.message_id = rawMessage.message_id;
    if (rawChat?.id !== undefined) eventPayload.chat_id = rawChat.id;
  }

  /** El evento se escribe una sola vez, ya con el resultado final. */
  const eventFor = (
    status: WebhookEventStatus,
    payload: Record<string, unknown>,
    error?: string,
  ): WebhookEvent => ({
    id: eventId,
    workspaceId: wsId,
    event: "telegram.update",
    source: "telegram",
    payload,
    status,
    ...(error ? { error } : {}),
    createdAt,
    processedAt: new Date().toISOString(),
  });

  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  const inbound = verifyAndNormalize("telegram", { body, rawBody, headers }, plainInbox);
  if (!inbound) {
    await recordEvent(store, eventFor("delivered", { ...eventPayload, ignored: true }));
    return NextResponse.json({ ok: true, ignored: true, update_id: updateId });
  }

  const result = await handleInboundMessage(inbound, store, wsId, {
    defaultInboxName: inbox.name,
    // El CRM solo registra y sugiere: la respuesta automática la decide n8n.
    autoReply: false,
    llmConfig: null,
  });
  const conversation =
    (await store.getConversation(result.conversation.id)) ?? result.conversation;
  const automationMode: AutomationMode = conversation.mode === "human" ? "human" : "automatic";

  const response: Record<string, unknown> = {
    ok: true,
    update_id: updateId,
    contactId: result.contact.id,
    conversationId: conversation.id,
    messageId: result.inboundMessage.id,
    automation_mode: automationMode,
  };

  if (automationMode === "human") {
    await recordEvent(
      store,
      eventFor("delivered", {
        ...eventPayload,
        automation_mode: "human",
        n8n: { skipped: true, reason: "conversation.mode=human" },
      }),
    );
    return NextResponse.json({ ...response, n8n: "skipped" });
  }

  const contract: N8nMessageCreated = {
    event: "message.created",
    contact_id: result.contact.id,
    conversation_id: conversation.id,
    message_id: result.inboundMessage.id,
    channel: "telegram",
    direction: "incoming",
    automation_mode: automationMode,
    content: result.inboundMessage.body,
    created_at: result.inboundMessage.createdAt,
    reply_endpoint: REPLY_ENDPOINT,
  };

  const dispatch = await dispatchToN8n(contract);
  const status: WebhookEventStatus = dispatch.ok ? "delivered" : "failed";
  await recordEvent(
    store,
    eventFor(
      status,
      {
        ...eventPayload,
        automation_mode: automationMode,
        message_id: result.inboundMessage.id,
        conversation_id: conversation.id,
        n8n: {
          delivered: dispatch.ok,
          ...(dispatch.status !== undefined ? { status: dispatch.status } : {}),
          ...(dispatch.skipped ? { skipped: true, reason: dispatch.skipped } : {}),
          ...(dispatch.error ? { error: dispatch.error } : {}),
        },
      },
      dispatch.error,
    ),
  );

  return NextResponse.json({
    ...response,
    n8n: dispatch.ok ? "delivered" : "failed",
    ...(dispatch.skipped ? { n8nNote: dispatch.skipped } : {}),
    ...(dispatch.error ? { n8nError: dispatch.error } : {}),
  });
}
