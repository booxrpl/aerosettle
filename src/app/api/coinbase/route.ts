import { NextRequest, NextResponse } from "next/server";
import { DecimalMoney } from "@/lib/decimal";
import { getSessionFromRequest } from "@/lib/auth";
import { appendAuditLog, loadDatabase, saveDatabase } from "@/db/store";
import { TransactionLedgerRecord } from "@/types/aerosettle";

function getCoinbaseConfig() {
  const cdpApiKey =
    process.env.COINBASE_CDP_API_KEY ||
    process.env.NEXT_PUBLIC_COINBASE_CDP_API_KEY ||
    "";
  const cdpApiSecret = process.env.COINBASE_CDP_API_SECRET || "";
  const businessAccountId = process.env.COINBASE_BUSINESS_ACCOUNT_ID || "";

  return {
    configured: Boolean(cdpApiKey && cdpApiSecret),
    hasKeyOnly: Boolean(cdpApiKey),
    cdpApiKey,
    businessAccountId,
    environment: cdpApiKey ? "production" : "sandbox",
  };
}

export async function GET(req: NextRequest) {
  const ctx = getSessionFromRequest(req);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cfg = getCoinbaseConfig();
  return NextResponse.json({
    provider: "Coinbase Business",
    configured: cfg.configured,
    environment: cfg.environment,
    supportedRails: ["ACH", "Fedwire", "Debit Card", "Apple Pay"],
  });
}

export async function POST(req: NextRequest) {
  try {
    const ctx = getSessionFromRequest(req);
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { action } = body;
    const cfg = getCoinbaseConfig();
    const db = loadDatabase();
    const account = db.accounts.find((a) => a.id === ctx.account.id);
    if (!account) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    if (action === "CREATE_CDP_SESSION") {
      const flow = body.flow === "SELL" ? "SELL" : "BUY";
      const amountUsd = DecimalMoney.fromString(
        String(body.amountUsd || "1000")
      );
      if (!amountUsd.greaterThan(DecimalMoney.zero())) {
        return NextResponse.json(
          { error: "Amount must be greater than zero." },
          { status: 400 }
        );
      }

      if (!cfg.hasKeyOnly) {
        return NextResponse.json({
          configured: false,
          environment: "sandbox",
          sessionUrl: null,
        });
      }

      const walletAddress = account.wallet.classicAddress;

      const baseHost =
        flow === "BUY"
          ? "https://pay.coinbase.com/buy/select-asset"
          : "https://pay.coinbase.com/v3/sell/input";

      const params = new URLSearchParams();
      params.set("appId", cfg.cdpApiKey);
      params.set(
        "addresses",
        JSON.stringify({ [walletAddress]: ["ripple"] })
      );
      params.set("assets", JSON.stringify(["XRP", "USDC"]));
      params.set("presetFiatAmount", amountUsd.toFixed(2));
      params.set("fiatCurrency", "USD");

      return NextResponse.json({
        configured: true,
        environment: cfg.environment,
        sessionUrl: `${baseHost}?${params.toString()}`,
      });
    }

    if (action === "RECORD_COINBASE_TRANSFER") {
      const flow = body.flow === "WITHDRAW" ? "WITHDRAW" : "DEPOSIT";
      const amountMoney = DecimalMoney.fromString(
        String(body.amountUsd || "0")
      );
      if (!amountMoney.greaterThan(DecimalMoney.zero())) {
        return NextResponse.json(
          { error: "Amount must be greater than zero." },
          { status: 400 }
        );
      }

      const currentBalance = DecimalMoney.fromString(
        account.operatingBalanceUsd
      );
      if (flow === "WITHDRAW" && amountMoney.greaterThan(currentBalance)) {
        return NextResponse.json(
          {
            error: `Insufficient balance. Available balance is $${currentBalance.toFixed(2)}.`,
          },
          { status: 400 }
        );
      }

      const nowIso = new Date().toISOString();
      const randDigits = Math.floor(10000 + Math.random() * 89999);
      const isDeposit = flow === "DEPOSIT";
      const paymentMethod = String(body.paymentMethod || "Bank Transfer (ACH)");
      const bankName = String(
        body.bankName || "Chase Business Checking"
      ).trim();
      const accountLast4 = String(body.accountLast4 || "4821")
        .replace(/\D/g, "")
        .slice(-4)
        .padStart(4, "0");
      const speedLabel = String(body.payoutSpeed || "Instant Bank Payout");

      const updatedBalance = isDeposit
        ? currentBalance.add(amountMoney)
        : currentBalance.subtract(amountMoney);

      account.operatingBalanceUsd = updatedBalance.toFixed(2);
      if (account.id === "acc_cust_atlas_01" && db.treasuryAccounts?.[0]) {
        db.treasuryAccounts[0].availableBalance = updatedBalance.toFixed(2);
        db.treasuryAccounts[0].usdEquivalent = updatedBalance.toFixed(2);
        db.treasuryAccounts[0].lastSyncedAt = nowIso;
      }

      const refPrefix = isDeposit ? "CB-IN" : "CB-OUT";
      const txRef = `TXN-CB-${randDigits}`;
      const payRef = `${refPrefix}-2026-${randDigits}`;
      const entityLabel = account.companyName || account.fullName;

      const txRecord: TransactionLedgerRecord = {
        id: `tx_cb_${Date.now()}`,
        transactionReference: txRef,
        direction: isDeposit ? "RECEIVED" : "SENT",
        ownerUserId: account.id,
        customerPayTag: account.payTag,
        paymentId: `pay_cb_${Date.now()}`,
        paymentReference: payRef,
        companyId: db.company.id,
        beneficiaryId: isDeposit
          ? "coinbase_business_onramp"
          : "coinbase_business_offramp",
        senderName: isDeposit
          ? `Coinbase Business (${paymentMethod})`
          : entityLabel,
        recipientName: isDeposit
          ? entityLabel
          : `${bankName} (•••• ${accountLast4})`,
        recipientCountry: "United States",
        recipientCategory: "AIRPORT_AUTHORITY",
        airportIcao: account.homeAirportIcao || "KJFK",
        memoText: isDeposit
          ? `Coinbase Business Deposit into AeroSettle via ${paymentMethod}`
          : `Coinbase Business Cash Out to ${bankName} •••• ${accountLast4} (${speedLabel})`,
        sourceCurrency: "USD",
        sourceAmount: amountMoney.toFixed(2),
        destinationCurrency: "USD",
        destinationAmount: amountMoney.toFixed(2),
        usdEquivalent: amountMoney.toFixed(2),
        exchangeRate: "1.000000",
        feeAmountUsd: "0.00",
        spreadBps: 0,
        spreadRevenueUsd: "0.00",
        settlementRail: isDeposit ? "XRPL_BRIDGE" : "FEDWIRE",
        status: "COMPLETED",
        executionClassification: cfg.configured
          ? "COMPLETED_EXTERNAL_FIAT_SETTLEMENT"
          : "SIMULATED_PAYMENT",
        settlementDurationSec: isDeposit ? 8 : 14,
        externalBankRef: `CB-BIZ-${isDeposit ? "ONRAMP" : "PAYOUT"}-${randDigits}`,
        xrplTxHash: null,
        simulationTraceId: cfg.configured
          ? null
          : `SIM-CB-BIZ-${randDigits}`,
        createdAt: nowIso,
        settledAt: nowIso,
      };

      db.transactions.unshift(txRecord);

      appendAuditLog(db, {
        action: isDeposit
          ? "COINBASE_BUSINESS_DEPOSIT_COMPLETED"
          : "COINBASE_BUSINESS_BANK_CASHOUT_COMPLETED",
        entityType: "PAYMENT",
        entityId: txRecord.id,
        summary: isDeposit
          ? `${account.payTag} deposited $${amountMoney.toFixed(2)} USD via Coinbase Business (${paymentMethod}).`
          : `${account.payTag} cashed out $${amountMoney.toFixed(2)} USD to ${bankName} (•••• ${accountLast4}).`,
        actor: {
          id: account.id,
          fullName: account.fullName,
          role:
            account.tenantType === "ADMIN"
              ? "ADMINISTRATOR"
              : "FINANCE_OPERATOR",
        },
      });

      saveDatabase(db);
      return NextResponse.json({
        ok: true,
        transaction: txRecord,
        availableBalance: updatedBalance.toFixed(2),
      });
    }

    return NextResponse.json(
      { error: `Unsupported action: ${action}` },
      { status: 400 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Coinbase Business request failed.",
      },
      { status: 500 }
    );
  }
}
