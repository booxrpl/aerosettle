import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, loadDatabase, saveDatabase } from "@/db/store";
import {
  attachSessionCookie,
  createSessionToken,
  hashPassword,
  normalizePayTag,
  toPublicAccount,
} from "@/lib/auth";
import { generateXrplEd25519Wallet } from "@/lib/xrpl-wallet";
import { AviationCategory, TenantAccountRecord } from "@/types/aerosettle";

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

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const email = String(body.email || "")
      .trim()
      .toLowerCase();
    const password = String(body.password || "");
    const fullName = String(body.fullName || "").trim();
    const companyName = String(body.companyName || fullName).trim();
    const rawPayTag = String(body.payTag || companyName || fullName);
    const homeAirportIcao =
      String(body.homeAirportIcao || "KMIA")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 4) || "KMIA";
    const defaultCurrency =
      String(body.defaultCurrency || "USD")
        .trim()
        .toUpperCase()
        .slice(0, 5) || "USD";
    const aviationCategory: AviationCategory = VALID_CATEGORIES.includes(
      body.aviationCategory
    )
      ? body.aviationCategory
      : "PRIVATE_JET_OPERATOR";

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }
    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters." },
        { status: 400 }
      );
    }
    if (!fullName) {
      return NextResponse.json(
        { error: "Full name is required." },
        { status: 400 }
      );
    }

    const db = loadDatabase();

    if (db.accounts.some((a) => a.email.toLowerCase() === email)) {
      return NextResponse.json(
        { error: "An account with that email already exists." },
        { status: 409 }
      );
    }

    let payTag = normalizePayTag(rawPayTag);
    if (body.payTag && db.accounts.some((a) => a.payTag === payTag)) {
      return NextResponse.json(
        { error: `Pay tag ${payTag} is already taken. Choose another.` },
        { status: 409 }
      );
    }
    while (db.accounts.some((a) => a.payTag === payTag)) {
      payTag = `${normalizePayTag(rawPayTag)}_${Math.floor(10 + Math.random() * 89)}`;
    }

    // Generate cryptographically valid non-custodial XRPL Ed25519 wallet
    const generatedWallet = generateXrplEd25519Wallet();
    const { salt, hash } = hashPassword(password);
    const nowIso = new Date().toISOString();
    const accountId = `acc_cust_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    // Public signup ALWAYS creates a CUSTOMER tenant — never ADMIN.
    // Family seed is NEVER stored on the server.
    const newAccount: TenantAccountRecord = {
      id: accountId,
      tenantType: "CUSTOMER",
      email,
      passwordHash: hash,
      passwordSalt: salt,
      fullName,
      companyName: companyName || fullName,
      payTag,
      aviationCategory,
      homeAirportIcao,
      defaultCurrency,
      status: "ACTIVE",
      kybStatus: "PENDING_KYB",
      operatingBalanceUsd: "0.00",
      wallet: {
        classicAddress: generatedWallet.classicAddress,
        publicKey: generatedWallet.publicKey,
        algorithm: generatedWallet.algorithm,
        network: db.xrplNetworkMode,
        seedBackupConfirmedAt: null,
        createdAt: nowIso,
      },
      createdAt: nowIso,
      lastLoginAt: nowIso,
    };

    db.accounts.push(newAccount);

    appendAuditLog(db, {
      action: "CUSTOMER_PROFILE_REGISTERED",
      entityType: "AUTH",
      entityId: newAccount.id,
      summary: `Registered customer profile ${newAccount.companyName} (${newAccount.payTag}) with non-custodial XRPL wallet ${generatedWallet.classicAddress}.`,
      actor: {
        id: newAccount.id,
        fullName: newAccount.fullName,
        role: "FINANCE_OPERATOR",
      },
    });
    saveDatabase(db);

    const token = createSessionToken(newAccount.id, "CUSTOMER");
    const res = NextResponse.json(
      {
        ok: true,
        user: toPublicAccount(newAccount),
        oneTimeWalletSecret: {
          familySeed: generatedWallet.familySeed,
          classicAddress: generatedWallet.classicAddress,
          publicKey: generatedWallet.publicKey,
          algorithm: generatedWallet.algorithm,
        },
      },
      { status: 201 }
    );
    attachSessionCookie(res, token);
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Registration failed." },
      { status: 500 }
    );
  }
}
