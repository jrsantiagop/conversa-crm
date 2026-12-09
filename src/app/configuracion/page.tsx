import { ConfiguracionClient } from "@/components/ConfiguracionClient";
import { isPostgres } from "@/lib/db";
import { getSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

export default async function ConfiguracionPage() {
  const snapshot = await getSnapshot();
  return (
    <ConfiguracionClient
      workspace={{
        id: snapshot.workspace.id,
        name: snapshot.workspace.name,
        slug: snapshot.workspace.slug,
        createdAt: snapshot.workspace.createdAt,
      }}
      users={snapshot.users.map(({ id, name, email, role, createdAt }) => ({
        id,
        name,
        email,
        role,
        ...(createdAt ? { createdAt } : {}),
      }))}
      storage={isPostgres() ? "postgres" : "local"}
    />
  );
}
