import { NextResponse } from "next/server";
import { isPrincipal, requireApiUser } from "@/app/api/_lib/auth";
import { buildIntegrationViews } from "@/app/api/_lib/integrations";
import { getStore } from "@/lib/db";
import { getSnapshot } from "@/lib/snapshot";
import { workspaceId } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * Snapshot completo para el frontend. Reutiliza getSnapshot() (no se modifica)
 * y añade equipos, etiquetas, notas, eventos e integraciones desde el Store.
 */
export async function GET(request: Request) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;

  const store = getStore();
  const wsId = workspaceId();
  const [snapshot, teams, tags, notes, webhookEvents, integrationSettings] = await Promise.all([
    getSnapshot(),
    store.listTeams(wsId),
    store.listTags(wsId),
    store.listNotes(wsId),
    store.listWebhookEvents(wsId),
    buildIntegrationViews(store, wsId),
  ]);

  return NextResponse.json({
    ...snapshot,
    conversations: snapshot.conversations.map((conversation) => ({
      ...conversation,
      mode: conversation.mode ?? "automatic",
    })),
    teams,
    tags,
    notes,
    webhookEvents,
    integrationSettings,
  });
}
