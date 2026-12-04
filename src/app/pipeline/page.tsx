import { PipelineClient } from "@/components/PipelineClient";
import { getSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

export default async function PipelinePage() {
  const snapshot = await getSnapshot();
  return (
    <PipelineClient
      initialDeals={snapshot.deals}
      contacts={snapshot.contacts.map(({ id, name }) => ({ id, name }))}
    />
  );
}
