/**
 * Server-only authentication helpers for Conversa CRM.
 *
 * IMPORTANTE: importar solo desde código de servidor (route handlers, server
 * actions, libs de servidor o scripts). Este módulo usa `node:crypto` y
 * `next/server`; nunca debe incluirse en un componente de cliente.
 *
 * Contraseñas: scrypt con sal aleatoria, formato "scrypt:<salt>:<hash>".
 * Sesiones: payload JSON en base64url + firma HMAC-SHA256 con AUTH_SECRET,
 * caducidad de 7 días. La cookie httpOnly se llama "conversa_session".
 *
 * Seguridad:
 * - Nunca se registran contraseñas, tokens ni secretos; solo nombres.
 * - Sin AUTH_SECRET se usa una clave de desarrollo DERIVADA DE UNA ETIQUETA
 *   PÚBLICA (no es un secreto) y se avisa una vez. Configurar AUTH_SECRET en
 *   producción es obligatorio para que las sesiones sean seguras.
 * - Las comparaciones de hashes y firmas son de tiempo constante.
 */

import { createHash, createHmac, randomBytes, scrypt as scryptCallback, scryptSync } from "node:crypto";
import { NextResponse } from "next/server";
import { safeEqual } from "../security";
import type { Role } from "../types";

/** Nombre de la cookie de sesión. La lee también src/middleware.ts. */
export const SESSION_COOKIE_NAME = "conversa_session";

/** Duración de la sesión, en segundos (7 días). */
export const SESSION_MAX_AGE = 7 * 24 * 60 * 60;

const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_SALT_LENGTH = 16;
const DEV_SECRET_LABEL = "conversa-crm/development-only/session-signing-key/v1";

let warningIssued = false;

function warnOnce(message: string): void {
  if (warningIssued) return;
  warningIssued = true;
  console.warn(`[conversa-crm] ${message}`);
}

/**
 * Etiqueta pública de desarrollo, NO un secreto: solo sirve para derivar una
 * clave determinista cuando AUTH_SECRET no está configurado. El middleware
 * (Edge Runtime) usa la misma derivación; por eso debe permanecer sincronizada.
 */
function resolveAuthSecret(): string {
  const configured = process.env.AUTH_SECRET?.trim();
  if (configured) return configured;

  warnOnce(
    "AUTH_SECRET is not set. Using a development-only derived signing key; " +
      "configure AUTH_SECRET in production. Token values are never logged.",
  );
  const encryptionKey = process.env.CREDENTIALS_ENCRYPTION_KEY?.trim() ?? "";
  return createHash("sha256").update(`${DEV_SECRET_LABEL}:${encryptionKey}`).digest("hex");
}

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, SCRYPT_KEY_LENGTH, (error, derived) => {
      if (error) reject(error);
      else resolve(derived as Buffer);
    });
  });
}

function isHex(value: string): boolean {
  return value.length > 0 && /^[0-9a-fA-F]+$/.test(value);
}

/** Creates a scrypt hash: "scrypt:<salt hex>:<hash hex>". */
export async function hashPassword(password: string): Promise<string> {
  if (typeof password !== "string" || !password) {
    throw new Error("[conversa-crm] hashPassword: a non-empty password is required.");
  }
  const salt = randomBytes(SCRYPT_SALT_LENGTH);
  const derived = await deriveKey(password, salt);
  return `scrypt:${salt.toString("hex")}:${derived.toString("hex")}`;
}

/**
 * Synchronous variant for build/seed time only (src/lib/db/seed.ts).
 * Produces exactly the same format as hashPassword(); never use it on a
 * request path where blocking the event loop would hurt latency.
 */
export function hashPasswordSync(password: string): string {
  if (typeof password !== "string" || !password) {
    throw new Error("[conversa-crm] hashPasswordSync: a non-empty password is required.");
  }
  const salt = randomBytes(SCRYPT_SALT_LENGTH);
  const derived = scryptSync(password, salt, SCRYPT_KEY_LENGTH);
  return `scrypt:${salt.toString("hex")}:${derived.toString("hex")}`;
}

/** Verifies a password against a stored "scrypt:<salt>:<hash>" value. */
export async function verifyPassword(
  password: string,
  storedHash: string | null | undefined,
): Promise<boolean> {
  if (typeof password !== "string" || !password) return false;
  if (typeof storedHash !== "string" || !storedHash) return false;

  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  if (!isHex(parts[1]) || !isHex(parts[2])) return false;

  const salt = Buffer.from(parts[1], "hex");
  const expectedHex = parts[2].toLowerCase();
  if (salt.length !== SCRYPT_SALT_LENGTH || expectedHex.length !== SCRYPT_KEY_LENGTH * 2) return false;

  const actual = await deriveKey(password, salt);
  return safeEqual(actual.toString("hex"), expectedHex);
}

/** Datos mínimos y no sensibles incluidos en un token de sesión. */
export interface SessionPayload {
  userId: string;
  email: string;
  name?: string;
  role?: Role;
  workspaceId?: string;
}

interface TokenPayload extends SessionPayload {
  /** Segundos desde epoch (estándar JWT). */
  exp: number;
}

function sign(encodedPayload: string): string {
  return createHmac("sha256", resolveAuthSecret()).update(encodedPayload).digest("hex");
}

/** Creates a signed session token that expires in 7 days. */
export function createSessionToken(payload: SessionPayload): string {
  if (!payload || typeof payload.userId !== "string" || !payload.userId) {
    throw new Error("[conversa-crm] createSessionToken: userId is required.");
  }
  if (typeof payload.email !== "string" || !payload.email) {
    throw new Error("[conversa-crm] createSessionToken: email is required.");
  }

  const body: TokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE,
  };
  const encoded = Buffer.from(JSON.stringify(body), "utf8").toString("base64url");
  return `${encoded}.${sign(encoded)}`;
}

/** Returns the session when the signature and expiry are valid, else null. */
export function verifySessionToken(token: string | null | undefined): SessionPayload | null {
  if (typeof token !== "string" || !token) return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!encoded || !/^[0-9a-fA-F]{64}$/.test(signature)) return null;

  try {
    if (!safeEqual(sign(encoded), signature.toLowerCase())) return null;

    const decoded = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<TokenPayload>;
    if (!decoded || typeof decoded.userId !== "string" || !decoded.userId) return null;
    if (typeof decoded.email !== "string" || !decoded.email) return null;
    if (typeof decoded.exp !== "number" || !Number.isFinite(decoded.exp)) return null;
    if (decoded.exp <= Math.floor(Date.now() / 1000)) return null;

    return {
      userId: decoded.userId,
      email: decoded.email,
      name: typeof decoded.name === "string" ? decoded.name : undefined,
      role: typeof decoded.role === "string" ? (decoded.role as Role) : undefined,
      workspaceId: typeof decoded.workspaceId === "string" ? decoded.workspaceId : undefined,
    };
  } catch {
    return null;
  }
}

function readCookieValue(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  for (const entry of raw.split(";")) {
    const separator = entry.indexOf("=");
    if (separator < 0) continue;
    if (entry.slice(0, separator).trim() !== SESSION_COOKIE_NAME) continue;
    const value = entry.slice(separator + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return undefined;
}

/**
 * Reads and verifies the session cookie.
 * Accepts a Request/NextRequest, a raw Cookie header string, or no argument
 * (in which case Next.js `cookies()` is used from the current request scope).
 */
export async function getSessionFromCookies(
  input?: Request | string | null,
): Promise<SessionPayload | null> {
  try {
    if (typeof input === "string") return verifySessionToken(readCookieValue(input));
    if (input?.headers && typeof input.headers.get === "function") {
      return verifySessionToken(readCookieValue(input.headers.get("cookie")));
    }

    // Dynamic import keeps plain Node scripts (e.g. seed) free of request scope.
    const { cookies } = await import("next/headers");
    const jar = await cookies();
    return verifySessionToken(jar.get(SESSION_COOKIE_NAME)?.value);
  } catch {
    return null;
  }
}

/**
 * Guard for API route handlers.
 *
 * Devuelve el usuario autenticado, o una NextResponse con estado 401 cuando
 * no hay una sesión válida. Uso:
 *
 *   const auth = await requireApiUser(request);
 *   if (auth instanceof Response) return auth; // 401
 *   const userId = auth.userId;
 */
export async function requireApiUser(
  input?: Request | string | null,
): Promise<SessionPayload | NextResponse> {
  const session = await getSessionFromCookies(input);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return session;
}

/** Adds the httpOnly session cookie to a route response. */
export function setSessionCookie(response: NextResponse, token: string): NextResponse {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return response;
}

/** Expires the session cookie (logout). */
export function clearSessionCookie(response: NextResponse): NextResponse {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
