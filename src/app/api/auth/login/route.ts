import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyPassword } from "@/lib/auth";
import { ensureSeeded, getStore } from "@/lib/db";
import {
  createSessionToken,
  publicUser,
  setSessionCookie,
} from "@/app/api/_lib/auth";
import { parseBody } from "@/app/api/_lib/http";
import { workspaceId } from "@/lib/utils";

export const dynamic = "force-dynamic";

const LoginSchema = z.object({
  email: z.string().trim().min(1, "Email obligatorio").max(200).email("Email inválido"),
  password: z.string().min(1, "Contraseña obligatoria").max(200),
});

export async function POST(request: Request) {
  const parsed = await parseBody(request, LoginSchema);
  if (!parsed.ok) return parsed.response;

  const { email, password } = parsed.data;
  // Garantiza que la base de datos tenga el usuario propietario antes de
  // validar credenciales (importante en el primer arranque en producción).
  await ensureSeeded();
  const store = getStore();
  const user =
    (await store.getUserByEmail(email)) ??
    (await store.getUserByEmail(email.toLowerCase()));

  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return NextResponse.json({ error: "Credenciales incorrectas" }, { status: 401 });
  }

  const token = createSessionToken({
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    workspaceId: workspaceId(),
  });
  const response = NextResponse.json({ user: publicUser(user) });
  return setSessionCookie(response, token);
}
