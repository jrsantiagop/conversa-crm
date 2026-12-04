import { NextResponse } from "next/server";
import { isPrincipal, requireApiUser } from "@/app/api/_lib/auth";
import { jsonError } from "@/app/api/_lib/http";
import { integrationView, knownIntegrationKeys } from "@/app/api/_lib/integrations";
import { getStore } from "@/lib/db";
import { workspaceId } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ key: string }> };

/** Estado real de una integración (telegram, n8n, api, ...). Sin secretos. */
export async function GET(request: Request, context: Ctx) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;

  const { key } = await context.params;
  const cleanKey = key?.trim().toLowerCase();
  if (!cleanKey) return jsonError(400, "Falta la clave de integración");

  const store = getStore();
  const setting = (await store.listIntegrationSettings(workspaceId())).find(
    (item) => item.key === cleanKey,
  );
  if (!setting && !knownIntegrationKeys().includes(cleanKey)) {
    return jsonError(404, "Integración no encontrada");
  }

  return NextResponse.json(integrationView(cleanKey, setting));
}
