/** Utilidades HTTP compartidas por todas las rutas de la API. Solo servidor. */

import { NextResponse } from "next/server";
import { z } from "zod";
import { assertBodySize } from "@/lib/security";

const MAX_BODY_BYTES = 512_000;

export function jsonError(
  status: number,
  error: string,
  extra?: Record<string, unknown>,
): NextResponse {
  return NextResponse.json({ error, ...(extra ?? {}) }, { status });
}

/** Lee el cuerpo como objeto JSON, con límite de tamaño y errores en español. */
export async function readJsonObject(
  request: Request,
): Promise<Record<string, unknown> | NextResponse> {
  const raw = await request.text();
  if (!assertBodySize(raw, MAX_BODY_BYTES)) {
    return jsonError(400, "El cuerpo de la petición es demasiado grande");
  }
  if (!raw.trim()) return jsonError(400, "Se esperaba un cuerpo JSON");

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return jsonError(400, "JSON inválido");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return jsonError(400, "El cuerpo JSON debe ser un objeto");
  }
  return parsed as Record<string, unknown>;
}

export type ParseResult<T> = { ok: true; data: T } | { ok: false; response: NextResponse };

export function validate<T extends z.ZodTypeAny>(
  schema: T,
  data: unknown,
): ParseResult<z.infer<T>> {
  const result = schema.safeParse(data);
  if (!result.success) {
    return {
      ok: false,
      response: jsonError(400, "Datos inválidos", { details: result.error.flatten() }),
    };
  }
  return { ok: true, data: result.data };
}

/** Combina lectura JSON + validación zod en un solo paso. */
export async function parseBody<T extends z.ZodTypeAny>(
  request: Request,
  schema: T,
): Promise<ParseResult<z.infer<T>>> {
  const raw = await readJsonObject(request);
  if (raw instanceof NextResponse) return { ok: false, response: raw };
  return validate(schema, raw);
}

/** Parámetro de ruta obligatorio y no vacío. */
export function requireParam(value: string | undefined, name: string): string | NextResponse {
  if (!value?.trim()) return jsonError(400, `Falta ${name}`);
  return value.trim();
}
