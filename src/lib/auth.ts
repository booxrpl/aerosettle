import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { loadDatabase } from "@/db/store";
import { hashPassword, verifyPassword } from "@/lib/password";
import {
  PublicTenantAccountRecord,
  TenantAccountRecord,
  TenantType,
} from "@/types/aerosettle";

export { hashPassword, verifyPassword };

export const SESSION_COOKIE_NAME = "aerosettle_session";
export const SESSION_TTL_SEC = 60 * 60 * 24 * 7; // 7 days

export interface SessionTokenPayload {
  userId: string;
  tenantType: TenantType;
  iat: number;
  exp: number;
}

function getAuthSecret(): string {
  return (
    process.env.AUTH_SECRET ||
    "aerosettle-dev-session-secret-change-in-prod"
  );
}

export function createSessionToken(
  userId: string,
  tenantType: TenantType
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SessionTokenPayload = {
    userId,
    tenantType,
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SEC,
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

export function verifySessionToken(
  token: string
): SessionTokenPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  try {
    const expectedSig = crypto
      .createHmac("sha256", getAuthSecret())
      .update(body)
      .digest("base64url");
    const sigBuf = Buffer.from(sig, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (sigBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8")
    ) as SessionTokenPayload;

    if (
      !payload.userId ||
      (payload.tenantType !== "CUSTOMER" && payload.tenantType !== "ADMIN") ||
      typeof payload.exp !== "number"
    ) {
      return null;
    }

    if (payload.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function attachSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL_SEC,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
  });
}

function parseCookieHeader(
  cookieHeader: string | null,
  cookieName: string
): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const name = part.slice(0, eqIdx).trim();
    if (name === cookieName) {
      return decodeURIComponent(part.slice(eqIdx + 1).trim());
    }
  }
  return null;
}

export function getSessionFromRequest(req: NextRequest): {
  account: TenantAccountRecord;
  session: SessionTokenPayload;
} | null {
  const token =
    req.cookies.get(SESSION_COOKIE_NAME)?.value ||
    parseCookieHeader(req.headers.get("cookie"), SESSION_COOKIE_NAME);
  if (!token) return null;

  const session = verifySessionToken(token);
  if (!session) return null;

  const db = loadDatabase();
  const account = (db.accounts || []).find((a) => a.id === session.userId);
  if (!account || account.status !== "ACTIVE") {
    return null;
  }

  return { account, session };
}

export function toPublicAccount(
  account: TenantAccountRecord
): PublicTenantAccountRecord {
  const { passwordHash: _ph, passwordSalt: _ps, ...publicFields } = account;
  void _ph;
  void _ps;
  return publicFields;
}

export function normalizePayTag(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_]/g, "");
  return `@${cleaned || "pilot"}`;
}
