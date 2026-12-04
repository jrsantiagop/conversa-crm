/**
 * Protección de páginas del CRM (Edge Runtime).
 *
 * NO protege /api: cada endpoint gestiona su propia autenticación con
 * requireApiUser(). Tampoco protege /login, /widget/*, /api/health ni favicon.
 *
 * La verificación usa Web Crypto (disponible en Edge) y el MISMO formato de
 * token que src/lib/auth/index.ts: payload base64url + firma HMAC-SHA256 hex.
 * Esa duplicación es intencionada: node:crypto no existe en Edge Runtime.
 * La clave de desarrollo se deriva de forma idéntica en ambos archivos;
 * si se cambia la derivación, hay que actualizar los dos.
 */

import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "conversa_session";
const DEV_SECRET_LABEL = "conversa-crm/development-only/session-signing-key/v1";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/inbox",
  "/contactos",
  "/pipeline",
  "/equipos",
  "/etiquetas",
  "/automatizaciones",
  "/integraciones",
  "/configuracion",
] as const;

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((base) => pathname === base || pathname.startsWith(`${base}/`));
}

function isPublicPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname === "/favicon.ico" ||
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname === "/widget" ||
    pathname.startsWith("/widget/")
  );
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) {
    difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return difference === 0;
}

function decodeBase64Url(value: string): string {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  return atob(padded);
}

/** Misma derivación que resolveAuthSecret() en src/lib/auth/index.ts. */
async function resolveSecret(): Promise<string> {
  const configured = process.env.AUTH_SECRET?.trim();
  if (configured) return configured;

  const encryptionKey = process.env.CREDENTIALS_ENCRYPTION_KEY?.trim() ?? "";
  const source = new TextEncoder().encode(`${DEV_SECRET_LABEL}:${encryptionKey}`);
  const digest = await crypto.subtle.digest("SHA-256", source);
  return toHex(digest);
}

/** Verifica firma y caducidad sin usar node:crypto (Edge Runtime). */
async function hasValidSession(token: string | undefined): Promise<boolean> {
  if (!token) return false;

  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [encoded, signature] = parts;
  if (!encoded || !/^[0-9a-fA-F]{64}$/.test(signature)) return false;

  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(await resolveSecret()),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encoded));
    if (!constantTimeEqual(toHex(digest), signature.toLowerCase())) return false;

    const payload = JSON.parse(decodeBase64Url(encoded)) as { userId?: unknown; exp?: unknown };
    if (typeof payload?.userId !== "string" || !payload.userId) return false;
    if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) return false;
    if (payload.exp <= Math.floor(Date.now() / 1000)) return false;
    return true;
  } catch {
    return false;
  }
}

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;

  if (isPublicPath(pathname) || !isProtectedPath(pathname)) return NextResponse.next();

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (await hasValidSession(token)) return NextResponse.next();

  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  // /api, /api/health, /login, /widget/* y favicon quedan fuera del matcher.
  matcher: [
    "/dashboard/:path*",
    "/inbox/:path*",
    "/contactos/:path*",
    "/pipeline/:path*",
    "/equipos/:path*",
    "/etiquetas/:path*",
    "/automatizaciones/:path*",
    "/integraciones/:path*",
    "/configuracion/:path*",
  ],
};
