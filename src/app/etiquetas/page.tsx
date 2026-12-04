import { EtiquetasClient } from "@/components/EtiquetasClient";
import { getSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

export default async function EtiquetasPage() {
  const snapshot = await getSnapshot();
  const contactTags = snapshot.contacts.flatMap((contact) => {
    const raw = contact.attributes?.tags;
    return typeof raw === "string" ? raw.split(",").map((item) => item.trim()).filter(Boolean) : [];
  });
  return (
    <EtiquetasClient
      conversationLabels={snapshot.conversations.flatMap((conversation) => conversation.labels)}
      contactTags={contactTags}
    />
  );
}
