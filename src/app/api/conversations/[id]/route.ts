import { NextResponse } from "next/server";
import { z } from "zod";
import { isPrincipal, requireApiUser } from "@/app/api/_lib/auth";
import { jsonError, parseBody } from "@/app/api/_lib/http";
import { getStore } from "@/lib/db";
import type { Conversation } from "@/lib/types";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const PatchConversationSchema = z.object({
  status: z.enum(["open", "pending", "resolved", "snoozed"]).optional(),
  priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
  assigneeId: z.string().max(200).optional(),
  labels: z.array(z.string().max(80)).max(50).optional(),
  unread: z.boolean().optional(),
  /** "human" bloquea las respuestas automáticas de n8n/bot. */
  mode: z.enum(["automatic", "human"]).optional(),
  subject: z.string().trim().max(300).optional(),
});

export async function PATCH(request: Request, context: Ctx) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;

  const { id } = await context.params;
  const parsed = await parseBody(request, PatchConversationSchema);
  if (!parsed.ok) return parsed.response;

  const store = getStore();
  const current = await store.getConversation(id);
  if (!current) return jsonError(404, "Conversación no encontrada");

  const body = parsed.data;
  const updated: Conversation = {
    ...current,
    ...(body.status ? { status: body.status } : {}),
    ...(body.priority ? { priority: body.priority } : {}),
    ...(body.assigneeId !== undefined ? { assigneeId: body.assigneeId || undefined } : {}),
    ...(body.labels ? { labels: body.labels } : {}),
    ...(body.unread !== undefined ? { unread: body.unread } : {}),
    ...(body.mode ? { mode: body.mode } : {}),
    ...(body.subject !== undefined ? { subject: body.subject || undefined } : {}),
    updatedAt: new Date().toISOString(),
  };

  return NextResponse.json(await store.upsertConversation(updated));
}
