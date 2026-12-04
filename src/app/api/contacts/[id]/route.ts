import { NextResponse } from "next/server";
import { z } from "zod";
import { isPrincipal, requireApiUser } from "@/app/api/_lib/auth";
import { jsonError, parseBody } from "@/app/api/_lib/http";
import { getStore } from "@/lib/db";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const EmailSchema = z.union([z.string().trim().email("Email inválido").max(200), z.literal("")]);

const PatchContactSchema = z.object({
  name: z.string().trim().min(1, "Nombre obligatorio").max(200).optional(),
  email: EmailSchema.optional(),
  phone: z.string().trim().max(60).optional(),
  attributes: z
    .record(z.union([z.string(), z.number(), z.boolean(), z.null()]))
    .optional(),
  externalIds: z.record(z.string()).optional(),
});

function optionalText(value: string | undefined): string | undefined {
  const clean = value?.trim();
  return clean ? clean : undefined;
}

export async function GET(request: Request, context: Ctx) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;

  const { id } = await context.params;
  const contact = await getStore().getContact(id);
  if (!contact) return jsonError(404, "Contacto no encontrado");
  return NextResponse.json(contact);
}

export async function PATCH(request: Request, context: Ctx) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;

  const { id } = await context.params;
  const parsed = await parseBody(request, PatchContactSchema);
  if (!parsed.ok) return parsed.response;

  const store = getStore();
  const current = await store.getContact(id);
  if (!current) return jsonError(404, "Contacto no encontrado");

  const body = parsed.data;
  const updated = {
    ...current,
    ...(body.name ? { name: body.name } : {}),
    ...(body.email !== undefined ? { email: optionalText(body.email) } : {}),
    ...(body.phone !== undefined ? { phone: optionalText(body.phone) } : {}),
    ...(body.attributes ? { attributes: { ...current.attributes, ...body.attributes } } : {}),
    ...(body.externalIds ? { externalIds: { ...current.externalIds, ...body.externalIds } } : {}),
    updatedAt: new Date().toISOString(),
  };

  return NextResponse.json(await store.upsertContact(updated));
}

export async function DELETE(request: Request, context: Ctx) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;

  const { id } = await context.params;
  const confirmed = new URL(request.url).searchParams.get("confirm") === "true";
  if (!confirmed) {
    return jsonError(409, "Se requiere confirmación para borrar el contacto", {
      code: "confirmation_required",
      hint: "Envía ?confirm=true",
    });
  }

  const store = getStore();
  const current = await store.getContact(id);
  if (!current) return jsonError(404, "Contacto no encontrado");

  await store.deleteContact(id);
  return NextResponse.json({ ok: true, id });
}
