import { NextResponse } from "next/server";
import { z } from "zod";
import { isPrincipal, requireApiUser } from "@/app/api/_lib/auth";
import { jsonError, parseBody } from "@/app/api/_lib/http";
import { getStore } from "@/lib/db";
import type { InternalNote } from "@/lib/types";
import { newId, workspaceId } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const CreateNoteSchema = z.object({
  body: z.string().trim().min(1, "La nota no puede estar vacía").max(5000),
});

export async function GET(request: Request, context: Ctx) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;

  const { id } = await context.params;
  const store = getStore();
  if (!(await store.getConversation(id))) return jsonError(404, "Conversación no encontrada");

  return NextResponse.json(await store.listNotes(workspaceId(), id));
}

/**
 * Nota interna: se persiste como InternalNote. Nunca se llama a sendViaChannel
 * ni a ningún adaptador de canal, por lo que el cliente jamás la recibe.
 */
export async function POST(request: Request, context: Ctx) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;

  const { id } = await context.params;
  const parsed = await parseBody(request, CreateNoteSchema);
  if (!parsed.ok) return parsed.response;

  const store = getStore();
  const conversation = await store.getConversation(id);
  if (!conversation) return jsonError(404, "Conversación no encontrada");

  const note: InternalNote = {
    id: newId("note"),
    workspaceId: workspaceId(),
    conversationId: conversation.id,
    contactId: conversation.contactId,
    authorId: auth.user.id,
    authorName: auth.user.name,
    body: parsed.data.body,
    createdAt: new Date().toISOString(),
  };

  return NextResponse.json(await store.upsertNote(note), { status: 201 });
}
