import { NextResponse } from "next/server";
import { z } from "zod";
import { isPrincipal, publicUser, requireApiUser } from "@/app/api/_lib/auth";
import { jsonError, parseBody } from "@/app/api/_lib/http";
import { hashPassword } from "@/lib/auth";
import { getStore } from "@/lib/db";
import type { User } from "@/lib/types";
import { newId } from "@/lib/utils";

export const dynamic = "force-dynamic";

const CreateUserSchema = z.object({
  name: z.string().trim().min(1, "Nombre obligatorio").max(120),
  email: z.string().trim().min(1, "Email obligatorio").max(200).email("Email inválido"),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres").max(200),
  role: z.enum(["admin", "agent", "viewer"]).optional(),
});

/** Lista de usuarios sin credenciales (nunca sale passwordHash). */
export async function GET(request: Request) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;
  const users = await getStore().listUsers();
  return NextResponse.json(users.map(publicUser));
}

/** Crea un usuario con contraseña cifrada (scrypt). Solo owner/admin. */
export async function POST(request: Request) {
  const auth = await requireApiUser(request);
  if (!isPrincipal(auth)) return auth;
  if (auth.user.role !== "owner" && auth.user.role !== "admin") {
    return jsonError(403, "Se requiere rol de propietario o administrador");
  }

  const parsed = await parseBody(request, CreateUserSchema);
  if (!parsed.ok) return parsed.response;

  const store = getStore();
  const email = parsed.data.email.trim();
  const existing =
    (await store.getUserByEmail(email)) ??
    (await store.getUserByEmail(email.toLowerCase()));
  if (existing) return jsonError(409, "Ya existe un usuario con ese email");

  const user: User = {
    id: newId("user"),
    name: parsed.data.name,
    email,
    role: parsed.data.role ?? "agent",
    passwordHash: await hashPassword(parsed.data.password),
    createdAt: new Date().toISOString(),
  };

  const created = await store.upsertUser(user);
  return NextResponse.json(publicUser(created), { status: 201 });
}
