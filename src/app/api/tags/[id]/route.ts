import { NextResponse } from "next/server";
import { isPrincipal, requireApiUser } from "@/app/api/_lib/auth";
import { jsonError } from "@/app/api/_lib/http";
import { getStore } from "@/lib/db";
import { workspaceId } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(request: Request, context: Ctx) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;

  const { id } = await context.params;
  const store = getStore();
  const exists = (await store.listTags(workspaceId())).some((tag) => tag.id === id);
  if (!exists) return jsonError(404, "Etiqueta no encontrada");

  await store.deleteTag(id);
  return NextResponse.json({ ok: true, id });
}
