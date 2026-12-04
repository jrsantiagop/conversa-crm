import { NextResponse } from "next/server";
import { z } from "zod";
import { isPrincipal, requireApiUser } from "@/app/api/_lib/auth";
import { parseBody } from "@/app/api/_lib/http";
import { getStore } from "@/lib/db";
import type { Team } from "@/lib/types";
import { newId, workspaceId } from "@/lib/utils";

export const dynamic = "force-dynamic";

const CreateTeamSchema = z.object({
  name: z.string().trim().min(1, "Nombre obligatorio").max(120),
  description: z.string().trim().max(500).optional(),
});

export async function GET(request: Request) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;
  return NextResponse.json(await getStore().listTeams(workspaceId()));
}

export async function POST(request: Request) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;

  const parsed = await parseBody(request, CreateTeamSchema);
  if (!parsed.ok) return parsed.response;

  const now = new Date().toISOString();
  const team: Team = {
    id: newId("team"),
    workspaceId: workspaceId(),
    name: parsed.data.name,
    ...(parsed.data.description ? { description: parsed.data.description } : {}),
    createdAt: now,
    updatedAt: now,
  };
  return NextResponse.json(await getStore().upsertTeam(team), { status: 201 });
}
