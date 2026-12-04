"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BookOpen,
  Cable,
  Columns3,
  Database,
  Inbox,
  LayoutDashboard,
  LogOut,
  Settings,
  Tags,
  Users,
  UsersRound,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { cn, initials } from "@/lib/utils";

interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: "unread";
}

const GROUPS: Array<{ label: string; items: NavItem[] }> = [
  {
    label: "Espacio de trabajo",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/inbox", label: "Bandeja de entrada", icon: Inbox, badge: "unread" },
      { href: "/contactos", label: "Contactos", icon: Users },
      { href: "/pipeline", label: "Pipeline comercial", icon: Columns3 },
    ],
  },
  {
    label: "Operaciones",
    items: [
      { href: "/equipos", label: "Equipos", icon: UsersRound },
      { href: "/etiquetas", label: "Etiquetas", icon: Tags },
      { href: "/automatizaciones", label: "Automatizaciones", icon: Workflow },
      { href: "/integraciones", label: "Integraciones", icon: Cable },
      { href: "/configuracion", label: "Configuración", icon: Settings },
    ],
  },
  {
    label: "Recursos",
    items: [
      { href: "/conocimiento", label: "Conocimiento", icon: BookOpen },
      { href: "/crm", label: "CRM", icon: Database },
    ],
  },
];

const ALL_ITEMS = GROUPS.flatMap((group) => group.items);

export function AppShell({ children, unread }: { children: React.ReactNode; unread: number }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (pathname === "/login" || pathname.startsWith("/widget/")) return;
    let alive = true;
    fetch("/api/auth/session")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { user?: SessionUser } | null) => {
        if (alive && data?.user) setUser(data.user);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [pathname]);

  // El login y el widget son superficies independientes: sin navegación de app.
  if (pathname === "/login" || pathname.startsWith("/widget/")) {
    return <>{children}</>;
  }

  const current = ALL_ITEMS.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
  const title = current?.label ?? "Conversa";

  async function logout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // La sesión local se limpia igualmente.
    }
    setUser(null);
    router.push("/login");
    router.refresh();
    setLoggingOut(false);
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <Link href="/dashboard" className="brand" aria-label="Ir al dashboard">
          <div className="brand-mark">C</div>
          <div>
            <div className="brand-name">Conversa</div>
            <div className="brand-sub">CRM conversacional</div>
          </div>
        </Link>

        <div className="sidebar-scroll">
          {GROUPS.map((group) => (
            <div className="nav-group" key={group.label}>
              <div className="nav-label">{group.label}</div>
              <nav>
                {group.items.map(({ href, label, icon: Icon, badge }) => {
                  const active = pathname === href || pathname.startsWith(`${href}/`);
                  const count = badge === "unread" ? unread : 0;
                  return (
                    <Link key={href} href={href} className={cn("nav-item", active && "active")}>
                      <span className="nav-icon"><Icon size={16} /></span>
                      <span className="nav-text">{label}</span>
                      {count > 0 ? <span className="nav-count">{count > 99 ? "99+" : count}</span> : null}
                    </Link>
                  );
                })}
              </nav>
            </div>
          ))}
        </div>

        <div className="sidebar-bottom">
          {user ? (
            <div className="user-chip" title={user.email}>
              <div className="avatar lg navy">{initials(user.name || "Usuario")}</div>
              <div className="meta">
                <div className="name ellipsis">{user.name}</div>
                <div className="mail ellipsis">{user.role}</div>
              </div>
            </div>
          ) : (
            <Link href="/login" className="user-chip" title="Iniciar sesión">
              <div className="avatar lg navy">?</div>
              <div className="meta">
                <div className="name">Sin sesión</div>
                <div className="mail">Iniciar sesión</div>
              </div>
            </Link>
          )}
          <button type="button" className="logout" onClick={() => void logout()} disabled={loggingOut}>
            <LogOut size={16} />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div>
            <h1 className="topbar-title">{title}</h1>
            <p className="topbar-sub">Conversa CRM</p>
          </div>
          <div className="topbar-actions">
            <span className="topbar-hint">
              <span className="status-dot ok" />
              Espacio activo
            </span>
            {user ? (
              <div className="avatar sm" title={user.email}>{initials(user.name || "U")}</div>
            ) : (
              <Link href="/login" className="small" style={{ color: "var(--primary)", fontWeight: 600 }}>
                Iniciar sesión
              </Link>
            )}
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}
