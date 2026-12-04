import { InboxClient } from "@/components/InboxClient";
import { getSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

export default async function InboxPage() {
  const snapshot = await getSnapshot();
  return (
    <InboxClient
      conversations={snapshot.conversations}
      counts={snapshot.counts}
      users={snapshot.users.map(({ id, name, email, role }) => ({ id, name, email, role }))}
    />
  );
}
