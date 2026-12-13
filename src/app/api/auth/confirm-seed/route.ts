import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, loadDatabase, saveDatabase } from "@/db/store";
import { getSessionFromRequest, toPublicAccount } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const ctx = getSessionFromRequest(req);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = loadDatabase();
  const account = db.accounts.find((a) => a.id === ctx.account.id);
  if (!account) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }

  if (!account.wallet.seedBackupConfirmedAt) {
    account.wallet.seedBackupConfirmedAt = new Date().toISOString();
    appendAuditLog(db, {
      action: "WALLET_SEED_BACKUP_CONFIRMED",
      entityType: "WALLET",
      entityId: account.id,
      summary: `${account.payTag} confirmed offline backup of non-custodial XRPL family seed for ${account.wallet.classicAddress}.`,
      actor: {
        id: account.id,
        fullName: account.fullName,
        role: account.tenantType === "ADMIN" ? "ADMINISTRATOR" : "FINANCE_OPERATOR",
      },
    });
    saveDatabase(db);
  }

  return NextResponse.json({
    ok: true,
    user: toPublicAccount(account),
  });
}
