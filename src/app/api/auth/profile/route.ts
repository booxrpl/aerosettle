import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, loadDatabase, saveDatabase } from "@/db/store";
import {
  getSessionFromRequest,
  hashPassword,
  normalizePayTag,
  toPublicAccount,
  verifyPassword,
} from "@/lib/auth";
import { AviationCategory } from "@/types/aerosettle";

const VALID_CATEGORIES: AviationCategory[] = [
  "COMMERCIAL_AIRLINE",
  "PRIVATE_JET_OPERATOR",
  "AIRCRAFT_LEASING",
  "MRO_FACILITY",
  "FUEL_SUPPLIER",
  "PARTS_DISTRIBUTOR",
  "AIRPORT_AUTHORITY",
  "GROUND_HANDLING",
];

export async function PATCH(req: NextRequest) {
  try {
    const ctx = getSessionFromRequest(req);
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const db = loadDatabase();
    const account = db.accounts.find((a) => a.id === ctx.account.id);
    if (!account) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    if (typeof body.fullName === "string" && body.fullName.trim()) {
      account.fullName = body.fullName.trim();
    }
    if (typeof body.companyName === "string" && body.companyName.trim()) {
      account.companyName = body.companyName.trim();
    }
    if (typeof body.payTag === "string" && body.payTag.trim()) {
      const candidate = normalizePayTag(body.payTag);
      const conflict = db.accounts.some(
        (a) => a.id !== account.id && a.payTag === candidate
      );
      if (conflict) {
        return NextResponse.json(
          { error: `Pay tag ${candidate} is already in use.` },
          { status: 409 }
        );
      }
      account.payTag = candidate;
    }
    if (
      body.aviationCategory &&
      VALID_CATEGORIES.includes(body.aviationCategory)
    ) {
      account.aviationCategory = body.aviationCategory;
    }
    if (typeof body.homeAirportIcao === "string" && body.homeAirportIcao.trim()) {
      account.homeAirportIcao = body.homeAirportIcao
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 4);
    }
    if (typeof body.defaultCurrency === "string" && body.defaultCurrency.trim()) {
      account.defaultCurrency = body.defaultCurrency
        .trim()
        .toUpperCase()
        .slice(0, 5);
    }

    if (body.newPassword) {
      const currentPassword = String(body.currentPassword || "");
      const newPassword = String(body.newPassword || "");
      if (
        !verifyPassword(
          currentPassword,
          account.passwordSalt,
          account.passwordHash
        )
      ) {
        return NextResponse.json(
          { error: "Current password is incorrect." },
          { status: 400 }
        );
      }
      if (newPassword.length < 8) {
        return NextResponse.json(
          { error: "New password must be at least 8 characters." },
          { status: 400 }
        );
      }
      const nextCreds = hashPassword(newPassword);
      account.passwordHash = nextCreds.hash;
      account.passwordSalt = nextCreds.salt;
    }

    appendAuditLog(db, {
      action: "PROFILE_UPDATED",
      entityType: "SETTINGS",
      entityId: account.id,
      summary: `Updated profile details for ${account.fullName} (${account.payTag}).`,
      actor: {
        id: account.id,
        fullName: account.fullName,
        role: account.tenantType === "ADMIN" ? "ADMINISTRATOR" : "FINANCE_OPERATOR",
      },
    });
    saveDatabase(db);

    return NextResponse.json({
      ok: true,
      user: toPublicAccount(account),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Profile update failed." },
      { status: 500 }
    );
  }
}
