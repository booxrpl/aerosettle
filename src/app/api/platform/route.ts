import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { DecimalMoney } from "@/lib/decimal";
import { getSessionFromRequest, toPublicAccount } from "@/lib/auth";
import {
  appendAuditLog,
  createInitialSeedDatabase,
  loadDatabase,
  saveDatabase,
} from "@/db/store";
import {
  AVIATION_SETTLEMENT_CORRIDORS,
  convertCurrencyAmount,
  generateModularPaymentQuote,
  getProfitableSpreadBps,
  USD_FX_RATES,
} from "@/services/payment-rails";
import {
  buildXrplSettlementRecord,
  isValidXrplClassicAddress,
} from "@/services/xrpl-service";
import {
  AviationCategory,
  BeneficiaryRecord,
  ExecutionClassification,
  InvoiceLineItemRecord,
  InvoiceRecord,
  PaymentRecord,
  PaymentRequestRecord,
  SettlementRail,
  TenantAccountRecord,
  TransactionLedgerRecord,
  UserRole,
  XrplNetworkMode,
} from "@/types/aerosettle";

function actorFromAccount(account: TenantAccountRecord): {
  id: string;
  fullName: string;
  role: UserRole;
} {
  return {
    id: account.id,
    fullName: account.fullName,
    role: account.tenantType === "ADMIN" ? "ADMINISTRATOR" : "FINANCE_OPERATOR",
  };
}

function syncLegacyAtlasBalance(
  db: ReturnType<typeof loadDatabase>,
  account: TenantAccountRecord
) {
  if (account.id === "acc_cust_atlas_01" && db.treasuryAccounts?.[0]) {
    db.treasuryAccounts[0].availableBalance = account.operatingBalanceUsd;
    db.treasuryAccounts[0].usdEquivalent = account.operatingBalanceUsd;
    db.treasuryAccounts[0].lastSyncedAt = new Date().toISOString();
  }
}

function buildEffectiveRates(
  spreadOverridesBps: Record<string, number>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [currency, rateStr] of Object.entries(USD_FX_RATES)) {
    const mid = Number(rateStr || "1");
    const bps = getProfitableSpreadBps(
      "USD",
      currency,
      currency !== "USD",
      spreadOverridesBps
    );
    const applied = bps === 0 ? mid : mid * (1 - bps / 10000);
    out[currency] = applied.toFixed(6);
  }
  return out;
}

export async function GET(req: NextRequest) {
  const ctx = getSessionFromRequest(req);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = loadDatabase();
  const account = db.accounts.find((a) => a.id === ctx.account.id) || ctx.account;
  const isAdmin = account.tenantType === "ADMIN";

  const scopedBeneficiaries = db.beneficiaries.filter(
    (b) => !b.ownerUserId || b.ownerUserId === account.id
  );
  const scopedPayments = db.payments.filter(
    (p) => p.ownerUserId === account.id
  );
  const scopedTransactionsRaw = db.transactions.filter(
    (tx) => tx.ownerUserId === account.id
  );
  const scopedPaymentRequests = (db.paymentRequests || []).filter(
    (r) => r.requesterUserId === account.id || r.payerUserId === account.id
  );

  let totalSentUsd = DecimalMoney.zero();
  let totalReceivedUsd = DecimalMoney.zero();
  let completedCount = 0;
  let pendingCount = 0;
  let totalSettlementSec = 0;

  for (const p of scopedPayments) {
    if (p.status === "COMPLETED") {
      completedCount++;
      totalSettlementSec += p.settlementDurationSec || 12;
    } else if (
      p.status === "AWAITING_APPROVAL" ||
      p.status === "PENDING_SETTLEMENT" ||
      p.status === "PROCESSING"
    ) {
      pendingCount++;
    }
  }

  for (const tx of scopedTransactionsRaw) {
    if (tx.status !== "COMPLETED") continue;
    if (tx.direction === "RECEIVED") {
      totalReceivedUsd = totalReceivedUsd.add(
        DecimalMoney.fromString(tx.usdEquivalent)
      );
    } else {
      totalSentUsd = totalSentUsd.add(
        DecimalMoney.fromString(tx.usdEquivalent)
      );
    }
  }

  const avgSettlementSec =
    completedCount > 0 ? Math.round(totalSettlementSec / completedCount) : 12;

  // Never leak company spread profits or other customers' data to CUSTOMER tenants
  const scopedTransactions = isAdmin
    ? scopedTransactionsRaw
    : scopedTransactionsRaw.map(
        ({ spreadRevenueUsd: _sr, spreadBps: _sb, ...rest }) => {
          void _sr;
          void _sb;
          return rest;
        }
      );

  const peerProfiles = db.accounts
    .filter(
      (a) =>
        a.tenantType === "CUSTOMER" &&
        a.status === "ACTIVE" &&
        a.id !== account.id
    )
    .map((a) => ({
      id: a.id,
      fullName: a.fullName,
      companyName: a.companyName,
      payTag: a.payTag,
      homeAirportIcao: a.homeAirportIcao,
      aviationCategory: a.aviationCategory,
      defaultCurrency: a.defaultCurrency,
      classicAddress: a.wallet.classicAddress,
      kybStatus: a.kybStatus,
    }));

  return NextResponse.json({
    isDemoEnvironment: db.isDemoEnvironment,
    xrplNetworkMode: db.xrplNetworkMode,
    currentUser: toPublicAccount(account),
    company: {
      ...db.company,
      legalName: account.companyName || account.fullName,
      primaryHubAirport: account.homeAirportIcao || db.company.primaryHubAirport,
    },
    beneficiaries: scopedBeneficiaries,
    peerProfiles,
    payments: scopedPayments,
    paymentRequests: scopedPaymentRequests,
    transactions: scopedTransactions,
    treasuryAccounts: [
      {
        id: `acct_${account.id}`,
        currency: "USD",
        availableBalance: account.operatingBalanceUsd,
      },
    ],
    wallets: [
      {
        id: account.id,
        companyId: db.company.id,
        label: `${account.companyName || account.fullName} XRPL Wallet`,
        network: account.wallet.network,
        classicAddress: account.wallet.classicAddress,
        publicKey: account.wallet.publicKey,
        algorithm: account.wallet.algorithm,
        isSimulated: db.xrplNetworkMode === "SIMULATION_SANDBOX",
      },
    ],
    corridors: AVIATION_SETTLEMENT_CORRIDORS,
    fxRates: USD_FX_RATES,
    effectiveRates: buildEffectiveRates(db.spreadOverridesBps || {}),
    kpis: {
      totalVolumeUsd: totalSentUsd.toFixed(2),
      totalPaymentsSentUsd: totalSentUsd.toFixed(2),
      totalPaymentsReceivedUsd: totalReceivedUsd.toFixed(2),
      completedPaymentsCount: completedCount,
      pendingPaymentsCount: pendingCount,
      averageSettlementSec: avgSettlementSec,
      totalTreasuryUsd: account.operatingBalanceUsd,
      operatingBalanceUsd: account.operatingBalanceUsd,
    },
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
    let db = loadDatabase();
    const account = db.accounts.find((a) => a.id === ctx.account.id);
    if (!account) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }
    const actor = actorFromAccount(account);

    if (action === "RESET_DEMO_DATA") {
      if (account.tenantType !== "ADMIN") {
        return NextResponse.json(
          { error: "Forbidden: Only administrators can reset demo data." },
          { status: 403 }
        );
      }
      db = createInitialSeedDatabase();
      saveDatabase(db);
      return NextResponse.json({ ok: true, message: "Demo database reset." });
    }

    if (action === "SWITCH_XRPL_NETWORK") {
      if (account.tenantType !== "ADMIN") {
        return NextResponse.json(
          { error: "Forbidden: Only administrators can change platform network." },
          { status: 403 }
        );
      }
      const mode = body.networkMode as XrplNetworkMode;
      db.xrplNetworkMode = mode;
      appendAuditLog(db, {
        action: "XRPL_NETWORK_MODE_CHANGED",
        entityType: "WALLET",
        entityId: account.id,
        summary: `Switched XRPL service layer network target to ${mode}.`,
        actor,
      });
      saveDatabase(db);
      return NextResponse.json({ ok: true, xrplNetworkMode: mode });
    }

    if (action === "CREATE_QUOTE") {
      const quote = generateModularPaymentQuote({
        sourceCurrency: body.sourceCurrency || "USD",
        destinationCurrency: body.destinationCurrency || "BSD",
        sourceAmount: String(body.sourceAmount || "10000"),
        settlementRail: (body.settlementRail || "XRPL_BRIDGE") as SettlementRail,
        isInternational: body.isInternational,
        customSpreadsBps: db.spreadOverridesBps,
      });
      if (account.tenantType === "CUSTOMER") {
        const { spreadRevenueUsd: _sr, ...publicQuote } = quote;
        void _sr;
        return NextResponse.json({ ok: true, quote: publicQuote });
      }
      return NextResponse.json({ ok: true, quote });
    }

    if (action === "CREATE_PAYMENT") {
      const sourceAmountMoney = DecimalMoney.fromString(
        String(body.sourceAmount || "0")
      );
      if (!sourceAmountMoney.greaterThan(DecimalMoney.zero())) {
        return NextResponse.json(
          { error: "Payment amount must be greater than zero." },
          { status: 400 }
        );
      }

      const settlementRail = (body.settlementRail ||
        "XRPL_BRIDGE") as SettlementRail;
      const nowIso = new Date().toISOString();
      const paymentRef = `PAY-2026-${Math.floor(90500 + Math.random() * 8999)}`;
      const paymentId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

      // P2P transfer to another registered AeroSettle customer profile
      if (body.recipientUserId) {
        const recipientAcc = db.accounts.find(
          (a) =>
            a.id === body.recipientUserId &&
            a.tenantType === "CUSTOMER" &&
            a.status === "ACTIVE"
        );
        if (!recipientAcc) {
          return NextResponse.json(
            { error: "Recipient AeroSettle profile not found." },
            { status: 404 }
          );
        }
        if (recipientAcc.id === account.id) {
          return NextResponse.json(
            { error: "Cannot send a P2P transfer to your own profile." },
            { status: 400 }
          );
        }

        const destCurrency =
          String(body.destinationCurrency || recipientAcc.defaultCurrency || "USD").toUpperCase();
        const quote = generateModularPaymentQuote({
          sourceCurrency: "USD",
          destinationCurrency: destCurrency,
          sourceAmount: sourceAmountMoney.toFixed(2),
          settlementRail,
          isInternational: destCurrency !== "USD",
          customSpreadsBps: db.spreadOverridesBps,
        });

        const usdEqMoney = DecimalMoney.fromString(quote.sourceAmount);
        const senderBal = DecimalMoney.fromString(account.operatingBalanceUsd);
        if (usdEqMoney.greaterThan(senderBal)) {
          return NextResponse.json(
            {
              error: `Insufficient balance ($${senderBal.toFixed(2)} available). Deposit funds via Bank first.`,
            },
            { status: 400 }
          );
        }

        // Debit sender, credit recipient (net of spread if cross-currency)
        const nextSenderBal = senderBal.subtract(usdEqMoney);
        account.operatingBalanceUsd = nextSenderBal.toFixed(2);
        syncLegacyAtlasBalance(db, account);

        const spreadRevMoney = DecimalMoney.fromString(
          quote.spreadRevenueUsd || "0.00"
        );
        const recipientCreditUsd =
          destCurrency === "USD"
            ? usdEqMoney
            : usdEqMoney.subtract(spreadRevMoney);
        const recBal = DecimalMoney.fromString(recipientAcc.operatingBalanceUsd);
        recipientAcc.operatingBalanceUsd = recBal
          .add(recipientCreditUsd)
          .toFixed(2);
        syncLegacyAtlasBalance(db, recipientAcc);

        let xrplRecord = undefined;
        let executionClassification: ExecutionClassification =
          "COMPLETED_EXTERNAL_FIAT_SETTLEMENT";
        if (settlementRail === "XRPL_BRIDGE") {
          xrplRecord = buildXrplSettlementRecord({
            walletId: account.id,
            network: db.xrplNetworkMode,
            sourceAddress: account.wallet.classicAddress,
            destinationAddress: recipientAcc.wallet.classicAddress,
            xrpAmountDecimal: quote.bridgeXrpUnits || "1000.000000",
            deliveredCurrency: quote.destinationCurrency,
            deliveredValue: quote.destinationAmount,
            paymentReference: paymentRef,
            aircraftTailNumber: body.aircraftTailNumber || "N789AS",
            airportIcao: recipientAcc.homeAirportIcao,
          });
          executionClassification = xrplRecord.executionClassification;
        }

        const p2pPayment: PaymentRecord = {
          id: paymentId,
          paymentReference: paymentRef,
          companyId: db.company.id,
          ownerUserId: account.id,
          recipientUserId: recipientAcc.id,
          beneficiaryId: recipientAcc.id,
          beneficiaryName: `${recipientAcc.companyName} (${recipientAcc.payTag})`,
          beneficiaryCountry: "AeroSettle P2P Network",
          beneficiaryCategory: recipientAcc.aviationCategory,
          initiatorUserId: account.id,
          initiatorName: account.fullName,
          quoteId: quote.id,
          sourceCurrency: "USD",
          sourceAmount: quote.sourceAmount,
          destinationCurrency: quote.destinationCurrency,
          destinationAmount: quote.destinationAmount,
          usdEquivalent: quote.sourceAmount,
          exchangeRate: quote.appliedRate,
          totalFeeUsd: "0.00",
          settlementRail,
          status: "COMPLETED",
          executionClassification,
          purposeCode: "P2P_AVIATION_TRANSFER",
          aircraftTailNumber: body.aircraftTailNumber || "N789AS",
          airportIcao:
            String(body.airportIcao || recipientAcc.homeAirportIcao).toUpperCase(),
          memoText:
            body.memoText ||
            `P2P Transfer to ${recipientAcc.payTag} (${recipientAcc.homeAirportIcao})`,
          requiresDualApproval: false,
          requiredApprovalsCount: 1,
          approvals: [],
          xrplRecord,
          externalBankRef: `P2P-XRPL-${Date.now().toString().slice(-6)}`,
          settlementDurationSec: quote.estimatedTimeSec,
          submittedAt: nowIso,
          completedAt: nowIso,
          createdAt: nowIso,
        };
        db.payments.unshift(p2pPayment);

        const txRef = `TXN-AS-${paymentRef.replace("PAY-", "")}`;
        const senderTx: TransactionLedgerRecord = {
          id: `tx_${Date.now()}_s`,
          transactionReference: txRef,
          direction: "SENT",
          ownerUserId: account.id,
          counterpartyUserId: recipientAcc.id,
          customerPayTag: account.payTag,
          paymentId: p2pPayment.id,
          paymentReference: p2pPayment.paymentReference,
          companyId: db.company.id,
          beneficiaryId: recipientAcc.id,
          senderName: `${account.companyName} (${account.payTag})`,
          recipientName: `${recipientAcc.companyName} (${recipientAcc.payTag})`,
          recipientCountry: "AeroSettle P2P",
          recipientCategory: recipientAcc.aviationCategory,
          airportIcao: p2pPayment.airportIcao || recipientAcc.homeAirportIcao,
          aircraftTailNumber: p2pPayment.aircraftTailNumber,
          memoText: p2pPayment.memoText,
          sourceCurrency: "USD",
          sourceAmount: quote.sourceAmount,
          destinationCurrency: quote.destinationCurrency,
          destinationAmount: quote.destinationAmount,
          usdEquivalent: quote.sourceAmount,
          exchangeRate: quote.appliedRate,
          feeAmountUsd: "0.00",
          spreadBps: quote.corridorSpreadBps,
          spreadRevenueUsd: quote.spreadRevenueUsd || "0.00",
          settlementRail,
          status: "COMPLETED",
          executionClassification,
          settlementDurationSec: quote.estimatedTimeSec,
          externalBankRef: p2pPayment.externalBankRef,
          xrplTxHash: xrplRecord?.txHash ?? null,
          simulationTraceId: xrplRecord?.simulationTraceId ?? null,
          xrplRecord,
          createdAt: nowIso,
          settledAt: nowIso,
        };

        // Matching inbound receipt for recipient (0 spread revenue so Admin totals never double-count)
        const receiverTx: TransactionLedgerRecord = {
          ...senderTx,
          id: `tx_${Date.now()}_r`,
          transactionReference: `${txRef}-RCV`,
          direction: "RECEIVED",
          ownerUserId: recipientAcc.id,
          counterpartyUserId: account.id,
          customerPayTag: recipientAcc.payTag,
          spreadBps: 0,
          spreadRevenueUsd: "0.00",
        };

        db.transactions.unshift(senderTx);
        db.transactions.unshift(receiverTx);

        appendAuditLog(db, {
          action: "P2P_PAYMENT_COMPLETED",
          entityType: "PAYMENT",
          entityId: p2pPayment.id,
          summary: `${account.payTag} sent $${quote.sourceAmount} USD to ${recipientAcc.payTag} via ${settlementRail}.`,
          actor,
        });
        saveDatabase(db);

        const { spreadRevenueUsd: _sr, ...publicQuote } = quote;
        void _sr;
        return NextResponse.json({
          ok: true,
          payment: p2pPayment,
          quote: account.tenantType === "CUSTOMER" ? publicQuote : quote,
        });
      }

      // Supplier / Beneficiary Payment
      const beneficiary = db.beneficiaries.find(
        (b) =>
          b.id === body.beneficiaryId &&
          (!b.ownerUserId || b.ownerUserId === account.id)
      );
      if (!beneficiary) {
        return NextResponse.json(
          { error: "Beneficiary not found." },
          { status: 400 }
        );
      }

      if (beneficiary.sanctionsStatus === "BLOCKED") {
        return NextResponse.json(
          {
            error:
              "Compliance Block: Beneficiary failed sanctions screening and cannot receive disbursements.",
          },
          { status: 403 }
        );
      }

      const quote = generateModularPaymentQuote({
        sourceCurrency: body.sourceCurrency || "USD",
        destinationCurrency:
          body.destinationCurrency || beneficiary.defaultCurrency,
        sourceAmount: sourceAmountMoney.toFixed(2),
        settlementRail,
        isInternational: beneficiary.countryCode !== "US",
        customSpreadsBps: db.spreadOverridesBps,
      });

      if (!quote.corridorSupported) {
        return NextResponse.json(
          {
            error: `Corridor Not Supported on ${settlementRail}: ${quote.corridorNotes}`,
          },
          { status: 400 }
        );
      }

      const conv = convertCurrencyAmount(
        sourceAmountMoney.toFixed(2),
        quote.sourceCurrency,
        quote.destinationCurrency
      );

      const usdEqMoney = DecimalMoney.fromString(conv.usdEquivalent);
      const currentBal = DecimalMoney.fromString(account.operatingBalanceUsd);
      if (!body.saveAsDraft && usdEqMoney.greaterThan(currentBal)) {
        return NextResponse.json(
          {
            error: `Insufficient balance ($${currentBal.toFixed(2)} available). Deposit funds via Bank first.`,
          },
          { status: 400 }
        );
      }

      const thresholdMoney = DecimalMoney.fromString(
        db.company.dualControlThresholdUsd
      );
      const needsApproval =
        body.saveAsDraft !== true &&
        usdEqMoney.greaterThanOrEqual(thresholdMoney) &&
        !body.forceImmediateAuthorizedExecution;

      let status: PaymentRecord["status"] = "COMPLETED";
      let executionClassification: ExecutionClassification =
        "SIMULATED_PAYMENT";
      let xrplRecord = undefined;
      let externalBankRef: string | undefined = undefined;
      const settlementDurationSec: number | undefined = quote.estimatedTimeSec;

      if (body.saveAsDraft) {
        status = "DRAFT";
      } else if (needsApproval) {
        status = "AWAITING_APPROVAL";
      } else {
        status = "COMPLETED";
        account.operatingBalanceUsd = currentBal
          .subtract(usdEqMoney)
          .toFixed(2);
        syncLegacyAtlasBalance(db, account);

        if (settlementRail === "XRPL_BRIDGE") {
          xrplRecord = buildXrplSettlementRecord({
            walletId: account.id,
            network: db.xrplNetworkMode,
            sourceAddress: account.wallet.classicAddress,
            destinationAddress:
              beneficiary.xrplDestinationAddr ||
              "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh",
            destinationTag: beneficiary.xrplDestinationTag,
            xrpAmountDecimal: quote.bridgeXrpUnits || "1000.000000",
            deliveredCurrency: quote.destinationCurrency,
            deliveredValue: quote.destinationAmount,
            paymentReference: paymentRef,
            invoiceNumber: body.invoiceNumber,
            aircraftTailNumber: body.aircraftTailNumber,
            airportIcao: body.airportIcao || beneficiary.airportIcao,
          });
          executionClassification = xrplRecord.executionClassification;
          externalBankRef = `PARTNER-OFFRAMP-${Date.now().toString().slice(-6)}`;
        } else {
          executionClassification = "COMPLETED_EXTERNAL_FIAT_SETTLEMENT";
          externalBankRef = `${settlementRail}-REF-${Date.now().toString().slice(-6)}`;
        }
      }

      const newPayment: PaymentRecord = {
        id: paymentId,
        paymentReference: paymentRef,
        companyId: db.company.id,
        ownerUserId: account.id,
        beneficiaryId: beneficiary.id,
        beneficiaryName: beneficiary.tradingName,
        beneficiaryCountry: beneficiary.countryName,
        beneficiaryCategory: beneficiary.category,
        initiatorUserId: account.id,
        initiatorName: account.fullName,
        quoteId: quote.id,
        invoiceId: body.invoiceId || undefined,
        invoiceNumber: body.invoiceNumber || undefined,
        sourceCurrency: quote.sourceCurrency,
        sourceAmount: quote.sourceAmount,
        destinationCurrency: quote.destinationCurrency,
        destinationAmount: quote.destinationAmount,
        usdEquivalent: conv.usdEquivalent,
        exchangeRate: quote.appliedRate,
        totalFeeUsd: quote.totalFeeUsd,
        settlementRail,
        status,
        executionClassification,
        purposeCode: body.purposeCode || "AVIATION_SUPPLIER_SETTLEMENT",
        aircraftTailNumber: body.aircraftTailNumber || "N789AS",
        airportIcao: body.airportIcao || beneficiary.airportIcao,
        memoText:
          body.memoText ||
          `Settlement to ${beneficiary.tradingName} (${beneficiary.airportIcao})`,
        requiresDualApproval: usdEqMoney.greaterThanOrEqual(thresholdMoney),
        requiredApprovalsCount: 1,
        approvals:
          status === "COMPLETED"
            ? [
                {
                  id: `app_${Date.now()}`,
                  paymentId,
                  approverId: account.id,
                  approverName: account.fullName,
                  approverRole: actor.role,
                  decision: "APPROVED",
                  comment: "Authorized creation & settlement release.",
                  signature: `SIG-SHA256-${crypto
                    .createHash("sha256")
                    .update(paymentId)
                    .digest("hex")
                    .slice(0, 10)
                    .toUpperCase()}`,
                  decidedAt: nowIso,
                },
              ]
            : [],
        xrplRecord,
        externalBankRef,
        settlementDurationSec,
        submittedAt: status === "DRAFT" ? undefined : nowIso,
        completedAt: status === "COMPLETED" ? nowIso : undefined,
        createdAt: nowIso,
      };

      db.payments.unshift(newPayment);

      if (status === "COMPLETED") {
        if (body.invoiceId) {
          const inv = db.invoices.find((i) => i.id === body.invoiceId);
          if (inv) {
            inv.status = "PAID";
            inv.matchedPaymentId = newPayment.id;
          }
        }

        const txRecord: TransactionLedgerRecord = {
          id: `tx_${Date.now()}`,
          transactionReference: `TXN-AS-${paymentRef.replace("PAY-", "")}`,
          direction: "SENT",
          ownerUserId: account.id,
          customerPayTag: account.payTag,
          paymentId: newPayment.id,
          paymentReference: newPayment.paymentReference,
          companyId: db.company.id,
          beneficiaryId: beneficiary.id,
          senderName: account.companyName || account.fullName,
          recipientName: beneficiary.tradingName,
          recipientCountry: beneficiary.countryName,
          recipientCategory: beneficiary.category,
          airportIcao: newPayment.airportIcao || beneficiary.airportIcao,
          aircraftTailNumber: newPayment.aircraftTailNumber,
          invoiceNumber: newPayment.invoiceNumber,
          memoText: newPayment.memoText,
          sourceCurrency: newPayment.sourceCurrency,
          sourceAmount: newPayment.sourceAmount,
          destinationCurrency: newPayment.destinationCurrency,
          destinationAmount: newPayment.destinationAmount,
          usdEquivalent: newPayment.usdEquivalent,
          exchangeRate: newPayment.exchangeRate,
          feeAmountUsd: newPayment.totalFeeUsd,
          spreadBps: quote.corridorSpreadBps,
          spreadRevenueUsd: quote.spreadRevenueUsd || "0.00",
          settlementRail: newPayment.settlementRail,
          status: "COMPLETED",
          executionClassification: newPayment.executionClassification,
          settlementDurationSec: quote.estimatedTimeSec,
          externalBankRef: newPayment.externalBankRef,
          xrplTxHash: xrplRecord?.txHash ?? null,
          simulationTraceId: xrplRecord?.simulationTraceId ?? null,
          xrplRecord,
          createdAt: nowIso,
          settledAt: nowIso,
        };
        db.transactions.unshift(txRecord);
      }

      appendAuditLog(db, {
        action:
          status === "COMPLETED"
            ? "PAYMENT_CREATED_AND_SETTLED"
            : `PAYMENT_CREATED_${status}`,
        entityType: "PAYMENT",
        entityId: newPayment.id,
        summary: `${account.payTag} created ${paymentRef} (${quote.sourceCurrency} ${quote.sourceAmount} -> ${quote.destinationCurrency} ${quote.destinationAmount}) to ${beneficiary.tradingName} via ${settlementRail} [Status: ${status}].`,
        actor,
      });

      saveDatabase(db);
      const { spreadRevenueUsd: _sr, ...publicQuote } = quote;
      void _sr;
      return NextResponse.json({
        ok: true,
        payment: newPayment,
        quote: account.tenantType === "CUSTOMER" ? publicQuote : quote,
      });
    }

    if (action === "APPROVE_OR_REJECT_PAYMENT") {
      const payment = db.payments.find((p) => p.id === body.paymentId);
      if (!payment) {
        return NextResponse.json(
          { error: "Payment not found." },
          { status: 404 }
        );
      }
      if (
        account.tenantType !== "ADMIN" &&
        payment.ownerUserId !== account.id
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const decision = body.decision === "REJECTED" ? "REJECTED" : "APPROVED";
      const nowIso = new Date().toISOString();

      payment.approvals.push({
        id: `app_${Date.now()}`,
        paymentId: payment.id,
        approverId: account.id,
        approverName: account.fullName,
        approverRole: actor.role,
        decision,
        comment:
          body.comment ||
          (decision === "APPROVED"
            ? "Verification passed; settlement released."
            : "Cancelled by sender."),
        signature: `SIG-SHA256-${crypto
          .createHash("sha256")
          .update(`${payment.id}:${account.id}:${nowIso}`)
          .digest("hex")
          .slice(0, 10)
          .toUpperCase()}`,
        decidedAt: nowIso,
      });

      if (decision === "REJECTED") {
        payment.status = "CANCELLED";
      } else {
        const ownerAcc =
          db.accounts.find((a) => a.id === payment.ownerUserId) || account;
        const ownerBal = DecimalMoney.fromString(ownerAcc.operatingBalanceUsd);
        const usdEq = DecimalMoney.fromString(payment.usdEquivalent);
        if (usdEq.greaterThan(ownerBal)) {
          return NextResponse.json(
            { error: "Insufficient balance to settle this payment." },
            { status: 400 }
          );
        }
        ownerAcc.operatingBalanceUsd = ownerBal.subtract(usdEq).toFixed(2);
        syncLegacyAtlasBalance(db, ownerAcc);

        payment.status = "COMPLETED";
        payment.submittedAt = nowIso;
        payment.completedAt = nowIso;
        payment.settlementDurationSec = 14;

        const beneficiary = db.beneficiaries.find(
          (b) => b.id === payment.beneficiaryId
        );

        if (payment.settlementRail === "XRPL_BRIDGE") {
          const xrpUnits = usdEq.multiplyByRate((1 / 2.45).toFixed(8));
          const xrplRec = buildXrplSettlementRecord({
            walletId: ownerAcc.id,
            network: db.xrplNetworkMode,
            sourceAddress: ownerAcc.wallet.classicAddress,
            destinationAddress:
              beneficiary?.xrplDestinationAddr ||
              "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe",
            destinationTag: beneficiary?.xrplDestinationTag,
            xrpAmountDecimal: xrpUnits.toFixed(6),
            deliveredCurrency: payment.destinationCurrency,
            deliveredValue: payment.destinationAmount,
            paymentReference: payment.paymentReference,
            invoiceNumber: payment.invoiceNumber,
            aircraftTailNumber: payment.aircraftTailNumber,
            airportIcao: payment.airportIcao,
          });
          payment.xrplRecord = xrplRec;
          payment.executionClassification = xrplRec.executionClassification;
          payment.externalBankRef = `SEPA-INST-${Date.now().toString().slice(-6)}`;
        } else {
          payment.executionClassification =
            "COMPLETED_EXTERNAL_FIAT_SETTLEMENT";
          payment.externalBankRef = `WIRE-${Date.now().toString().slice(-6)}`;
        }

        if (payment.invoiceId) {
          const inv = db.invoices.find((i) => i.id === payment.invoiceId);
          if (inv) {
            inv.status = "PAID";
            inv.matchedPaymentId = payment.id;
          }
        }

        const spreadBps = getProfitableSpreadBps(
          payment.sourceCurrency,
          payment.destinationCurrency,
          true,
          db.spreadOverridesBps
        );
        const spreadRevenueUsd = usdEq.multiplyByBps(spreadBps).toFixed(2);

        const txRecord: TransactionLedgerRecord = {
          id: `tx_${Date.now()}`,
          transactionReference: `TXN-AS-${payment.paymentReference.replace("PAY-", "")}`,
          direction: "SENT",
          ownerUserId: ownerAcc.id,
          customerPayTag: ownerAcc.payTag,
          paymentId: payment.id,
          paymentReference: payment.paymentReference,
          companyId: db.company.id,
          beneficiaryId: payment.beneficiaryId,
          senderName: ownerAcc.companyName || ownerAcc.fullName,
          recipientName: payment.beneficiaryName,
          recipientCountry: payment.beneficiaryCountry,
          recipientCategory: payment.beneficiaryCategory,
          airportIcao: payment.airportIcao || "EDDF",
          aircraftTailNumber: payment.aircraftTailNumber,
          invoiceNumber: payment.invoiceNumber,
          memoText: payment.memoText,
          sourceCurrency: payment.sourceCurrency,
          sourceAmount: payment.sourceAmount,
          destinationCurrency: payment.destinationCurrency,
          destinationAmount: payment.destinationAmount,
          usdEquivalent: payment.usdEquivalent,
          exchangeRate: payment.exchangeRate,
          feeAmountUsd: payment.totalFeeUsd,
          spreadBps,
          spreadRevenueUsd,
          settlementRail: payment.settlementRail,
          status: "COMPLETED",
          executionClassification: payment.executionClassification,
          settlementDurationSec: 14,
          externalBankRef: payment.externalBankRef,
          xrplTxHash: payment.xrplRecord?.txHash ?? null,
          simulationTraceId: payment.xrplRecord?.simulationTraceId ?? null,
          xrplRecord: payment.xrplRecord,
          createdAt: nowIso,
          settledAt: nowIso,
        };
        db.transactions.unshift(txRecord);
      }

      appendAuditLog(db, {
        action: `PAYMENT_${decision}`,
        entityType: "PAYMENT",
        entityId: payment.id,
        summary: `${account.fullName} (${account.payTag}) ${decision} ${payment.paymentReference}.`,
        actor,
      });

      saveDatabase(db);
      return NextResponse.json({ ok: true, payment });
    }

    if (action === "CREATE_BENEFICIARY") {
      if (
        body.xrplDestinationAddr &&
        !isValidXrplClassicAddress(body.xrplDestinationAddr)
      ) {
        return NextResponse.json(
          {
            error:
              "Invalid XRPL classic address format (must start with 'r' and be 25-35 base58 characters).",
          },
          { status: 400 }
        );
      }

      const newBen: BeneficiaryRecord = {
        id: `ben_${Date.now()}`,
        companyId: db.company.id,
        ownerUserId: account.tenantType === "ADMIN" ? null : account.id,
        legalName: body.legalName,
        tradingName: body.tradingName || body.legalName,
        countryCode: body.countryCode || "BS",
        countryName: body.countryName || "Bahamas",
        city: body.city || "Nassau",
        airportIcao: (body.airportIcao || "MYNN").toUpperCase(),
        category: (body.category || "FUEL_SUPPLIER") as AviationCategory,
        defaultCurrency: body.defaultCurrency || "BSD",
        ibanOrAccount: body.ibanOrAccount || "BS0703300000123456789",
        swiftBic: (body.swiftBic || "EBILBSNSXXX").toUpperCase(),
        bankName: body.bankName || "International Aviation Bank",
        xrplDestinationAddr: body.xrplDestinationAddr || undefined,
        xrplDestinationTag: body.xrplDestinationTag
          ? Number(body.xrplDestinationTag)
          : undefined,
        supportedRails: body.supportedRails || ["XRPL_BRIDGE", "SWIFT_GPI"],
        contactName: body.contactName || "Aviation Treasury Desk",
        contactEmail: body.contactEmail || "billing@supplier.demo",
        contactPhone: body.contactPhone || "+1 555 0199",
        verificationStatus: "VERIFIED",
        sanctionsStatus: "CLEARED",
        lastScreenedAt: new Date().toISOString(),
        supplierProfile: {
          faaEasaCertNumber: body.faaEasaCertNumber || undefined,
          iataFuelCode: body.iataFuelCode || undefined,
          groundHandlingStations: [
            (body.airportIcao || "MYNN").toUpperCase(),
          ],
          paymentTermsDays: Number(body.paymentTermsDays || 30),
          preferredSettlementRail: "XRPL_BRIDGE",
          lifetimeVolumeUsd: "0.00",
          averageSettlementSec: 15,
          reliabilityScore: "99.50",
        },
        createdAt: new Date().toISOString(),
      };

      db.beneficiaries.unshift(newBen);
      appendAuditLog(db, {
        action: "SUPPLIER_BENEFICIARY_ADDED",
        entityType: "BENEFICIARY",
        entityId: newBen.id,
        summary: `${account.payTag} added aviation contact ${newBen.tradingName} (${newBen.airportIcao}, ${newBen.countryName}).`,
        actor,
      });
      saveDatabase(db);
      return NextResponse.json({ ok: true, beneficiary: newBen });
    }

    if (action === "CREATE_INVOICE") {
      if (account.tenantType !== "ADMIN") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const beneficiary = db.beneficiaries.find(
        (b) => b.id === body.beneficiaryId
      );
      if (!beneficiary) {
        return NextResponse.json(
          { error: "Supplier beneficiary not found." },
          { status: 400 }
        );
      }

      const rawItems = Array.isArray(body.lineItems) ? body.lineItems : [];
      let subtotal = DecimalMoney.zero();
      const computedLineItems: InvoiceLineItemRecord[] = rawItems.map(
        (
          item: {
            description: string;
            skuOrPartNum?: string;
            quantity: string | number;
            unit: string;
            unitPrice: string | number;
          },
          idx: number
        ) => {
          const unitPriceMoney = DecimalMoney.fromString(item.unitPrice || "0");
          const lineTotalMoney = unitPriceMoney.multiplyByQuantity(
            item.quantity || "1"
          );
          subtotal = subtotal.add(lineTotalMoney);
          return {
            id: `li_${Date.now()}_${idx}`,
            description: item.description || "Aviation Service Line Item",
            skuOrPartNum: item.skuOrPartNum || "AV-ITEM-01",
            quantity: String(item.quantity || "1"),
            unit: item.unit || "EA",
            unitPrice: unitPriceMoney.toFixed(6),
            lineTotal: lineTotalMoney.toFixed(2),
          };
        }
      );

      const taxRateBps = Number(body.taxRateBps || 0);
      const taxMoney = subtotal.multiplyByBps(taxRateBps);
      const totalMoney = subtotal.add(taxMoney);
      const currency = body.currency || beneficiary.defaultCurrency;
      const conv = convertCurrencyAmount(
        totalMoney.toFixed(2),
        currency,
        "USD"
      );

      const docName =
        body.documentFileName ||
        `${beneficiary.tradingName.replace(/\s+/g, "_")}_${body.invoiceNumber}.pdf`;
      const docHash = crypto
        .createHash("sha256")
        .update(`${body.invoiceNumber}:${totalMoney.toFixed(2)}:${docName}`)
        .digest("hex")
        .toUpperCase();

      const newInvoice: InvoiceRecord = {
        id: `inv_${Date.now()}`,
        companyId: db.company.id,
        beneficiaryId: beneficiary.id,
        beneficiaryName: beneficiary.tradingName,
        beneficiaryCategory: beneficiary.category,
        beneficiaryCountry: beneficiary.countryName,
        invoiceNumber:
          body.invoiceNumber ||
          `INV-${beneficiary.airportIcao}-${Math.floor(1000 + Math.random() * 9000)}`,
        direction: "PAYABLE",
        currency,
        subtotalAmount: subtotal.toFixed(2),
        taxAmount: taxMoney.toFixed(2),
        totalAmount: totalMoney.toFixed(2),
        usdEquivalent: conv.usdEquivalent,
        issueDate: body.issueDate || new Date().toISOString().slice(0, 10),
        dueDate:
          body.dueDate ||
          new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
        status: "OUTSTANDING",
        aircraftTailNumber: body.aircraftTailNumber || "N789AS",
        flightNumber: body.flightNumber || "AG-402",
        airportIcao: body.airportIcao || beneficiary.airportIcao,
        documentFileName: docName,
        documentHashSha256: docHash,
        notes: body.notes || "",
        lineItems: computedLineItems,
        createdAt: new Date().toISOString(),
      };

      db.invoices.unshift(newInvoice);
      appendAuditLog(db, {
        action: "INVOICE_CREATED",
        entityType: "INVOICE",
        entityId: newInvoice.id,
        summary: `Registered supplier invoice ${newInvoice.invoiceNumber}.`,
        actor,
      });
      saveDatabase(db);
      return NextResponse.json({ ok: true, invoice: newInvoice });
    }

    if (action === "CREATE_PAYMENT_REQUEST") {
      let payerName = String(body.payerName || "").trim();
      let payerUserId: string | undefined = body.payerUserId
        ? String(body.payerUserId)
        : undefined;

      if (payerUserId) {
        const payerAcc = db.accounts.find(
          (a) =>
            a.id === payerUserId &&
            a.tenantType === "CUSTOMER" &&
            a.status === "ACTIVE"
        );
        if (!payerAcc) {
          return NextResponse.json(
            { error: "Selected AeroSettle payer was not found." },
            { status: 404 }
          );
        }
        if (payerAcc.id === account.id) {
          return NextResponse.json(
            { error: "Cannot request payment from your own profile." },
            { status: 400 }
          );
        }
        payerName = `${payerAcc.companyName} (${payerAcc.payTag})`;
      } else if (payerName.startsWith("@")) {
        const matched = db.accounts.find(
          (a) =>
            a.payTag.toLowerCase() === payerName.toLowerCase() &&
            a.tenantType === "CUSTOMER" &&
            a.status === "ACTIVE"
        );
        if (matched && matched.id !== account.id) {
          payerUserId = matched.id;
          payerName = `${matched.companyName} (${matched.payTag})`;
        }
      }

      if (!payerName) {
        return NextResponse.json(
          { error: "Sender / payer name is required to send a request." },
          { status: 400 }
        );
      }

      const amountMoney = DecimalMoney.fromString(String(body.amount || "0"));
      if (!amountMoney.greaterThan(DecimalMoney.zero())) {
        return NextResponse.json(
          { error: "Requested amount must be greater than zero." },
          { status: 400 }
        );
      }

      const currency = String(body.currency || "USD").toUpperCase();
      const conv = convertCurrencyAmount(
        amountMoney.toFixed(2),
        currency,
        "USD"
      );

      const nowIso = new Date().toISOString();
      const reqRef = `REQ-2026-${Math.floor(4500 + Math.random() * 5400)}`;
      const requesterLabel = `${account.companyName || account.fullName} (${account.payTag})`;

      const newRequest: PaymentRequestRecord = {
        id: `req_${Date.now()}`,
        requestReference: reqRef,
        direction: payerUserId ? "INBOUND_TO_US" : "OUTBOUND_FROM_US",
        requesterUserId: account.id,
        payerUserId,
        requesterName: requesterLabel,
        payerName,
        airportIcao: String(
          body.airportIcao || account.homeAirportIcao || "KJFK"
        ).toUpperCase(),
        aircraftTailNumber: body.aircraftTailNumber || undefined,
        currency,
        amount: amountMoney.toFixed(2),
        usdEquivalent: conv.usdEquivalent,
        memoText:
          String(body.memoText || "").trim() ||
          `Payment request from ${requesterLabel}`,
        status: "PENDING_SENDER_APPROVAL",
        createdAt: nowIso,
      };

      if (!db.paymentRequests) db.paymentRequests = [];
      db.paymentRequests.unshift(newRequest);

      appendAuditLog(db, {
        action: "PAYMENT_REQUEST_SENT_AWAITING_SENDER",
        entityType: "PAYMENT",
        entityId: newRequest.id,
        summary: `${account.payTag} sent payment request ${reqRef} (${currency} ${amountMoney.toFixed(2)}) to ${payerName}.`,
        actor,
      });

      saveDatabase(db);
      return NextResponse.json({ ok: true, request: newRequest });
    }

    if (action === "APPROVE_OR_DECLINE_REQUEST") {
      const requestItem = (db.paymentRequests || []).find(
        (r) => r.id === body.requestId
      );
      if (!requestItem) {
        return NextResponse.json(
          { error: "Payment request not found." },
          { status: 404 }
        );
      }

      const isAuthorized =
        account.tenantType === "ADMIN" ||
        (requestItem.payerUserId
          ? requestItem.payerUserId === account.id
          : requestItem.requesterUserId === account.id);
      if (!isAuthorized) {
        return NextResponse.json(
          { error: "Forbidden: Only the designated sender can approve or decline this request." },
          { status: 403 }
        );
      }

      if (requestItem.status !== "PENDING_SENDER_APPROVAL") {
        return NextResponse.json(
          { error: "This payment request has already been processed." },
          { status: 400 }
        );
      }

      const decision = body.decision === "DECLINED" ? "DECLINED" : "APPROVED";
      const nowIso = new Date().toISOString();

      if (decision === "DECLINED") {
        requestItem.status = "DECLINED";
        requestItem.decidedAt = nowIso;
        appendAuditLog(db, {
          action: "PAYMENT_REQUEST_DECLINED_BY_SENDER",
          entityType: "PAYMENT",
          entityId: requestItem.id,
          summary: `${account.payTag} declined payment request ${requestItem.requestReference}.`,
          actor,
        });
        saveDatabase(db);
        return NextResponse.json({ ok: true, request: requestItem });
      }

      const quote = generateModularPaymentQuote({
        sourceCurrency: "USD",
        destinationCurrency: requestItem.currency,
        sourceAmount: requestItem.usdEquivalent,
        settlementRail: "XRPL_BRIDGE",
        isInternational:
          requestItem.currency !== "USD" ||
          requestItem.airportIcao.startsWith("MY") ||
          !requestItem.airportIcao.startsWith("K"),
        customSpreadsBps: db.spreadOverridesBps,
      });

      const amt = DecimalMoney.fromString(requestItem.usdEquivalent);
      const isPayerPaying =
        Boolean(requestItem.payerUserId) ||
        requestItem.direction === "INBOUND_TO_US";

      if (isPayerPaying) {
        const curBal = DecimalMoney.fromString(account.operatingBalanceUsd);
        if (amt.greaterThan(curBal)) {
          return NextResponse.json(
            { error: "Insufficient balance to approve this payment request." },
            { status: 400 }
          );
        }
        account.operatingBalanceUsd = curBal.subtract(amt).toFixed(2);
        syncLegacyAtlasBalance(db, account);
      }

      const requesterAcc = requestItem.requesterUserId
        ? db.accounts.find((a) => a.id === requestItem.requesterUserId)
        : undefined;

      if (requesterAcc && requesterAcc.id !== account.id) {
        const reqBal = DecimalMoney.fromString(requesterAcc.operatingBalanceUsd);
        requesterAcc.operatingBalanceUsd = reqBal.add(amt).toFixed(2);
        syncLegacyAtlasBalance(db, requesterAcc);
      } else if (!isPayerPaying) {
        const curBal = DecimalMoney.fromString(account.operatingBalanceUsd);
        account.operatingBalanceUsd = curBal.add(amt).toFixed(2);
        syncLegacyAtlasBalance(db, account);
      }

      const txRef = `TXN-AS-${requestItem.requestReference.replace("REQ-", "")}`;
      const payerTx: TransactionLedgerRecord = {
        id: `tx_req_${Date.now()}`,
        transactionReference: txRef,
        direction: isPayerPaying ? "SENT" : "RECEIVED",
        ownerUserId: account.id,
        counterpartyUserId: requesterAcc?.id,
        customerPayTag: account.payTag,
        paymentId: `pay_req_${Date.now()}`,
        paymentReference: requestItem.requestReference,
        companyId: db.company.id,
        beneficiaryId: requesterAcc?.id || "payment_request",
        senderName: requestItem.payerName,
        recipientName: requestItem.requesterName,
        recipientCountry: "Western Hemisphere",
        recipientCategory: "FUEL_SUPPLIER",
        airportIcao: requestItem.airportIcao,
        aircraftTailNumber: requestItem.aircraftTailNumber,
        memoText: requestItem.memoText,
        sourceCurrency: "USD",
        sourceAmount: requestItem.usdEquivalent,
        destinationCurrency: requestItem.currency,
        destinationAmount: quote.destinationAmount,
        usdEquivalent: requestItem.usdEquivalent,
        exchangeRate: quote.appliedRate,
        feeAmountUsd: "0.00",
        spreadBps: quote.corridorSpreadBps,
        spreadRevenueUsd: quote.spreadRevenueUsd || "0.00",
        settlementRail: "XRPL_BRIDGE",
        status: "COMPLETED",
        executionClassification: "SIMULATED_PAYMENT",
        settlementDurationSec: quote.estimatedTimeSec,
        externalBankRef: `XRPL-REQ-${Date.now().toString().slice(-6)}`,
        xrplTxHash: null,
        simulationTraceId: `SIM-XRPL-REQ-${Date.now().toString().slice(-6)}`,
        createdAt: nowIso,
        settledAt: nowIso,
      };

      db.transactions.unshift(payerTx);

      if (requesterAcc && requesterAcc.id !== account.id) {
        const requesterTx: TransactionLedgerRecord = {
          ...payerTx,
          id: `tx_req_${Date.now()}_rcv`,
          transactionReference: `${txRef}-RCV`,
          direction: "RECEIVED",
          ownerUserId: requesterAcc.id,
          counterpartyUserId: account.id,
          customerPayTag: requesterAcc.payTag,
          spreadBps: 0,
          spreadRevenueUsd: "0.00",
        };
        db.transactions.unshift(requesterTx);
      }

      requestItem.status = "APPROVED_AND_PAID";
      requestItem.decidedAt = nowIso;
      requestItem.matchedTransactionId = payerTx.id;

      appendAuditLog(db, {
        action: "PAYMENT_REQUEST_APPROVED_BY_SENDER",
        entityType: "PAYMENT",
        entityId: requestItem.id,
        summary: `${account.payTag} approved ${requestItem.requestReference} ($${requestItem.usdEquivalent} USD).`,
        actor,
      });

      saveDatabase(db);
      const { spreadRevenueUsd: _sr, spreadBps: _sb, ...publicTx } = payerTx;
      void _sr;
      void _sb;
      return NextResponse.json({
        ok: true,
        request: requestItem,
        transaction: account.tenantType === "CUSTOMER" ? publicTx : payerTx,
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
          err instanceof Error ? err.message : "Internal server error occurred.",
      },
      { status: 500 }
    );
  }
}
