/**
 * Adaptador de autenticación para las rutas de la API.
 *
 * Delega la firma de sesiones, la cookie y la verificación de contraseñas en
 * `@/lib/auth` (mismo formato que src/middleware.ts), y añade la alternativa
 * de API key para integraciones. `passwordHash` nunca sale de este módulo.
 */

import { NextResponse } from "next/server";
import {
  clearSessionCookie as clearCookie,
  createSessionToken as createToken,
  getSessionFromCookies,
  SESSION_COOKIE_NAME,
  setSessionCookie as setCookie,
  verifyPassword as checkPassword,
} from "@/lib/auth";
import { getStore } from "@/lib/db";
import { extractBearer, validateApiKey } from "@/lib/security";
import type { Role, User } from "@/lib/types";

export const SESSION_COOKIE = SESSION_COOKIE_NAME;
export const createSessionToken = createToken;
export const setSessionCookie = setCookie;
export const clearSessionCookie = clearCookie;
export const verifyPassword = checkPassword;

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  avatarUrl?: string;
  createdAt?: string;
}

/** Elimina passwordHash y cualquier credencial antes de responder al cliente. */
export function publicUser(user: User): PublicUser {
  const { id, name, email, role, avatarUrl, createdAt } = user;
  return {
    id,
    name,
    email,
    role,
    ...(avatarUrl ? { avatarUrl } : {}),
    ...(createdAt ? { createdAt } : {}),
  };
}

export interface ApiPrincipal {
  user: PublicUser;
  source: "session" | "api-key";
}

function unauthorized(): NextResponse {
  return NextResponse.json(
    { error: "No autorizado. Inicia sesión o envía una clave API válida." },
    { status: 401 },
  );
}

/**
 * Exige sesión válida o API key (Bearer/x-api-key) configurada en API_KEY.
 * Devuelve el principal o una respuesta 401.
 */
export async function requireApiUser(request: Request): Promise<ApiPrincipal | NextResponse> {
  const apiKeyHeader = request.headers.get("x-api-key")?.trim();
  const bearer = extractBearer(request.headers.get("authorization"));
  const provided = apiKeyHeader || bearer;
  if (provided && validateApiKey(provided, process.env.API_KEY)) {
    return {
      user: { id: "api", name: "API", email: "api@conversa.local", role: "owner" },
      source: "api-key",
    };
  }

  const session = await getSessionFromCookies(request);
  if (!session) return unauthorized();

  const user = await getStore().getUserByEmail(session.email);
  if (!user || user.id !== session.userId) return unauthorized();
  return { user: publicUser(user), source: "session" };
}

export function isPrincipal(value: ApiPrincipal | NextResponse): value is ApiPrincipal {
  return !(value instanceof NextResponse);
}

/** Solo acepta API key: endpoints de integraciones (n8n). */
export function requireApiKey(request: Request): NextResponse | null {
  const provided = request.headers.get("x-api-key")?.trim();
  if (!validateApiKey(provided, process.env.API_KEY)) {
    return NextResponse.json(
      { error: "Clave API inválida o ausente. Envía la cabecera x-api-key." },
      { status: 401 },
    );
  }
  return null;
}

/** Usuario de sesión o null; no exige autenticación (para /api/auth/session). */
export async function getSessionUser(request: Request): Promise<PublicUser | null> {
  const session = await getSessionFromCookies(request);
  if (!session) return null;
  const user = await getStore().getUserByEmail(session.email);
  return user && user.id === session.userId ? publicUser(user) : null;
}
