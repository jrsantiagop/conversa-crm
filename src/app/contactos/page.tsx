import { ContactsClient } from "@/components/ContactsClient";
import { getSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

export default async function ContactosPage() {
  const snapshot = await getSnapshot();
  return <ContactsClient initialContacts={snapshot.contacts} initialTags={[]} />;
}
