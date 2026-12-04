import { NextResponse } from "next/server";
import { z } from "zod";
import { isPrincipal, requireApiUser } from "@/app/api/_lib/auth";
import { jsonError, parseBody } from "@/app/api/_lib/http";
import { getStore } from "@/lib/db";
import type { TeamMember } from "@/lib/types";
import { newId, workspaceId } from "@/lib/utils";

export const dynamic = "force-dynamic";

const CreateMemberSchema = z.object({
  teamId: z.string().trim().min(1, "teamId obligatorio"),
  userId: z.string().trim().min(1, "userId obligatorio"),
  role: z.enum(["lead", "member"]).optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;

  const parsed = await parseBody(request, CreateMemberSchema);
  if (!parsed.ok) return parsed.response;

  const store = getStore();
  const wsId = workspaceId();
  const [teams, users, existing] = await Promise.all([
    store.listTeams(wsId),
    store.listUsers(),
    store.listTeamMembers(wsId),
  ]);
  const { teamId, userId, role } = parsed.data;

  if (!teams.some((team) => team.id === teamId)) return jsonError(404, "Equipo no encontrado");
  if (!users.some((user) => user.id === userId)) return jsonError(404, "Usuario no encontrado");

  const duplicate = existing.find((m) => m.teamId === teamId && m.userId === userId);
  if (duplicate) return NextResponse.json({ member: duplicate, duplicate: true });

  const member: TeamMember = {
    id: newId("member"),
    workspaceId: wsId,
    teamId,
    userId,
    role: role ?? "member",
    createdAt: new Date().toISOString(),
  };
  return NextResponse.json({ member: (await store.upsertTeamMember(member)), duplicate: false }, {
    status: 201,
  });
}
