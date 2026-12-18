// Corrige el email del usuario administrador en Supabase (misma contraseña).
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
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
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

const url = process.env.DATABASE_URL || readEnvFile(resolve(root, ".env.local")).DATABASE_URL || "";
if (!/^postgres(ql)?:\/\//.test(url)) {
  console.error("ERROR: DATABASE_URL no válida.");
  process.exit(1);
}

const OLD_EMAIL = "jrsantiagop@pcsupportnet.com";
const NEW_EMAIL = "jrsantiagop@pcsupportnet.com.mx";

const isLocal = /(^|@)(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(url);
const client = new pg.Client({
  connectionString: url,
  ssl: isLocal || process.env.PGSSLMODE === "disable" ? undefined : { rejectUnauthorized: false },
});

try {
  await client.connect();

  const before = await client.query(
    "SELECT id, name, email, role FROM users WHERE lower(email) = lower($1)",
    [OLD_EMAIL],
  );
  if (before.rowCount === 0) {
    console.log(`No existe ningún usuario con email ${OLD_EMAIL}.`);
  } else {
    const dupe = await client.query(
      "SELECT id FROM users WHERE lower(email) = lower($1) AND id <> $2",
      [NEW_EMAIL, before.rows[0].id],
    );
    if (dupe.rowCount > 0) {
      console.error("ERROR: ya existe otro usuario con el email nuevo.");
      process.exitCode = 1;
    } else {
      const res = await client.query(
        "UPDATE users SET email = $1 WHERE lower(email) = lower($2) RETURNING id, name, email, role",
        [NEW_EMAIL, OLD_EMAIL],
      );
      console.log(`Email actualizado: ${res.rowCount} fila(s).`);
      for (const row of res.rows) console.log(`  - ${row.name} <${row.email}> rol=${row.role}`);
      // La contraseña (passwordHash) no se toca.
    }
  }

  const list = await client.query("SELECT email, role FROM users ORDER BY created_at");
  console.log("\nUsuarios en la base:");
  for (const row of list.rows) console.log(`  - ${row.email} (${row.role})`);
} catch (error) {
  console.error("ERROR:", error.message);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
