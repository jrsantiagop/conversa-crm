import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/app/api/_lib/auth";

export const dynamic = "force-dynamic";

export function GET() {
  return clearSessionCookie(NextResponse.json({ ok: true }));
}

export const POST = GET;
