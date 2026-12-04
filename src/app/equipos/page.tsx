import { EquiposClient } from "@/components/EquiposClient";
import { getSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

export default async function EquiposPage() {
  const snapshot = await getSnapshot();
  return (
    <EquiposClient
      users={snapshot.users.map(({ id, name, email, role }) => ({ id, name, email, role }))}
    />
  );
}
