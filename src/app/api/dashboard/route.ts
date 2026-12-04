import { NextResponse } from "next/server";
import { isPrincipal, requireApiUser } from "@/app/api/_lib/auth";
import { getStore } from "@/lib/db";
import type { ChannelType } from "@/lib/types";
import { workspaceId } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Métricas calculadas a partir del Store; ningún dato es inventado. */
export async function GET(request: Request) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;

  const store = getStore();
  const wsId = workspaceId();
  const [conversations, contacts, deals] = await Promise.all([
    store.listConversations(wsId),
    store.listContacts(wsId),
    store.listDeals(wsId),
  ]);
  const messageLists = await Promise.all(conversations.map((c) => store.listMessages(c.id)));
  const messagesTotal = messageLists.reduce((total, list) => total + list.length, 0);

  const channelCounts = new Map<ChannelType, number>();
  for (const conversation of conversations) {
    channelCounts.set(conversation.channel, (channelCounts.get(conversation.channel) ?? 0) + 1);
  }
  const byChannel = Array.from(channelCounts, ([channel, count]) => ({ channel, count })).sort(
    (a, b) => b.count - a.count || a.channel.localeCompare(b.channel),
  );

  const contactNames = new Map(contacts.map((contact) => [contact.id, contact.name]));
  const messageCounts = new Map(
    conversations.map((conversation, index) => [conversation.id, messageLists[index]?.length ?? 0]),
  );
  const ordered = conversations
    .slice()
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  const recent = ordered.slice(0, 5).map((conversation) => ({
    id: conversation.id,
    channel: conversation.channel,
    status: conversation.status,
    mode: conversation.mode ?? "automatic",
    subject: conversation.subject,
    contactId: conversation.contactId,
    contactName: contactNames.get(conversation.contactId) ?? "Contacto desconocido",
    lastMessageAt: conversation.lastMessageAt,
    messageCount: messageCounts.get(conversation.id) ?? 0,
  }));

  return NextResponse.json({
    counts: {
      contacts: contacts.length,
      open: conversations.filter((c) => c.status === "open").length,
      pending: conversations.filter((c) => c.status === "pending").length,
      resolved: conversations.filter((c) => c.status === "resolved").length,
      leads: deals.filter((d) => d.stage === "new" || d.stage === "contacted").length,
      messages: messagesTotal,
    },
    byChannel,
    recent,
  });
}
