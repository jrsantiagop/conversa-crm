#!/usr/bin/env node
/**
 * Conversa CRM — aplica las migraciones SQL a Supabase/Postgres.
 *
 * Uso:
 *   node scripts/apply-migrations.mjs
 *
 * Lee DATABASE_URL de .env.local (o del entorno). Ejecuta en orden:
 *   1. supabase/migrations/0001_init.sql
 *   2. supabase/migrations/0002_auth_and_collaboration.sql
 * Ambos archivos son idempotentes (seguros de repetir).
 *
 * No imprime la cadena de conexión ni credenciales.
 */

import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function readEnvFile(path) {
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const m = t.match(/^([A-Za-z0-9_]+)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[m[1]] = v;
  }
  return out;
}

const fileEnv = readEnvFile(resolve(root, ".env.local"));
const url = process.env.DATABASE_URL || fileEnv.DATABASE_URL || "";

if (!url) {
  console.error("ERROR: DATABASE_URL no está definida (entorno ni .env.local).");
  console.error("Copia .env.example a .env.local y añade la cadena de Supabase.");
  process.exit(1);
}
if (!/^postgres(ql)?:\/\//.test(url)) {
  console.error("ERROR: DATABASE_URL no parece una cadena de conexión PostgreSQL válida.");
  process.exit(1);
}

const migrations = [
  "supabase/migrations/0001_init.sql",
  "supabase/migrations/0002_auth_and_collaboration.sql",
];

const isLocal = /(^|@)(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(url);
const client = new pg.Client({
  connectionString: url,
  ssl: isLocal || process.env.PGSSLMODE === "disable" ? undefined : { rejectUnauthorized: false },
});

try {
  await client.connect();
  console.log("Conectado a la base de datos (host oculto por seguridad).");

  for (const rel of migrations) {
    const path = resolve(root, rel);
    if (!existsSync(path)) {
      console.error(`ERROR: falta el archivo ${rel}`);
      process.exitCode = 1;
      continue;
    }
    const sql = readFileSync(path, "utf8");
    process.stdout.write(`Aplicando ${rel} ... `);
    await client.query(sql);
    console.log("OK");
  }

  const { rows } = await client.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
     ORDER BY table_name`,
  );
  console.log(`\nTablas en public (${rows.length}):`);
  console.log(rows.map((r) => r.table_name).join(", "));
  console.log("\nMigraciones completadas.");
} catch (error) {
  console.error("\nERROR al aplicar migraciones:");
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
