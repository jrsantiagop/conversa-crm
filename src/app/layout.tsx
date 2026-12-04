import type { Metadata } from "next";
import "./globals.css";
import { AppShell } from "@/components/AppShell";
import { getSnapshot } from "@/lib/snapshot";

export const metadata: Metadata = {
  title: "Conversa CRM",
  description: "Un solo inbox para todos tus canales",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  let unread = 0;
  try {
    const snapshot = await getSnapshot();
    unread = snapshot.counts.unread;
  } catch {
    unread = 0;
  }

  return (
    <html lang="es">
      <body>
        <AppShell unread={unread}>{children}</AppShell>
      </body>
    </html>
  );
}
