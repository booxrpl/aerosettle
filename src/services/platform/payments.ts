import crypto from "crypto";
import {
  AeroSettleDatabaseState,
  appendAuditLog,
  saveDatabase,
} from "@/db/store";
import { DecimalMoney } from "@/lib/decimal";
import {
  convertCurrencyAmount,
  generateModularPaymentQuote,
  getProfitableSpreadBps,
} from "@/services/payment-rails";
import { buildXrplSettlementRecord } from "@/services/xrpl-service";
import {
  actorFromAccount,
  sanitizeQuoteForCustomer,
  ServiceResult,
  syncLegacyAtlasBalance,
} from "@/services/platform/helpers";
import {
  ExecutionClassification,
  PaymentRecord,
  SettlementRail,
  TenantAccountRecord,
  TransactionLedgerRecord,
} from "@/types/aerosettle";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function handleCreatePayment(
  db: AeroSettleDatabaseState,
  account: TenantAccountRecord,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: Record<string, any>
): ServiceResult {
  const actor = actorFromAccount(account);
  const sourceAmountMoney = DecimalMoney.fromString(
    String(body.sourceAmount || "0")
  );
  if (!sourceAmountMoney.greaterThan(DecimalMoney.zero())) {
    return {
      status: 400,
      payload: { error: "Payment amount must be greater than zero." },
    };
  }

  const settlementRail = (body.settlementRail ||
    "XRPL_BRIDGE") as SettlementRail;
  const nowIso = new Date().toISOString();
  const paymentRef = `PAY-2026-${Math.floor(90500 + Math.random() * 8999)}`;
  const paymentId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

  if (body.recipientUserId) {
    return executeP2pPayment({
      db,
      account,
      body,
      sourceAmountMoney,
      settlementRail,
      nowIso,
      paymentRef,
      paymentId,
    });
  }

  const beneficiary = db.beneficiaries.find(
    (b) =>
      b.id === body.beneficiaryId &&
      (!b.ownerUserId || b.ownerUserId === account.id)
  );
  if (!beneficiary) {
    return { status: 400, payload: { error: "Beneficiary not found." } };
  }

  if (beneficiary.sanctionsStatus === "BLOCKED") {
    return {
      status: 403,
      payload: {
        error:
          "Compliance Block: Beneficiary failed sanctions screening and cannot receive disbursements.",
      },
    };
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
    return {
      status: 400,
      payload: {
        error: `Corridor Not Supported on ${settlementRail}: ${quote.corridorNotes}`,
      },
    };
  }

  const conv = convertCurrencyAmount(
    sourceAmountMoney.toFixed(2),
    quote.sourceCurrency,
    quote.destinationCurrency
  );

  const usdEqMoney = DecimalMoney.fromString(conv.usdEquivalent);
  const currentBal = DecimalMoney.fromString(account.operatingBalanceUsd);
  if (!body.saveAsDraft && usdEqMoney.greaterThan(currentBal)) {
    return {
      status: 400,
      payload: {
        error: `Insufficient balance ($${currentBal.toFixed(2)} available). Deposit funds via Bank first.`,
      },
    };
  }

  const thresholdMoney = DecimalMoney.fromString(
    db.company.dualControlThresholdUsd
  );
  const needsApproval =
    body.saveAsDraft !== true &&
    usdEqMoney.greaterThanOrEqual(thresholdMoney) &&
    !body.forceImmediateAuthorizedExecution;

  let status: PaymentRecord["status"] = "COMPLETED";
  let executionClassification: ExecutionClassification = "SIMULATED_PAYMENT";
  let xrplRecord = undefined;
  let externalBankRef: string | undefined = undefined;
  const settlementDurationSec: number | undefined = quote.estimatedTimeSec;

  if (body.saveAsDraft) {
    status = "DRAFT";
  } else if (needsApproval) {
    status = "AWAITING_APPROVAL";
  } else {
    status = "COMPLETED";
    account.operatingBalanceUsd = currentBal.subtract(usdEqMoney).toFixed(2);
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
  return {
    status: 200,
    payload: {
      ok: true,
      payment: newPayment,
      quote:
        account.tenantType === "CUSTOMER"
          ? sanitizeQuoteForCustomer(quote)
          : quote,
    },
  };
}

function executeP2pPayment(params: {
  db: AeroSettleDatabaseState;
  account: TenantAccountRecord;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: Record<string, any>;
  sourceAmountMoney: DecimalMoney;
  settlementRail: SettlementRail;
  nowIso: string;
  paymentRef: string;
  paymentId: string;
}): ServiceResult {
  const {
    db,
    account,
    body,
    sourceAmountMoney,
    settlementRail,
    nowIso,
    paymentRef,
    paymentId,
  } = params;
  const actor = actorFromAccount(account);

  const recipientAcc = db.accounts.find(
    (a) =>
      a.id === body.recipientUserId &&
      a.tenantType === "CUSTOMER" &&
      a.status === "ACTIVE"
  );
  if (!recipientAcc) {
    return {
      status: 404,
      payload: { error: "Recipient AeroSettle profile not found." },
    };
  }
  if (recipientAcc.id === account.id) {
    return {
      status: 400,
      payload: { error: "Cannot send a P2P transfer to your own profile." },
    };
  }

  const destCurrency = String(
    body.destinationCurrency || recipientAcc.defaultCurrency || "USD"
  ).toUpperCase();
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
    return {
      status: 400,
      payload: {
        error: `Insufficient balance ($${senderBal.toFixed(2)} available). Deposit funds via Bank first.`,
      },
    };
  }

  account.operatingBalanceUsd = senderBal.subtract(usdEqMoney).toFixed(2);
  syncLegacyAtlasBalance(db, account);

  const spreadRevMoney = DecimalMoney.fromString(
    quote.spreadRevenueUsd || "0.00"
  );
  const recipientCreditUsd =
    destCurrency === "USD" ? usdEqMoney : usdEqMoney.subtract(spreadRevMoney);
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
    airportIcao: String(
      body.airportIcao || recipientAcc.homeAirportIcao
    ).toUpperCase(),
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

  return {
    status: 200,
    payload: {
      ok: true,
      payment: p2pPayment,
      quote:
        account.tenantType === "CUSTOMER"
          ? sanitizeQuoteForCustomer(quote)
          : quote,
    },
  };
}

export function handleApproveOrRejectPayment(
  db: AeroSettleDatabaseState,
  account: TenantAccountRecord,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: Record<string, any>
): ServiceResult {
  const actor = actorFromAccount(account);
  const payment = db.payments.find((p) => p.id === body.paymentId);
  if (!payment) {
    return { status: 404, payload: { error: "Payment not found." } };
  }
  if (account.tenantType !== "ADMIN" && payment.ownerUserId !== account.id) {
    return { status: 403, payload: { error: "Forbidden" } };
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
      return {
        status: 400,
        payload: { error: "Insufficient balance to settle this payment." },
      };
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
      payment.executionClassification = "COMPLETED_EXTERNAL_FIAT_SETTLEMENT";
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
  return { status: 200, payload: { ok: true, payment } };
}
