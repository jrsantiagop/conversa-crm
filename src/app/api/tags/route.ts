import { NextResponse } from "next/server";
import { z } from "zod";
import { isPrincipal, requireApiUser } from "@/app/api/_lib/auth";
import { parseBody } from "@/app/api/_lib/http";
import { getStore } from "@/lib/db";
import type { Tag } from "@/lib/types";
import { newId, workspaceId } from "@/lib/utils";

export const dynamic = "force-dynamic";

const CreateTagSchema = z.object({
  name: z.string().trim().min(1, "Nombre obligatorio").max(80),
  color: z.string().trim().min(1).max(40).optional(),
});

export async function GET(request: Request) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;
  return NextResponse.json(await getStore().listTags(workspaceId()));
}

export async function POST(request: Request) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;

  const parsed = await parseBody(request, CreateTagSchema);
  if (!parsed.ok) return parsed.response;

  const now = new Date().toISOString();
  const tag: Tag = {
    id: newId("tag"),
    workspaceId: workspaceId(),
    name: parsed.data.name,
    color: parsed.data.color ?? "#6366f1",
    createdAt: now,
    updatedAt: now,
  };
  return NextResponse.json(await getStore().upsertTag(tag), { status: 201 });
}
