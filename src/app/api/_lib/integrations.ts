/** Vistas públicas de integraciones: nunca devuelven secretos ni valores de config. */

import type { IntegrationSetting, IntegrationStatus, Store } from "@/lib/types";

const ENV_KEYS: Record<string, string[]> = {
  telegram: ["TELEGRAM_BOT_TOKEN"],
  n8n: ["N8N_WEBHOOK_URL", "N8N_API_KEY"],
  api: ["API_KEY"],
};

export function knownIntegrationKeys(): string[] {
  return Object.keys(ENV_KEYS);
}

export interface IntegrationView {
  key: string;
  id?: string;
  status: IntegrationStatus;
  configured: boolean;
  source: "setting" | "env" | "none";
  /** Solo nombres de claves configuradas; jamás sus valores. */
  configKeys: string[];
  lastCheckedAt?: string;
  lastError?: string;
  updatedAt?: string;
}

export function integrationView(
  key: string,
  setting: IntegrationSetting | undefined,
): IntegrationView {
  const envConfigured = (ENV_KEYS[key] ?? []).some((name) => Boolean(process.env[name]?.trim()));
  const settingConfigured = Boolean(
    setting &&
      Object.values(setting.config ?? {}).some((value) =>
        typeof value === "string" ? value.trim().length > 0 : value !== null && value !== undefined,
      ),
  );
  const configured = envConfigured || settingConfigured;

  let status: IntegrationStatus;
  if (setting && setting.status !== "connected") status = setting.status;
  else status = configured ? "connected" : "pending";

  return {
    key,
    ...(setting ? { id: setting.id } : {}),
    status,
    configured,
    source: settingConfigured ? "setting" : envConfigured ? "env" : "none",
    configKeys: Object.keys(setting?.config ?? {}),
    ...(setting?.lastCheckedAt ? { lastCheckedAt: setting.lastCheckedAt } : {}),
    ...(setting?.lastError ? { lastError: setting.lastError } : {}),
    ...(setting?.updatedAt ? { updatedAt: setting.updatedAt } : {}),
  };
}

export async function buildIntegrationViews(
  store: Store,
  workspaceId: string,
): Promise<IntegrationView[]> {
  const settings = await store.listIntegrationSettings(workspaceId);
  const keys = new Set<string>([...knownIntegrationKeys(), ...settings.map((s) => s.key)]);
  return Array.from(keys).map((key) =>
    integrationView(
      key,
      settings.find((setting) => setting.key === key),
    ),
  );
}
