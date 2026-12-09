/**
 * Storage entry point.
 * Picks PostgreSQL when DATABASE_URL is set, otherwise the local JSON store.
 * The selected instance is cached for the lifetime of the process.
 */

import type { Store } from "../types";
import { getLocalStore } from "./local-store";
import { getPostgresStore, isPostgresConfigured, seedPostgresIfEmpty } from "./postgres-store";

let cached: Store | null = null;
let seedPromise: Promise<void> | null = null;

export function isPostgres(): boolean {
  return isPostgresConfigured();
}

/**
 * Siembra idempotente (workspace, usuario propietario, inbox, equipos,
 * etiquetas y datos demo). Se ejecuta una sola vez por proceso; si falla se
 * permite reintentar en la siguiente llamada. Nunca lanza hacia el caller
 * cuando se dispara en segundo plano.
 */
export function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      if (isPostgres()) {
        await seedPostgresIfEmpty();
        return;
      }
      await getLocalStore().seed();
    })().catch((error) => {
      seedPromise = null;
      throw error;
    });
  }
  return seedPromise;
}

export function getStore(): Store {
  if (!cached) {
    cached = isPostgres() ? getPostgresStore() : getLocalStore();
    // Siembra en segundo plano; la ruta de login espera ensureSeeded().
    void ensureSeeded().catch((error) => {
      console.error("[conversa-crm] no se pudo sembrar la base de datos:", error);
    });
  }
  return cached;
}

/** Idempotent initial seed for both backends. Call it once during startup. */
export async function seedIfEmpty(): Promise<void> {
  await ensureSeeded();
}
