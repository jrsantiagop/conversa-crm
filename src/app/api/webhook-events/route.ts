import { NextResponse } from "next/server";
import { isPrincipal, requireApiUser } from "@/app/api/_lib/auth";
import { getStore } from "@/lib/db";
import { workspaceId } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;

  const url = new URL(request.url);
  const rawLimit = Number(url.searchParams.get("limit") ?? "50");
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 500) : 50;

  const events = (await getStore().listWebhookEvents(workspaceId()))
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);

  return NextResponse.json(events);
}
