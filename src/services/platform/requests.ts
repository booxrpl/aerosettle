import {
  AeroSettleDatabaseState,
  appendAuditLog,
  saveDatabase,
} from "@/db/store";
import { DecimalMoney } from "@/lib/decimal";
import {
  convertCurrencyAmount,
  generateModularPaymentQuote,
} from "@/services/payment-rails";
import {
  actorFromAccount,
  sanitizeTransactionForCustomer,
  ServiceResult,
  syncLegacyAtlasBalance,
} from "@/services/platform/helpers";
import {
  PaymentRequestRecord,
  TenantAccountRecord,
  TransactionLedgerRecord,
} from "@/types/aerosettle";

export function handleCreatePaymentRequest(
  db: AeroSettleDatabaseState,
  account: TenantAccountRecord,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: Record<string, any>
): ServiceResult {
  const actor = actorFromAccount(account);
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
      return {
        status: 404,
        payload: { error: "Selected AeroSettle payer was not found." },
      };
    }
    if (payerAcc.id === account.id) {
      return {
        status: 400,
        payload: { error: "Cannot request payment from your own profile." },
      };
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
    return {
      status: 400,
      payload: { error: "Sender / payer name is required to send a request." },
    };
  }

  const amountMoney = DecimalMoney.fromString(String(body.amount || "0"));
  if (!amountMoney.greaterThan(DecimalMoney.zero())) {
    return {
      status: 400,
      payload: { error: "Requested amount must be greater than zero." },
    };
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
  return { status: 200, payload: { ok: true, request: newRequest } };
}

export function handleApproveOrDeclineRequest(
  db: AeroSettleDatabaseState,
  account: TenantAccountRecord,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: Record<string, any>
): ServiceResult {
  const actor = actorFromAccount(account);
  const requestItem = (db.paymentRequests || []).find(
    (r) => r.id === body.requestId
  );
  if (!requestItem) {
    return { status: 404, payload: { error: "Payment request not found." } };
  }

  const isAuthorized =
    account.tenantType === "ADMIN" ||
    (requestItem.payerUserId
      ? requestItem.payerUserId === account.id
      : requestItem.requesterUserId === account.id);
  if (!isAuthorized) {
    return {
      status: 403,
      payload: {
        error:
          "Forbidden: Only the designated sender can approve or decline this request.",
      },
    };
  }

  if (requestItem.status !== "PENDING_SENDER_APPROVAL") {
    return {
      status: 400,
      payload: { error: "This payment request has already been processed." },
    };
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
    return { status: 200, payload: { ok: true, request: requestItem } };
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
      return {
        status: 400,
        payload: {
          error: "Insufficient balance to approve this payment request.",
        },
      };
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
  return {
    status: 200,
    payload: {
      ok: true,
      request: requestItem,
      transaction:
        account.tenantType === "CUSTOMER"
          ? sanitizeTransactionForCustomer(payerTx)
          : payerTx,
    },
  };
}
