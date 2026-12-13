import { NextRequest, NextResponse } from "next/server";
import { DecimalMoney } from "@/lib/decimal";
import {
  getSessionFromRequest,
  hashPassword,
  normalizePayTag,
  toPublicAccount,
} from "@/lib/auth";
import { generateXrplEd25519Wallet } from "@/lib/xrpl-wallet";
import {
  appendAuditLog,
  createInitialSeedDatabase,
  loadDatabase,
  saveDatabase,
} from "@/db/store";
import { PROFITABLE_SPREAD_BPS } from "@/services/payment-rails";
import {
  AccountStatus,
  TenantAccountRecord,
  VerificationStatus,
} from "@/types/aerosettle";

function requireAdmin(req: NextRequest):
  | { errorRes: NextResponse }
  | { admin: TenantAccountRecord } {
  const ctx = getSessionFromRequest(req);
  if (!ctx) {
    return {
      errorRes: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (ctx.account.tenantType !== "ADMIN") {
    return {
      errorRes: NextResponse.json(
        { error: "Forbidden: Administrator tenant access required." },
        { status: 403 }
      ),
    };
  }
  return { admin: ctx.account };
}

export async function GET(req: NextRequest) {
  const authCheck = requireAdmin(req);
  if ("errorRes" in authCheck) return authCheck.errorRes;

  const db = loadDatabase();
  const customers = db.accounts.filter((a) => a.tenantType === "CUSTOMER");

  let totalSpreadProfit = DecimalMoney.zero();
  let totalSettledVolume = DecimalMoney.zero();
  let totalCustomerBalances = DecimalMoney.zero();

  for (const cust of customers) {
    totalCustomerBalances = totalCustomerBalances.add(
      DecimalMoney.fromString(cust.operatingBalanceUsd || "0.00")
    );
  }

  const corridorMap = new Map<
    string,
    {
      currency: string;
      txCount: number;
      volumeUsd: DecimalMoney;
      spreadProfitUsd: DecimalMoney;
    }
  >();

  const customerStatsMap = new Map<
    string,
    {
      txCount: number;
      volumeUsd: DecimalMoney;
      spreadProfitUsd: DecimalMoney;
    }
  >();

  for (const tx of db.transactions) {
    if (tx.status !== "COMPLETED") continue;
    const profit = DecimalMoney.fromString(tx.spreadRevenueUsd || "0.00");
    const vol = DecimalMoney.fromString(tx.usdEquivalent || "0.00");

    // Do not double-count inbound P2P mirror rows (which carry spreadRevenueUsd = 0.00)
    if (tx.direction !== "RECEIVED") {
      totalSettledVolume = totalSettledVolume.add(vol);
    }
    totalSpreadProfit = totalSpreadProfit.add(profit);

    if (profit.greaterThan(DecimalMoney.zero()) || tx.direction !== "RECEIVED") {
      const curKey = tx.destinationCurrency || "USD";
      const existingCorridor = corridorMap.get(curKey) || {
        currency: curKey,
        txCount: 0,
        volumeUsd: DecimalMoney.zero(),
        spreadProfitUsd: DecimalMoney.zero(),
      };
      existingCorridor.txCount += 1;
      existingCorridor.volumeUsd = existingCorridor.volumeUsd.add(vol);
      existingCorridor.spreadProfitUsd =
        existingCorridor.spreadProfitUsd.add(profit);
      corridorMap.set(curKey, existingCorridor);
    }

    if (tx.ownerUserId) {
      const existingCust = customerStatsMap.get(tx.ownerUserId) || {
        txCount: 0,
        volumeUsd: DecimalMoney.zero(),
        spreadProfitUsd: DecimalMoney.zero(),
      };
      existingCust.txCount += 1;
      if (tx.direction !== "RECEIVED") {
        existingCust.volumeUsd = existingCust.volumeUsd.add(vol);
      }
      existingCust.spreadProfitUsd = existingCust.spreadProfitUsd.add(profit);
      customerStatsMap.set(tx.ownerUserId, existingCust);
    }
  }

  const totalProfitNum = Number(totalSpreadProfit.toFixed(2));
  const totalVolNum = Number(totalSettledVolume.toFixed(2));
  const weightedAvgSpreadBps =
    totalVolNum > 0 ? Math.round((totalProfitNum / totalVolNum) * 10000) : 0;

  const profitByCorridor = Array.from(corridorMap.values())
    .map((c) => {
      const volNum = Number(c.volumeUsd.toFixed(2));
      const profNum = Number(c.spreadProfitUsd.toFixed(2));
      const effectiveBps =
        volNum > 0 ? Math.round((profNum / volNum) * 10000) : 0;
      return {
        currency: c.currency,
        txCount: c.txCount,
        volumeUsd: c.volumeUsd.toFixed(2),
        spreadProfitUsd: c.spreadProfitUsd.toFixed(2),
        effectiveSpreadBps: effectiveBps,
        defaultSpreadBps: PROFITABLE_SPREAD_BPS[c.currency] ?? 125,
        sharePct:
          totalProfitNum > 0 ? Math.round((profNum / totalProfitNum) * 100) : 0,
      };
    })
    .sort((a, b) => Number(b.spreadProfitUsd) - Number(a.spreadProfitUsd));

  const profitByCustomer = customers
    .map((cust) => {
      const st = customerStatsMap.get(cust.id);
      return {
        accountId: cust.id,
        fullName: cust.fullName,
        companyName: cust.companyName,
        payTag: cust.payTag,
        email: cust.email,
        classicAddress: cust.wallet.classicAddress,
        operatingBalanceUsd: cust.operatingBalanceUsd,
        kybStatus: cust.kybStatus,
        status: cust.status,
        txCount: st?.txCount || 0,
        volumeUsd: st ? st.volumeUsd.toFixed(2) : "0.00",
        spreadProfitUsd: st ? st.spreadProfitUsd.toFixed(2) : "0.00",
      };
    })
    .sort((a, b) => Number(b.spreadProfitUsd) - Number(a.spreadProfitUsd));

  const overrides = db.spreadOverridesBps || {};
  const spreadConfig = Object.entries(PROFITABLE_SPREAD_BPS).map(
    ([currency, defaultBps]) => {
      const currentBps =
        typeof overrides[currency] === "number"
          ? overrides[currency]
          : defaultBps;
      return {
        currency,
        defaultBps,
        currentBps,
        isOverridden:
          typeof overrides[currency] === "number" &&
          overrides[currency] !== defaultBps,
      };
    }
  );

  return NextResponse.json({
    ok: true,
    xrplNetworkMode: db.xrplNetworkMode,
    summary: {
      totalSpreadProfitUsd: totalSpreadProfit.toFixed(2),
      totalSettledVolumeUsd: totalSettledVolume.toFixed(2),
      weightedAvgSpreadBps,
      totalTransactionsCount: db.transactions.length,
      totalCustomersCount: customers.length,
      activeCustomersCount: customers.filter((c) => c.status === "ACTIVE").length,
      verifiedKybCount: customers.filter((c) => c.kybStatus === "VERIFIED").length,
      totalCustomerBalancesUsd: totalCustomerBalances.toFixed(2),
      totalPlatformWalletsCount: db.accounts.length,
    },
    profitByCorridor,
    profitByCustomer,
    spreadConfig,
    accounts: db.accounts.map(toPublicAccount),
    transactions: db.transactions,
    auditLogs: db.auditLogs,
  });
}

export async function POST(req: NextRequest) {
  try {
    const authCheck = requireAdmin(req);
    if ("errorRes" in authCheck) return authCheck.errorRes;
    const { admin } = authCheck;

    const body = await req.json();
    const { action } = body;
    let db = loadDatabase();
    const actor = {
      id: admin.id,
      fullName: admin.fullName,
      role: "ADMINISTRATOR" as const,
    };

    if (action === "UPDATE_SPREAD_BPS") {
      const currency = String(body.currency || "")
        .trim()
        .toUpperCase();
      const spreadBps = Math.round(Number(body.spreadBps));
      if (
        !currency ||
        !(currency in PROFITABLE_SPREAD_BPS) ||
        Number.isNaN(spreadBps) ||
        spreadBps < 0 ||
        spreadBps > 1000
      ) {
        return NextResponse.json(
          {
            error:
              "Invalid currency or spread bps (must be an integer between 0 and 1000).",
          },
          { status: 400 }
        );
      }

      if (!db.spreadOverridesBps) db.spreadOverridesBps = {};
      db.spreadOverridesBps[currency] = spreadBps;

      appendAuditLog(db, {
        action: "ADMIN_SPREAD_BPS_UPDATED",
        entityType: "SETTINGS",
        entityId: currency,
        summary: `Admin ${admin.email} updated ${currency} FX spread to ${spreadBps} bps (${(spreadBps / 100).toFixed(2)}%).`,
        actor,
      });
      saveDatabase(db);
      return NextResponse.json({
        ok: true,
        currency,
        spreadBps,
        spreadOverridesBps: db.spreadOverridesBps,
      });
    }

    if (action === "RESET_SPREAD_DEFAULTS") {
      db.spreadOverridesBps = {};
      appendAuditLog(db, {
        action: "ADMIN_SPREAD_DEFAULTS_RESTORED",
        entityType: "SETTINGS",
        entityId: "SPREADS",
        summary: `Admin ${admin.email} restored all currency FX spreads to platform defaults.`,
        actor,
      });
      saveDatabase(db);
      return NextResponse.json({ ok: true });
    }

    if (action === "UPDATE_ACCOUNT_STATUS") {
      const target = db.accounts.find((a) => a.id === body.accountId);
      if (!target) {
        return NextResponse.json(
          { error: "Target account not found." },
          { status: 404 }
        );
      }

      if (body.status) {
        const nextStatus = body.status as AccountStatus;
        if (nextStatus !== "ACTIVE" && nextStatus !== "SUSPENDED") {
          return NextResponse.json(
            { error: "Invalid account status." },
            { status: 400 }
          );
        }
        if (target.id === admin.id && nextStatus === "SUSPENDED") {
          return NextResponse.json(
            { error: "You cannot suspend your own active admin session." },
            { status: 400 }
          );
        }
        target.status = nextStatus;
      }

      if (body.kybStatus) {
        target.kybStatus = body.kybStatus as VerificationStatus;
      }

      appendAuditLog(db, {
        action: "ADMIN_ACCOUNT_GOVERNANCE_UPDATED",
        entityType: "AUTH",
        entityId: target.id,
        summary: `Admin ${admin.email} updated ${target.payTag} (${target.email}): status=${target.status}, KYB=${target.kybStatus}.`,
        actor,
      });
      saveDatabase(db);
      return NextResponse.json({ ok: true, account: toPublicAccount(target) });
    }

    if (action === "CREATE_ADMIN_ACCOUNT") {
      const email = String(body.email || "")
        .trim()
        .toLowerCase();
      const password = String(body.password || "");
      const fullName = String(body.fullName || "").trim();
      const companyName = String(
        body.companyName || "AeroSettle Platform Operations"
      ).trim();

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json(
          { error: "Valid email is required." },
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
      if (db.accounts.some((a) => a.email.toLowerCase() === email)) {
        return NextResponse.json(
          { error: "An account with this email already exists." },
          { status: 409 }
        );
      }

      let payTag = normalizePayTag(`admin_${fullName}`);
      while (db.accounts.some((a) => a.payTag === payTag)) {
        payTag = `${normalizePayTag(`admin_${fullName}`)}_${Math.floor(10 + Math.random() * 89)}`;
      }

      const wallet = generateXrplEd25519Wallet();
      const { salt, hash } = hashPassword(password);
      const nowIso = new Date().toISOString();

      const newAdmin: TenantAccountRecord = {
        id: `acc_admin_${Date.now()}`,
        tenantType: "ADMIN",
        email,
        passwordHash: hash,
        passwordSalt: salt,
        fullName,
        companyName,
        payTag,
        aviationCategory: "COMMERCIAL_AIRLINE",
        homeAirportIcao: "KJFK",
        defaultCurrency: "USD",
        status: "ACTIVE",
        kybStatus: "VERIFIED",
        operatingBalanceUsd: "0.00",
        wallet: {
          classicAddress: wallet.classicAddress,
          publicKey: wallet.publicKey,
          algorithm: "ed25519",
          network: db.xrplNetworkMode,
          seedBackupConfirmedAt: nowIso,
          createdAt: nowIso,
        },
        createdAt: nowIso,
        lastLoginAt: null,
      };

      db.accounts.push(newAdmin);
      appendAuditLog(db, {
        action: "ADMIN_ACCOUNT_CREATED",
        entityType: "AUTH",
        entityId: newAdmin.id,
        summary: `Admin ${admin.email} provisioned new administrator ${newAdmin.email} (${newAdmin.wallet.classicAddress}).`,
        actor,
      });
      saveDatabase(db);

      return NextResponse.json(
        {
          ok: true,
          account: toPublicAccount(newAdmin),
        },
        { status: 201 }
      );
    }

    if (action === "RESET_DEMO_DATA") {
      const currentAdminRecord = db.accounts.find((a) => a.id === admin.id);
      db = createInitialSeedDatabase();
      if (
        currentAdminRecord &&
        !db.accounts.some((a) => a.id === currentAdminRecord.id)
      ) {
        db.accounts.unshift(currentAdminRecord);
      }
      saveDatabase(db);
      return NextResponse.json({
        ok: true,
        message: "Demo database reset while preserving your Admin session.",
      });
    }

    return NextResponse.json(
      { error: `Unsupported admin action: ${action}` },
      { status: 400 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Admin operation failed.",
      },
      { status: 500 }
    );
  }
}
