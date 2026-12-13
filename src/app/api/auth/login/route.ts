import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, loadDatabase, saveDatabase } from "@/db/store";
import {
  attachSessionCookie,
  createSessionToken,
  toPublicAccount,
  verifyPassword,
} from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const email = String(body.email || "")
      .trim()
      .toLowerCase();
    const password = String(body.password || "");

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const db = loadDatabase();
    const account = db.accounts.find((a) => a.email.toLowerCase() === email);
    if (
      !account ||
      !verifyPassword(password, account.passwordSalt, account.passwordHash)
    ) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    if (account.status === "SUSPENDED") {
      return NextResponse.json(
        {
          error:
            "This account has been suspended by an administrator. Contact platform compliance.",
        },
        { status: 403 }
      );
    }

    const nowIso = new Date().toISOString();
    account.lastLoginAt = nowIso;

    appendAuditLog(db, {
      action: "AUTH_LOGIN_SUCCESS",
      entityType: "AUTH",
      entityId: account.id,
      summary: `${account.tenantType} account ${account.email} (${account.payTag}) signed in.`,
      actor: {
        id: account.id,
        fullName: account.fullName,
        role: account.tenantType === "ADMIN" ? "ADMINISTRATOR" : "FINANCE_OPERATOR",
      },
    });
    saveDatabase(db);

    const token = createSessionToken(account.id, account.tenantType);
    const res = NextResponse.json({
      ok: true,
      user: toPublicAccount(account),
    });
    attachSessionCookie(res, token);
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Login failed." },
      { status: 500 }
    );
  }
}
