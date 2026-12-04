/**
 * Entrada de mensajes salientes generados por n8n (o cualquier automatización).
 *
 * - Exige x-api-key válida.
 * - Respeta el modo de la conversación: en "human" la automatización está bloqueada.
 * - Idempotente por `messageId`, registrando un WebhookEvent.
 * - Guarda el mensaje como outbound/senderType "bot". NUNCA reenvía a n8n,
 *   para evitar ciclos de retroalimentación.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { sendViaChannel } from "@/channels/registry";
import { decryptInboxCredentials } from "@/lib/crypto";
import { requireApiKey } from "@/app/api/_lib/auth";
import { jsonError, parseBody } from "@/app/api/_lib/http";
import { getStore } from "@/lib/db";
import type { Message, WebhookEvent } from "@/lib/types";
import { newId, workspaceId } from "@/lib/utils";

export const dynamic = "force-dynamic";

const OutboundSchema = z.object({
  conversationId: z.string().trim().min(1, "conversationId obligatorio"),
  messageId: z.string().trim().min(1).max(200).optional(),
  body: z.string().trim().min(1, "Mensaje vacío").max(10_000),
  senderName: z.string().trim().max(120).optional(),
});

export async function POST(request: Request) {
  const authError = requireApiKey(request);
  if (authError) return authError;

  const parsed = await parseBody(request, OutboundSchema);
  if (!parsed.ok) return parsed.response;
  const { conversationId, messageId, body, senderName } = parsed.data;

  const store = getStore();
  const wsId = workspaceId();
  const conversation = await store.getConversation(conversationId);
  if (!conversation) return jsonError(404, "Conversación no encontrada");
  if (conversation.mode === "human") {
    return jsonError(409, "Automatización desactivada para esta conversación", {
      code: "automation_disabled",
      detail: "automation disabled",
    });
  }

  if (messageId) {
    const events = await store.listWebhookEvents(wsId);
    const previous = events.find(
      (event) =>
        event.event === "n8n.outbound" &&
        event.source === "n8n" &&
        event.payload?.messageId === messageId,
    );
    if (previous) {
      return NextResponse.json({
        ok: true,
        messageId: previous.payload?.outboundMessageId ?? null,
        n8nMessageId: messageId,
        duplicate: true,
      });
    }
  }

  const now = new Date().toISOString();
  const message: Message = {
    id: newId("msg"),
    conversationId: conversation.id,
    direction: "outbound",
    senderType: "bot",
    authorName: senderName ?? "Bot",
    body,
    createdAt: now,
    metadata: {
      channel: conversation.channel,
      source: "n8n",
      ...(messageId ? { n8nMessageId: messageId } : {}),
    },
  };
  const saved = await store.addMessage(message);

  await store.upsertConversation({
    ...conversation,
    status: conversation.status === "resolved" ? "open" : conversation.status,
    unread: false,
    lastMessageAt: now,
    updatedAt: now,
  });

  // Entrega por el canal de la conversación. NUNCA se vuelve a llamar a n8n:
  // este es el extremo final y por eso no hay ciclo de retroalimentación.
  const [contact, inbox] = await Promise.all([
    store.getContact(conversation.contactId),
    store.getInbox(conversation.inboxId),
  ]);
  const to = contact?.externalIds?.[conversation.channel] || contact?.email || contact?.phone;
  const delivery = inbox
    ? await sendViaChannel(
        conversation.channel,
        { body, to, subject: conversation.subject, metadata: { to } },
        decryptInboxCredentials(inbox),
      )
    : { delivered: false, error: "No se encontró el inbox de este canal" };

  const event: WebhookEvent = {
    id: newId("evt"),
    workspaceId: wsId,
    event: "n8n.outbound",
    source: "n8n",
    payload: {
      conversationId: conversation.id,
      messageId: messageId ?? null,
      outboundMessageId: saved.id,
      body,
      senderName: senderName ?? null,
    },
    status: "delivered",
    createdAt: now,
    processedAt: now,
  };
  await store.addWebhookEvent(event);

  // Intencionadamente no se llama a n8n ni a sendViaChannel: este endpoint
  // es la terminal del flujo saliente para cerrar el ciclo.
  return NextResponse.json({
    ok: true,
    messageId: saved.id,
    n8nMessageId: messageId ?? null,
    duplicate: false,
  });
}
