import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/AppShell";
import { getSnapshot } from "@/lib/snapshot";

/**
 * Inter se embebe en el bundle en tiempo de build: la app no depende de las
 * fuentes instaladas en el sistema operativo del usuario.
 */
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
  fallback: ["system-ui", "sans-serif"],
});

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
    <html lang="es" className={inter.variable}>
      <body className={inter.className}>
        <AppShell unread={unread}>{children}</AppShell>
      </body>
    </html>
  );
}
