import { NextResponse } from "next/server";
import { z } from "zod";
import { isPrincipal, requireApiUser } from "@/app/api/_lib/auth";
import { jsonError, parseBody } from "@/app/api/_lib/http";
import { getStore } from "@/lib/db";
import type { Contact } from "@/lib/types";
import { newId, workspaceId } from "@/lib/utils";

export const dynamic = "force-dynamic";

const AttributesSchema = z.record(z.union([z.string(), z.number(), z.boolean(), z.null()]));

const EmailSchema = z.union([z.string().trim().email("Email inválido").max(200), z.literal("")]);

const CreateContactSchema = z.object({
  name: z.string().trim().min(1, "Nombre obligatorio").max(200),
  email: EmailSchema.optional(),
  phone: z.string().trim().max(60).optional(),
  attributes: AttributesSchema.optional(),
  externalIds: z.record(z.string()).optional(),
});

function normalize(value: string | undefined): string | undefined {
  const clean = value?.trim();
  return clean ? clean : undefined;
}

export async function GET(request: Request) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;

  const store = getStore();
  const contacts = await store.listContacts(workspaceId());
  const url = new URL(request.url);
  const duplicate = url.searchParams.get("duplicate");
  const value = url.searchParams.get("value")?.trim().toLowerCase();

  if (!duplicate && !value) return NextResponse.json(contacts);

  if (duplicate !== "email" && duplicate !== "phone") {
    return jsonError(400, "duplicate debe ser 'email' o 'phone'");
  }
  if (!value) return jsonError(400, "Falta el parámetro value para buscar duplicados");

  const matches = contacts.filter((contact) =>
    normalize(contact[duplicate])?.toLowerCase() === value,
  );
  return NextResponse.json(matches);
}

export async function POST(request: Request) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;

  const parsed = await parseBody(request, CreateContactSchema);
  if (!parsed.ok) return parsed.response;

  const { name, email, phone, attributes, externalIds } = parsed.data;
  const now = new Date().toISOString();
  const contact: Contact = {
    id: newId("contact"),
    workspaceId: workspaceId(),
    name,
    ...(email ? { email } : {}),
    ...(phone ? { phone } : {}),
    externalIds: externalIds ?? {},
    attributes: attributes ?? {},
    createdAt: now,
    updatedAt: now,
  };

  return NextResponse.json(await getStore().upsertContact(contact), { status: 201 });
}
