#!/usr/bin/env node
/**
 * Conversa CRM — HTTP smoke test.
 *
 * Usage:
 *   node scripts/smoke-test.mjs [baseUrl]
 *
 * Defaults to http://localhost:3000 when no base URL is given.
 * Uses only Node.js built-ins (fetch, AbortSignal.timeout).
 * Never prints credentials, cookies, tokens or response bodies.
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_BASE_URL = "http://localhost:3000";
const TIMEOUT_MS = 10_000;
const DEMO_CONTACT_NAME = "Demo QA";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const envPath = resolve(root, ".env.local");

function readEnvFile(path) {
  const values = {};
  let contents;
  try {
    contents = readFileSync(path, "utf8");
  } catch {
    return values;
  }
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)$/i);
    if (!match) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

const fileEnv = readEnvFile(envPath);
const env = (name) => {
  const fromProcess = process.env[name];
  if (typeof fromProcess === "string" && fromProcess.trim() !== "") return fromProcess.trim();
  return typeof fileEnv[name] === "string" ? fileEnv[name].trim() : "";
};

function redact(text) {
  return String(text)
    .replace(/Bearer\s+\S+/gi, "Bearer <redacted>")
    .replace(/(apiKey|secret_token|token|password)=[^&\s]+/gi, "$1=<redacted>");
}

function parseArgs(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log("Usage: node scripts/smoke-test.mjs [baseUrl]");
    console.log(`Default base URL: ${DEFAULT_BASE_URL}`);
    console.log("Credentials: SMOKE_TEST_EMAIL / SMOKE_TEST_PASSWORD (.env.local or process.env)");
    process.exit(0);
  }
  const positional = argv.filter((arg) => !arg.startsWith("-"));
  if (positional.length > 1) {
    console.error("Error: expected at most one base URL argument.");
    process.exit(2);
  }
  const raw = positional[0] ?? DEFAULT_BASE_URL;
  let url;
  try {
    url = new URL(raw);
  } catch {
    console.error(`Error: invalid base URL: ${redact(raw)}`);
    process.exit(2);
  }
  return url.toString().replace(/\/+$/, "");
}

const baseUrl = parseArgs(process.argv.slice(2));

const cookieJar = new Map();
let authToken = "";

function captureCookies(response) {
  const headers = response.headers;
  let values = [];
  if (typeof headers.getSetCookie === "function") {
    values = headers.getSetCookie();
  } else {
    const raw = headers.get("set-cookie");
    if (raw) values = [raw];
  }
  for (const value of values) {
    const pair = value.split(";")[0];
    const separator = pair.indexOf("=");
    if (separator <= 0) continue;
    cookieJar.set(pair.slice(0, separator).trim(), pair.slice(separator + 1).trim());
  }
}

function authHeaders() {
  const headers = {};
  if (cookieJar.size > 0) {
    headers.Cookie = [...cookieJar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
  }
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const apiKey = env("API_KEY");
  if (apiKey) headers["X-API-Key"] = apiKey;
  return headers;
}

function rememberToken(data) {
  const candidates = [data?.token, data?.accessToken, data?.sessionToken, data?.jwt, data?.data?.token];
  authToken = candidates.find((value) => typeof value === "string" && value.length > 0) ?? "";
}

async function request(path, { method = "GET", body, headers = {}, authenticated = false } = {}) {
  const target = `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
  const finalHeaders = { ...(authenticated ? authHeaders() : {}), ...headers };
  const init = { method, headers: finalHeaders, signal: AbortSignal.timeout(TIMEOUT_MS) };
  if (body !== undefined) {
    finalHeaders["content-type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const response = await fetch(target, init);
  captureCookies(response);
  let data = null;
  const raw = await response.text();
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
  }
  return { status: response.status, ok: response.ok, data };
}

function fail(message) {
  throw new Error(message);
}

function requireStatus(result, allowed, label) {
  if (!allowed.includes(result.status)) {
    fail(`${label}: HTTP ${result.status} (expected ${allowed.join(" or ")})`);
  }
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function collection(value) {
  if (Array.isArray(value)) return value;
  if (isObject(value) && Array.isArray(value.contacts)) return value.contacts;
  if (isObject(value) && Array.isArray(value.events)) return value.events;
  if (isObject(value) && Array.isArray(value.items)) return value.items;
  return null;
}

const loginPaths = (() => {
  const override = env("SMOKE_TEST_LOGIN_PATH");
  return override ? [override] : ["/api/auth/login", "/api/auth/signin"];
})();

const tests = [
  {
    name: "GET /api/health",
    async run() {
      const result = await request("/api/health");
      requireStatus(result, [200], "health");
      if (result.data?.status !== "ok") fail("health: body.status is not 'ok'");
      return `HTTP 200, storage=${result.data?.storage ?? "unknown"}`;
    },
  },
  {
    name: "GET /api/auth/session",
    async run() {
      const result = await request("/api/auth/session");
      requireStatus(result, [200, 401], "session");
      if (result.status === 200 && !isObject(result.data)) fail("session: response is not an object");
      return `HTTP ${result.status}${result.status === 401 ? " (anonymous)" : ""}`;
    },
  },
  {
    name: "POST login (demo credentials)",
    async run() {
      // Values come from the environment first; seeded demo defaults are only
      // a fallback. Nothing here is ever printed.
      const email = env("SMOKE_TEST_EMAIL") || env("DEMO_EMAIL") || "owner@conversa.local";
      const password =
        env("SMOKE_TEST_PASSWORD") || env("DEMO_PASSWORD") || env("SEED_ADMIN_PASSWORD") || "Demo1234!";
      const source =
        env("SMOKE_TEST_EMAIL") || env("DEMO_EMAIL") || env("SMOKE_TEST_PASSWORD")
          ? "env"
          : "seed defaults";

      let result = null;
      let usedPath = "";
      for (const path of loginPaths) {
        try {
          const attempt = await request(path, {
            method: "POST",
            body: { email, password },
          });
          if (attempt.ok) {
            result = attempt;
            usedPath = path;
            break;
          }
          result = attempt;
        } catch (error) {
          result = null;
          fail(`login: request failed at ${path}: ${redact(error.message)}`);
        }
      }
      if (!result || !result.ok) {
        fail(`login: HTTP ${result?.status ?? "unknown"} (paths tried: ${loginPaths.join(", ")})`);
      }
      rememberToken(result.data);
      const user = result.data?.user ?? result.data?.data?.user ?? null;
      const hasSession = cookieJar.size > 0 || Boolean(authToken) || Boolean(user);
      if (!hasSession) fail(`login: ${usedPath} returned no cookie, token or user`);
      return `HTTP ${result.status}, ${usedPath}, credentials from ${source}`;
    },
  },
  {
    name: "GET /api/contacts (authenticated)",
    async run() {
      const result = await request("/api/contacts", { authenticated: true });
      requireStatus(result, [200], "contacts list");
      const items = collection(result.data);
      if (!items) fail("contacts list: response is not an array or { contacts: [] }");
      return `HTTP 200, ${items.length} contact(s)`;
    },
  },
  {
    name: "POST /api/contacts (Demo QA)",
    async run() {
      const body = {
        name: DEMO_CONTACT_NAME,
        email: "demo.qa@example.invalid",
        externalIds: {},
        attributes: { source: "smoke-test" },
      };
      const result = await request("/api/contacts", { method: "POST", body, authenticated: true });
      requireStatus(result, [200, 201], "contacts create");
      const contact = result.data?.contact ?? result.data;
      if (!isObject(contact) || typeof contact.id !== "string") {
        fail("contacts create: response has no contact id");
      }
      return `HTTP ${result.status}, id=${contact.id}`;
    },
  },
  {
    name: "GET /api/dashboard",
    async run() {
      const result = await request("/api/dashboard", { authenticated: true });
      requireStatus(result, [200], "dashboard");
      if (!isObject(result.data)) fail("dashboard: response is not an object");
      return `HTTP 200, keys=${Object.keys(result.data).length}`;
    },
  },
  {
    name: "POST /api/webhooks/telegram (demo update)",
    async run() {
      // No secret is sent in demo mode. When a secret is configured, the
      // authenticated path is exercised instead. The value is never printed.
      const secret = env("SMOKE_TEST_TELEGRAM_SECRET") || env("TELEGRAM_WEBHOOK_SECRET");
      const headers = secret ? { "x-telegram-bot-api-secret-token": secret } : {};
      const id = 900_001 + (Date.now() % 1_000);
      const body = {
        update_id: id,
        message: {
          message_id: id,
          date: Math.floor(Date.now() / 1000),
          chat: { id: id, first_name: DEMO_CONTACT_NAME, type: "private" },
          from: { id: id, is_bot: false, first_name: DEMO_CONTACT_NAME },
          text: `smoke test ${new Date().toISOString()}`,
        },
      };
      const result = await request("/api/webhooks/telegram", { method: "POST", body, headers });

      // The dedicated route enforces secret_token. Without one, a 401/503 is
      // the expected secure behaviour; a 2xx means demo mode is permissive.
      if (!secret && (result.status === 401 || result.status === 503)) {
        return `HTTP ${result.status}, secret required (expected without secret)`;
      }
      requireStatus(result, [200, 201, 202, 204], "telegram webhook");
      if (result.data && result.data.ok === false) fail("telegram webhook: response ok=false");
      const mode = result.data?.duplicate
        ? "duplicate"
        : result.data?.ignored
          ? "ignored"
          : result.data?.conversationId
            ? "processed"
            : "accepted";
      return `HTTP ${result.status}, ${mode}${secret ? ", authenticated" : ", no secret header"}`;
    },
  },
  {
    name: "GET /api/webhook-events",
    async run() {
      const result = await request("/api/webhook-events", { authenticated: true });
      requireStatus(result, [200], "webhook events");
      const items = collection(result.data);
      if (!items) fail("webhook events: response is not an array or { events: [] }");
      return `HTTP 200, ${items.length} event(s)`;
    },
  },
];

console.log(`Conversa CRM smoke test — ${baseUrl}`);
console.log("No credentials, cookies or tokens are printed.");
console.log("");

let passed = 0;
let failed = 0;
for (const test of tests) {
  try {
    const detail = await test.run();
    passed += 1;
    console.log(`[PASS] ${test.name} — ${detail}`);
  } catch (error) {
    failed += 1;
    console.error(`[FAIL] ${test.name} — ${redact(error?.message ?? "unknown error")}`);
  }
}

console.log("");
console.log(`Result: ${passed}/${tests.length} passed, ${failed}/${tests.length} failed`);
if (failed > 0) process.exitCode = 1;
