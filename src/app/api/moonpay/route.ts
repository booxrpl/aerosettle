import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { DecimalMoney } from "@/lib/decimal";
import { appendAuditLog, loadDatabase, saveDatabase } from "@/db/store";
import { TransactionLedgerRecord } from "@/types/aerosettle";

function getMoonPayConfig() {
  const apiKey =
    process.env.NEXT_PUBLIC_MOONPAY_API_KEY ||
    process.env.MOONPAY_API_KEY ||
    "";
  const secretKey = process.env.MOONPAY_SECRET_KEY || "";
  const isSandbox = !apiKey || apiKey.startsWith("pk_test_");

  return {
    configured: Boolean(apiKey),
    apiKey,
    secretKey,
    isSandbox,
    environment: isSandbox ? "sandbox" : "production",
  };
}

function signMoonPayUrl(rawUrl: string, secretKey: string): string {
  if (!secretKey) return rawUrl;
  const search = new URL(rawUrl).search;
  const signature = crypto
    .createHmac("sha256", secretKey)
    .update(search)
    .digest("base64");
  return `${rawUrl}&signature=${encodeURIComponent(signature)}`;
}

export async function GET() {
  const cfg = getMoonPayConfig();
  return NextResponse.json({
    configured: cfg.configured,
    environment: cfg.environment,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action } = body;
    const cfg = getMoonPayConfig();
    const db = loadDatabase();

    if (action === "CREATE_WIDGET_URL") {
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

      const walletAddress =
        db.wallets?.[0]?.classicAddress ||
        "rAtlasGlobalTreasury9921XRPkL8mN2";

      if (!cfg.configured) {
        return NextResponse.json({
          configured: false,
          environment: "sandbox",
          widgetUrl: null,
        });
      }

      const baseHost =
        flow === "BUY"
          ? cfg.isSandbox
            ? "https://buy-sandbox.moonpay.com"
            : "https://buy.moonpay.com"
          : cfg.isSandbox
            ? "https://sell-sandbox.moonpay.com"
            : "https://sell.moonpay.com";

      const params = new URLSearchParams();
      params.set("apiKey", cfg.apiKey);
      params.set("theme", "light");
      params.set("colorCode", "#6D28D9");

      if (flow === "BUY") {
        params.set("currencyCode", "xrp");
        params.set("baseCurrencyCode", "usd");
        params.set("baseCurrencyAmount", amountUsd.toFixed(2));
        params.set("walletAddress", walletAddress);
      } else {
        params.set("baseCurrencyCode", "xrp");
        params.set("quoteCurrencyCode", "usd");
        params.set("quoteCurrencyAmount", amountUsd.toFixed(2));
        params.set("refundWalletAddress", walletAddress);
      }

      const rawUrl = `${baseHost}?${params.toString()}`;
      const widgetUrl = signMoonPayUrl(rawUrl, cfg.secretKey);

      return NextResponse.json({
        configured: true,
        environment: cfg.environment,
        widgetUrl,
      });
    }

    if (action === "RECORD_MOONPAY_TRANSFER") {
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

      const usdAcc = db.treasuryAccounts.find((a) => a.currency === "USD");
      if (!usdAcc) {
        return NextResponse.json(
          { error: "Primary USD account not found." },
          { status: 404 }
        );
      }

      const currentBalance = DecimalMoney.fromString(usdAcc.availableBalance);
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
      const paymentMethod = String(body.paymentMethod || "Debit Card");
      const bankName = String(body.bankName || "Chase Business Checking").trim();
      const accountLast4 = String(body.accountLast4 || "4821")
        .replace(/\D/g, "")
        .slice(-4)
        .padStart(4, "0");
      const speedLabel = String(body.payoutSpeed || "Instant Bank Payout");

      const updatedBalance = isDeposit
        ? currentBalance.add(amountMoney)
        : currentBalance.subtract(amountMoney);

      usdAcc.availableBalance = updatedBalance.toFixed(2);
      usdAcc.usdEquivalent = updatedBalance.toFixed(2);
      usdAcc.lastSyncedAt = nowIso;

      const refPrefix = isDeposit ? "MP-IN" : "MP-OUT";
      const txRef = `TXN-MP-${randDigits}`;
      const payRef = `${refPrefix}-2026-${randDigits}`;

      const txRecord: TransactionLedgerRecord = {
        id: `tx_mp_${Date.now()}`,
        transactionReference: txRef,
        direction: isDeposit ? "RECEIVED" : "SENT",
        paymentId: `pay_mp_${Date.now()}`,
        paymentReference: payRef,
        companyId: db.company.id,
        beneficiaryId: isDeposit ? "moonpay_onramp" : "moonpay_offramp",
        senderName: isDeposit
          ? `MoonPay Deposit (${paymentMethod})`
          : db.company.legalName,
        recipientName: isDeposit
          ? db.company.legalName
          : `${bankName} (•••• ${accountLast4})`,
        recipientCountry: "United States",
        recipientCategory: "AIRPORT_AUTHORITY",
        airportIcao: db.company.primaryHubAirport || "KJFK",
        memoText: isDeposit
          ? `MoonPay Deposit into AeroSettle via ${paymentMethod}`
          : `MoonPay Cash Out to ${bankName} •••• ${accountLast4} (${speedLabel})`,
        sourceCurrency: "USD",
        sourceAmount: amountMoney.toFixed(2),
        destinationCurrency: "USD",
        destinationAmount: amountMoney.toFixed(2),
        usdEquivalent: amountMoney.toFixed(2),
        exchangeRate: "1.000000",
        feeAmountUsd: "0.00",
        settlementRail: isDeposit ? "XRPL_BRIDGE" : "FEDWIRE",
        status: "COMPLETED",
        executionClassification: cfg.configured
          ? "COMPLETED_EXTERNAL_FIAT_SETTLEMENT"
          : "SIMULATED_PAYMENT",
        settlementDurationSec: isDeposit ? 12 : 18,
        externalBankRef: `MOONPAY-${isDeposit ? "ONRAMP" : "OFFRAMP"}-${randDigits}`,
        xrplTxHash: null,
        simulationTraceId: cfg.configured
          ? null
          : `SIM-MOONPAY-${randDigits}`,
        createdAt: nowIso,
        settledAt: nowIso,
      };

      db.transactions.unshift(txRecord);

      appendAuditLog(db, {
        action: isDeposit
          ? "MOONPAY_DEPOSIT_COMPLETED"
          : "MOONPAY_BANK_CASHOUT_COMPLETED",
        entityType: "PAYMENT",
        entityId: txRecord.id,
        summary: isDeposit
          ? `MoonPay deposit of $${amountMoney.toFixed(2)} USD via ${paymentMethod} credited to AeroSettle.`
          : `MoonPay bank cash-out of $${amountMoney.toFixed(2)} USD sent to ${bankName} (•••• ${accountLast4}).`,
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
          err instanceof Error ? err.message : "MoonPay request failed.",
      },
      { status: 500 }
    );
  }
}
