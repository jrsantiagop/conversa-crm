import { NextResponse } from "next/server";
import { getSessionUser } from "@/app/api/_lib/auth";

export const dynamic = "force-dynamic";

/** Devuelve { user: null } cuando no hay sesión; nunca devuelve 401. */
export async function GET(request: Request) {
  const user = await getSessionUser(request);
  return NextResponse.json({ user });
}
