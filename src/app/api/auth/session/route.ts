import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest, toPublicAccount } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const ctx = getSessionFromRequest(req);
  if (!ctx) {
    return NextResponse.json({ authenticated: false, user: null });
  }
  return NextResponse.json({
    authenticated: true,
    user: toPublicAccount(ctx.account),
  });
}
