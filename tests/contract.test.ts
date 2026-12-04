/**
 * Contract tests for Conversa CRM integrations.
 *
 * Run with: node --experimental-strip-types tests/contract.test.ts
 * No server, database or external dependency is required.
 *
 * These guards describe the wire contract, not the implementation. Keep them
 * in sync with docs/N8N_INTEGRATION.md and with the WebhookEvent type in
 * src/lib/types.ts when those contracts change.
 */

import assert from "node:assert/strict";

interface N8nMessageCreated {
  event: "message.created";
  contact_id: string;
  conversation_id: string;
  message_id: string;
  channel: "telegram";
  direction: "incoming";
  automation_mode: "automatic" | "human";
  content: string;
  created_at: string;
  reply_endpoint: string;
}

interface N8nOutbound {
  conversationId: string;
  body: string;
  senderName: string;
}

type WebhookEventStatus = "pending" | "delivered" | "failed";

interface WebhookEventRecord {
  id: string;
  workspaceId: string;
  event: string;
  source: string;
  payload: Record<string, unknown>;
  status: WebhookEventStatus;
  error?: string;
  createdAt: string;
  processedAt?: string;
}

const MESSAGE_KEYS = [
  "event",
  "contact_id",
  "conversation_id",
  "message_id",
  "channel",
  "direction",
  "automation_mode",
  "content",
  "created_at",
  "reply_endpoint",
] as const;

const EVENT_KEYS = ["id", "workspaceId", "event", "source", "payload", "status", "createdAt"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "" && !Number.isNaN(Date.parse(value));
}

function assertN8nMessageCreated(value: unknown): asserts value is N8nMessageCreated {
  assert.ok(isRecord(value), "n8n event must be an object");
  for (const key of MESSAGE_KEYS) {
    assert.ok(isNonEmptyString(value[key]), `n8n event.${key} must be a non-empty string`);
  }
  assert.equal(value.event, "message.created", "n8n event.event must be 'message.created'");
  assert.equal(value.channel, "telegram", "n8n event.channel must be 'telegram'");
  assert.equal(value.direction, "incoming", "n8n event.direction must be 'incoming'");
  assert.ok(
    value.automation_mode === "automatic" || value.automation_mode === "human",
    "n8n event.automation_mode must be 'automatic' or 'human'",
  );
  assert.ok(isIsoDate(value.created_at), "n8n event.created_at must be an ISO date");
}

function assertN8nOutbound(value: unknown): asserts value is N8nOutbound {
  assert.ok(isRecord(value), "n8n outbound must be an object");
  for (const key of ["conversationId", "body", "senderName"] as const) {
    assert.ok(isNonEmptyString(value[key]), `n8n outbound.${key} must be a non-empty string`);
  }
}

function assertWebhookEvent(value: unknown): asserts value is WebhookEventRecord {
  assert.ok(isRecord(value), "webhook event must be an object");
  for (const key of EVENT_KEYS) {
    assert.ok(value[key] !== undefined, `webhook event.${key} is required`);
  }
  for (const key of ["id", "workspaceId", "event", "source"] as const) {
    assert.ok(isNonEmptyString(value[key]), `webhook event.${key} must be a non-empty string`);
  }
  assert.ok(isRecord(value.payload), "webhook event.payload must be an object");
  assert.ok(
    value.status === "pending" || value.status === "delivered" || value.status === "failed",
    "webhook event.status must be pending, delivered or failed",
  );
  assert.ok(isIsoDate(value.createdAt), "webhook event.createdAt must be an ISO date");
  if (value.error !== undefined) {
    assert.equal(typeof value.error, "string", "webhook event.error must be a string");
  }
  if (value.processedAt !== undefined) {
    assert.ok(isIsoDate(value.processedAt), "webhook event.processedAt must be an ISO date");
  }
}

const NOW = "2026-01-01T12:00:00.000Z";

function validN8nEvent(): N8nMessageCreated {
  return {
    event: "message.created",
    contact_id: "cont_demo",
    conversation_id: "conv_demo",
    message_id: "msg_demo",
    channel: "telegram",
    direction: "incoming",
    automation_mode: "automatic",
    content: "Hola, probando n8n",
    created_at: NOW,
    reply_endpoint: "/api/n8n/outbound",
  };
}

function validOutbound(): N8nOutbound {
  return { conversationId: "conv_demo", body: "Gracias por escribirnos", senderName: "Asistente n8n" };
}

function validWebhookEvent(): WebhookEventRecord {
  return {
    id: "evt_1",
    workspaceId: "ws_contract",
    event: "telegram.update",
    source: "telegram",
    payload: { update_id: 12345 },
    status: "pending",
    createdAt: NOW,
  };
}

type TestCase = [name: string, run: () => void];

const tests: TestCase[] = [
  ["n8n message.created: a complete event is accepted", () => {
    assertN8nMessageCreated(validN8nEvent());
  }],

  ["n8n message.created: every required field is enforced", () => {
    for (const key of MESSAGE_KEYS) {
      const value = validN8nEvent() as unknown as Record<string, unknown>;
      delete value[key];
      assert.throws(() => assertN8nMessageCreated(value), new RegExp(key));
    }
  }],

  ["n8n message.created: blank strings are rejected", () => {
    const value = validN8nEvent();
    value.content = "   ";
    assert.throws(() => assertN8nMessageCreated(value), /content/);
  }],

  ["n8n message.created: event name is fixed", () => {
    const value = validN8nEvent() as unknown as Record<string, unknown>;
    value.event = "message.updated";
    assert.throws(() => assertN8nMessageCreated(value), /event/);
  }],

  ["n8n message.created: channel and direction are fixed", () => {
    const wrongChannel = validN8nEvent() as unknown as Record<string, unknown>;
    wrongChannel.channel = "whatsapp";
    assert.throws(() => assertN8nMessageCreated(wrongChannel), /channel/);

    const wrongDirection = validN8nEvent() as unknown as Record<string, unknown>;
    wrongDirection.direction = "outgoing";
    assert.throws(() => assertN8nMessageCreated(wrongDirection), /direction/);
  }],

  ["n8n message.created: automation_mode is an enum", () => {
    const value = validN8nEvent() as unknown as Record<string, unknown>;
    value.automation_mode = "manual";
    assert.throws(() => assertN8nMessageCreated(value), /automation_mode/);
  }],

  ["n8n message.created: created_at must be an ISO date", () => {
    const value = validN8nEvent();
    value.created_at = "not-a-date";
    assert.throws(() => assertN8nMessageCreated(value), /created_at/);
  }],

  ["n8n message.created: arrays and null are not objects", () => {
    assert.throws(() => assertN8nMessageCreated([]), /must be an object/);
    assert.throws(() => assertN8nMessageCreated(null), /must be an object/);
  }],

  ["n8n outbound: a complete reply is accepted", () => {
    assertN8nOutbound(validOutbound());
  }],

  ["n8n outbound: every required field is enforced", () => {
    for (const key of ["conversationId", "body", "senderName"] as const) {
      const value = validOutbound() as unknown as Record<string, unknown>;
      delete value[key];
      assert.throws(() => assertN8nOutbound(value), new RegExp(key));
    }
  }],

  ["n8n outbound: empty reply body is rejected", () => {
    const value = validOutbound();
    value.body = " ";
    assert.throws(() => assertN8nOutbound(value), /body/);
  }],

  ["webhook event: a complete event is accepted", () => {
    assertWebhookEvent(validWebhookEvent());
  }],

  ["webhook event: optional audit fields are accepted", () => {
    const value = validWebhookEvent();
    value.status = "delivered";
    value.processedAt = NOW;
    value.error = undefined;
    assertWebhookEvent(value);
  }],

  ["webhook event: every required field is enforced", () => {
    for (const key of EVENT_KEYS) {
      const value = validWebhookEvent() as unknown as Record<string, unknown>;
      delete value[key];
      assert.throws(() => assertWebhookEvent(value), new RegExp(key));
    }
  }],

  ["webhook event: status is a closed set", () => {
    for (const status of ["queued", "done", "", null]) {
      const value = validWebhookEvent() as unknown as Record<string, unknown>;
      value.status = status;
      assert.throws(() => assertWebhookEvent(value), /status/);
    }
  }],

  ["webhook event: payload must be an object", () => {
    for (const payload of [[], null, "text", 42]) {
      const value = validWebhookEvent() as unknown as Record<string, unknown>;
      value.payload = payload;
      assert.throws(() => assertWebhookEvent(value), /payload/);
    }
  }],

  ["webhook event: timestamps must be parseable ISO dates", () => {
    const value = validWebhookEvent();
    value.createdAt = "not-a-date";
    assert.throws(() => assertWebhookEvent(value), /createdAt/);

    const processed = validWebhookEvent();
    processed.processedAt = "not-a-date";
    assert.throws(() => assertWebhookEvent(processed), /processedAt/);
  }],

  ["webhook event: error must be a string when present", () => {
    const value = validWebhookEvent() as unknown as Record<string, unknown>;
    value.error = { message: "boom" };
    assert.throws(() => assertWebhookEvent(value), /error/);
  }],
];

let failed = 0;
for (const [name, run] of tests) {
  try {
    run();
    console.log(`ok - ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`not ok - ${name}`);
    console.error(error);
  }
}

console.log(`${tests.length - failed}/${tests.length} tests passed`);
if (failed > 0) process.exitCode = 1;
