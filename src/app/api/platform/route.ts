import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { DecimalMoney } from "@/lib/decimal";
import {
  appendAuditLog,
  checkActiveUserPermission,
  createInitialSeedDatabase,
  loadDatabase,
  saveDatabase,
} from "@/db/store";
import {
  AVIATION_SETTLEMENT_CORRIDORS,
  convertCurrencyAmount,
  generateModularPaymentQuote,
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
  PaymentCorridorSpec,
  PaymentRecord,
  PaymentRequestRecord,
  SettlementRail,
  TransactionLedgerRecord,
  XrplNetworkMode,
} from "@/types/aerosettle";

export async function GET() {
  const db = loadDatabase();
  const activeUser =
    db.users.find((u) => u.id === db.activeUserId) || db.users[0];
  const activePermissions =
    db.rolePermissions.find((rp) => rp.role === activeUser.role) ||
    db.rolePermissions[0];

  // Compute Executive KPIs using precise DecimalMoney arithmetic
  let totalVolumeUsd = DecimalMoney.zero();
  let completedCount = 0;
  let pendingCount = 0;
  let totalSettlementSec = 0;

  for (const p of db.payments) {
    if (p.status === "COMPLETED") {
      totalVolumeUsd = totalVolumeUsd.add(
        DecimalMoney.fromString(p.usdEquivalent)
      );
      completedCount++;
      totalSettlementSec += p.settlementDurationSec || 15;
    } else if (
      p.status === "AWAITING_APPROVAL" ||
      p.status === "PENDING_SETTLEMENT" ||
      p.status === "PROCESSING"
    ) {
      pendingCount++;
    }
  }

  let totalTreasuryUsd = DecimalMoney.zero();
  for (const acc of db.treasuryAccounts) {
    totalTreasuryUsd = totalTreasuryUsd.add(
      DecimalMoney.fromString(acc.usdEquivalent)
    );
  }

  let outstandingPayablesUsd = DecimalMoney.zero();
  for (const inv of db.invoices) {
    if (inv.status !== "PAID") {
      outstandingPayablesUsd = outstandingPayablesUsd.add(
        DecimalMoney.fromString(inv.usdEquivalent)
      );
    }
  }

  const avgSettlementSec =
    completedCount > 0 ? Math.round(totalSettlementSec / completedCount) : 15;

  let totalReceivedUsd = DecimalMoney.zero();
  let totalSpreadRevenueUsd = DecimalMoney.zero();
  for (const tx of db.transactions) {
    if (tx.direction === "RECEIVED" && tx.status === "COMPLETED") {
      totalReceivedUsd = totalReceivedUsd.add(
        DecimalMoney.fromString(tx.usdEquivalent)
      );
    }
    if (tx.spreadRevenueUsd && tx.status === "COMPLETED") {
      totalSpreadRevenueUsd = totalSpreadRevenueUsd.add(
        DecimalMoney.fromString(tx.spreadRevenueUsd)
      );
    }
  }

  return NextResponse.json({
    ...db,
    activeUser,
    activePermissions,
    corridors: AVIATION_SETTLEMENT_CORRIDORS,
    fxRates: USD_FX_RATES,
    kpis: {
      totalVolumeUsd: totalVolumeUsd.toFixed(2),
      totalPaymentsSentUsd: totalVolumeUsd.toFixed(2),
      totalPaymentsReceivedUsd: totalReceivedUsd.toFixed(2),
      totalSpreadRevenueUsd: totalSpreadRevenueUsd.toFixed(2),
      completedPaymentsCount: completedCount,
      pendingPaymentsCount: pendingCount,
      averageSettlementSec: avgSettlementSec,
      totalTreasuryUsd: totalTreasuryUsd.toFixed(2),
      outstandingPayablesUsd: outstandingPayablesUsd.toFixed(2),
    },
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action } = body;
    let db = loadDatabase();

    if (action === "RESET_DEMO_DATA") {
      db = createInitialSeedDatabase();
      saveDatabase(db);
      return NextResponse.json({ ok: true, message: "Demo database reset." });
    }

    if (action === "SWITCH_ROLE_USER") {
      const targetUser = db.users.find((u) => u.id === body.userId);
      if (!targetUser) {
        return NextResponse.json(
          { error: "Selected user not found." },
          { status: 400 }
        );
      }
      db.activeUserId = targetUser.id;
      appendAuditLog(db, {
        action: "AUTH_SESSION_ROLE_SWITCHED",
        entityType: "AUTH",
        entityId: targetUser.id,
        summary: `Switched active authenticated session to ${targetUser.fullName} (${targetUser.role}).`,
      });
      saveDatabase(db);
      return NextResponse.json({ ok: true, activeUser: targetUser });
    }

    if (action === "SWITCH_XRPL_NETWORK") {
      const mode = body.networkMode as XrplNetworkMode;
      db.xrplNetworkMode = mode;
      appendAuditLog(db, {
        action: "XRPL_NETWORK_MODE_CHANGED",
        entityType: "WALLET",
        entityId: db.wallets[0]?.id || "wal_xrpl",
        summary: `Switched XRPL service layer network target to ${mode}.`,
      });
      saveDatabase(db);
      return NextResponse.json({ ok: true, xrplNetworkMode: mode });
    }

    if (action === "CREATE_QUOTE") {
      const quote = generateModularPaymentQuote({
        sourceCurrency: body.sourceCurrency || "USD",
        destinationCurrency: body.destinationCurrency || "AED",
        sourceAmount: String(body.sourceAmount || "10000"),
        settlementRail: (body.settlementRail || "XRPL_BRIDGE") as SettlementRail,
      });
      return NextResponse.json({ ok: true, quote });
    }

    if (action === "CREATE_PAYMENT") {
      const perm = checkActiveUserPermission(db, "canCreatePayment");
      if (!perm.allowed) {
        return NextResponse.json(
          {
            error: `Access Denied: Role '${perm.user.role}' does not have permission to initiate payments.`,
          },
          { status: 403 }
        );
      }

      const beneficiary = db.beneficiaries.find(
        (b) => b.id === body.beneficiaryId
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

      const sourceAmountMoney = DecimalMoney.fromString(body.sourceAmount || "0");
      if (!sourceAmountMoney.greaterThan(DecimalMoney.zero())) {
        return NextResponse.json(
          { error: "Payment amount must be greater than zero." },
          { status: 400 }
        );
      }

      const settlementRail = (body.settlementRail ||
        "XRPL_BRIDGE") as SettlementRail;
      const quote = generateModularPaymentQuote({
        sourceCurrency: body.sourceCurrency || "USD",
        destinationCurrency:
          body.destinationCurrency || beneficiary.defaultCurrency,
        sourceAmount: sourceAmountMoney.toFixed(2),
        settlementRail,
        isInternational: beneficiary.countryCode !== "US",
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
      const thresholdMoney = DecimalMoney.fromString(
        db.company.dualControlThresholdUsd
      );
      const needsApproval =
        body.saveAsDraft !== true &&
        (usdEqMoney.greaterThanOrEqual(thresholdMoney) ||
          beneficiary.verificationStatus !== "VERIFIED" ||
          !perm.rolePerm.canApprovePayment);

      const paymentRef = `PAY-2026-${Math.floor(90500 + Math.random() * 8999)}`;
      const paymentId = `pay_${Date.now()}`;
      const nowIso = new Date().toISOString();

      let status: PaymentRecord["status"] = "COMPLETED";
      let executionClassification: ExecutionClassification =
        "SIMULATED_PAYMENT";
      let xrplRecord = undefined;
      let externalBankRef: string | undefined = undefined;
      let settlementDurationSec: number | undefined = quote.estimatedTimeSec;

      if (body.saveAsDraft) {
        status = "DRAFT";
      } else if (needsApproval && !body.forceImmediateAuthorizedExecution) {
        status = "AWAITING_APPROVAL";
      } else {
        status = "COMPLETED";
        if (settlementRail === "XRPL_BRIDGE") {
          xrplRecord = buildXrplSettlementRecord({
            walletId: db.wallets[0].id,
            network: db.xrplNetworkMode,
            sourceAddress: db.wallets[0].classicAddress,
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
        beneficiaryId: beneficiary.id,
        beneficiaryName: beneficiary.tradingName,
        beneficiaryCountry: beneficiary.countryName,
        beneficiaryCategory: beneficiary.category,
        initiatorUserId: perm.user.id,
        initiatorName: perm.user.fullName,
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
        requiredApprovalsCount: usdEqMoney.greaterThanOrEqual(thresholdMoney)
          ? 1
          : 1,
        approvals:
          status === "COMPLETED"
            ? [
                {
                  id: `app_${Date.now()}`,
                  paymentId,
                  approverId: perm.user.id,
                  approverName: perm.user.fullName,
                  approverRole: perm.user.role,
                  decision: "APPROVED",
                  comment: "Authorized executive creation & release.",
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
        // Reconcile linked invoice if provided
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
          paymentId: newPayment.id,
          paymentReference: newPayment.paymentReference,
          companyId: db.company.id,
          beneficiaryId: beneficiary.id,
          senderName: db.company.legalName,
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
        summary: `Created ${paymentRef} (${quote.sourceCurrency} ${quote.sourceAmount} -> ${quote.destinationCurrency} ${quote.destinationAmount}) to ${beneficiary.tradingName} via ${settlementRail} [Status: ${status}].`,
      });

      saveDatabase(db);
      return NextResponse.json({ ok: true, payment: newPayment, quote });
    }

    if (action === "APPROVE_OR_REJECT_PAYMENT") {
      const perm = checkActiveUserPermission(db, "canApprovePayment");
      if (!perm.allowed) {
        return NextResponse.json(
          {
            error: `Access Denied: Role '${perm.user.role}' cannot approve or reject queued payments.`,
          },
          { status: 403 }
        );
      }

      const payment = db.payments.find((p) => p.id === body.paymentId);
      if (!payment) {
        return NextResponse.json(
          { error: "Payment not found." },
          { status: 404 }
        );
      }

      const decision = body.decision === "REJECTED" ? "REJECTED" : "APPROVED";
      const nowIso = new Date().toISOString();

      payment.approvals.push({
        id: `app_${Date.now()}`,
        paymentId: payment.id,
        approverId: perm.user.id,
        approverName: perm.user.fullName,
        approverRole: perm.user.role,
        decision,
        comment:
          body.comment ||
          (decision === "APPROVED"
            ? "Dual-control verification passed; settlement released."
            : "Cancelled by approver."),
        signature: `SIG-SHA256-${crypto
          .createHash("sha256")
          .update(`${payment.id}:${perm.user.id}:${nowIso}`)
          .digest("hex")
          .slice(0, 10)
          .toUpperCase()}`,
        decidedAt: nowIso,
      });

      if (decision === "REJECTED") {
        payment.status = "CANCELLED";
      } else {
        payment.status = "COMPLETED";
        payment.submittedAt = nowIso;
        payment.completedAt = nowIso;
        payment.settlementDurationSec = 14;

        const beneficiary = db.beneficiaries.find(
          (b) => b.id === payment.beneficiaryId
        );

        if (payment.settlementRail === "XRPL_BRIDGE") {
          const xrpUnits = DecimalMoney.fromString(
            payment.usdEquivalent
          ).multiplyByRate((1 / 2.45).toFixed(8));
          const xrplRec = buildXrplSettlementRecord({
            walletId: db.wallets[0].id,
            network: db.xrplNetworkMode,
            sourceAddress: db.wallets[0].classicAddress,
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

        const txRecord: TransactionLedgerRecord = {
          id: `tx_${Date.now()}`,
          transactionReference: `TXN-AS-${payment.paymentReference.replace("PAY-", "")}`,
          direction: "SENT",
          paymentId: payment.id,
          paymentReference: payment.paymentReference,
          companyId: db.company.id,
          beneficiaryId: payment.beneficiaryId,
          senderName: db.company.legalName,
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
        summary: `${perm.user.fullName} (${perm.user.role}) ${decision} ${payment.paymentReference} (${payment.destinationCurrency} ${payment.destinationAmount} to ${payment.beneficiaryName}).`,
      });

      saveDatabase(db);
      return NextResponse.json({ ok: true, payment });
    }

    if (action === "COMPLETE_PENDING_SETTLEMENT") {
      const payment = db.payments.find((p) => p.id === body.paymentId);
      if (!payment) {
        return NextResponse.json(
          { error: "Payment not found." },
          { status: 404 }
        );
      }
      const nowIso = new Date().toISOString();
      payment.status = "COMPLETED";
      payment.completedAt = nowIso;
      payment.settlementDurationSec = 26;
      payment.externalBankRef = `PIX-BACEN-${Date.now().toString().slice(-6)}`;
      payment.executionClassification = "SIMULATED_PAYMENT";

      if (payment.invoiceId) {
        const inv = db.invoices.find((i) => i.id === payment.invoiceId);
        if (inv) {
          inv.status = "PAID";
          inv.matchedPaymentId = payment.id;
        }
      }

      const existingTx = db.transactions.find(
        (t) => t.paymentId === payment.id
      );
      if (existingTx) {
        existingTx.status = "COMPLETED";
        existingTx.settledAt = nowIso;
        existingTx.externalBankRef = payment.externalBankRef;
      }

      appendAuditLog(db, {
        action: "PENDING_SETTLEMENT_CONFIRMED",
        entityType: "PAYMENT",
        entityId: payment.id,
        summary: `Partner off-ramp confirmation received for ${payment.paymentReference} (${payment.externalBankRef}). Reconciled invoice ${payment.invoiceNumber || "N/A"}.`,
      });

      saveDatabase(db);
      return NextResponse.json({ ok: true, payment });
    }

    if (action === "CREATE_BENEFICIARY") {
      const perm = checkActiveUserPermission(db, "canManageSuppliers");
      if (!perm.allowed) {
        return NextResponse.json(
          {
            error: `Access Denied: Role '${perm.user.role}' cannot add or modify supplier records.`,
          },
          { status: 403 }
        );
      }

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
        legalName: body.legalName,
        tradingName: body.tradingName || body.legalName,
        countryCode: body.countryCode || "AE",
        countryName: body.countryName || "United Arab Emirates",
        city: body.city || "Dubai",
        airportIcao: (body.airportIcao || "OMDB").toUpperCase(),
        category: (body.category || "FUEL_SUPPLIER") as AviationCategory,
        defaultCurrency: body.defaultCurrency || "AED",
        ibanOrAccount: body.ibanOrAccount || "AE0703300000123456789",
        swiftBic: (body.swiftBic || "EBILAEADXXX").toUpperCase(),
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
            (body.airportIcao || "OMDB").toUpperCase(),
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
        summary: `Added verified aviation beneficiary ${newBen.tradingName} (${newBen.airportIcao}, ${newBen.countryName}) with OFAC/EU sanctions clearance.`,
      });
      saveDatabase(db);
      return NextResponse.json({ ok: true, beneficiary: newBen });
    }

    if (action === "CREATE_INVOICE") {
      const perm = checkActiveUserPermission(db, "canCreateInvoice");
      if (!perm.allowed) {
        return NextResponse.json(
          {
            error: `Access Denied: Role '${perm.user.role}' cannot create or upload invoices.`,
          },
          { status: 403 }
        );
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
        (item: {
          description: string;
          skuOrPartNum?: string;
          quantity: string | number;
          unit: string;
          unitPrice: string | number;
        }, idx: number) => {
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
        summary: `Registered supplier invoice ${newInvoice.invoiceNumber} (${newInvoice.currency} ${newInvoice.totalAmount}) from ${beneficiary.tradingName}.`,
      });
      saveDatabase(db);
      return NextResponse.json({ ok: true, invoice: newInvoice });
    }

    if (action === "UPDATE_COMPANY_SETTINGS") {
      const perm = checkActiveUserPermission(db, "canManageUsers");
      if (!perm.allowed) {
        return NextResponse.json(
          {
            error: `Access Denied: Only Administrators can modify company governance settings.`,
          },
          { status: 403 }
        );
      }

      if (body.legalName) db.company.legalName = body.legalName;
      if (body.primaryHubAirport)
        db.company.primaryHubAirport = body.primaryHubAirport.toUpperCase();
      if (body.dualControlThresholdUsd) {
        db.company.dualControlThresholdUsd = DecimalMoney.fromString(
          body.dualControlThresholdUsd
        ).toFixed(2);
      }
      if (typeof body.requireDualApprovalOnXrpl === "boolean") {
        db.company.requireDualApprovalOnXrpl = body.requireDualApprovalOnXrpl;
      }

      appendAuditLog(db, {
        action: "COMPANY_GOVERNANCE_UPDATED",
        entityType: "SETTINGS",
        entityId: db.company.id,
        summary: `Updated company profile & approval governance (Dual-Control Threshold: $${db.company.dualControlThresholdUsd} USD).`,
      });
      saveDatabase(db);
      return NextResponse.json({ ok: true, company: db.company });
    }

    if (action === "RECEIVE_PAYMENT") {
      const senderName = String(body.senderName || "").trim();
      if (!senderName) {
        return NextResponse.json(
          { error: "Sender company or partner name is required." },
          { status: 400 }
        );
      }

      const amountMoney = DecimalMoney.fromString(String(body.amount || "0"));
      if (!amountMoney.greaterThan(DecimalMoney.zero())) {
        return NextResponse.json(
          { error: "Amount must be greater than zero." },
          { status: 400 }
        );
      }

      const sourceCurrency = String(body.currency || "USD").toUpperCase();
      const destinationCurrency = "USD";
      const conv = convertCurrencyAmount(
        amountMoney.toFixed(2),
        sourceCurrency,
        destinationCurrency
      );

      const settlementRail = (body.settlementRail ||
        "XRPL_BRIDGE") as SettlementRail;
      const nowIso = new Date().toISOString();
      const rcvRef = `RCV-2026-${Math.floor(88200 + Math.random() * 9999)}`;
      const txId = `tx_in_${Date.now()}`;

      let xrplRecord = undefined;
      let executionClassification: ExecutionClassification =
        "COMPLETED_EXTERNAL_FIAT_SETTLEMENT";
      if (settlementRail === "XRPL_BRIDGE") {
        const xrpUnits = DecimalMoney.fromString(
          conv.usdEquivalent
        ).multiplyByRate((1 / 2.45).toFixed(8));
        xrplRecord = buildXrplSettlementRecord({
          walletId: db.wallets[0].id,
          network: db.xrplNetworkMode,
          sourceAddress: "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe",
          destinationAddress: db.wallets[0].classicAddress,
          xrpAmountDecimal: xrpUnits.toFixed(6),
          deliveredCurrency: destinationCurrency,
          deliveredValue: conv.convertedAmount,
          paymentReference: rcvRef,
          invoiceNumber: body.invoiceNumber || undefined,
          aircraftTailNumber: body.aircraftTailNumber || undefined,
          airportIcao: (body.airportIcao || db.company.primaryHubAirport).toUpperCase(),
        });
        executionClassification = xrplRecord.executionClassification;
      }

      const txRecord: TransactionLedgerRecord = {
        id: txId,
        transactionReference: `TXN-AS-${rcvRef.replace("RCV-", "")}`,
        direction: "RECEIVED",
        paymentId: `pay_in_${Date.now()}`,
        paymentReference: rcvRef,
        companyId: db.company.id,
        beneficiaryId: body.beneficiaryId || "external_sender",
        senderName,
        recipientName: db.company.legalName,
        recipientCountry: "United States",
        recipientCategory: (body.senderCategory ||
          "COMMERCIAL_AIRLINE") as AviationCategory,
        airportIcao: (
          body.airportIcao || db.company.primaryHubAirport
        ).toUpperCase(),
        aircraftTailNumber: body.aircraftTailNumber || undefined,
        invoiceNumber: body.invoiceNumber || undefined,
        memoText:
          body.memoText ||
          `Inbound aviation payment received from ${senderName}`,
        sourceCurrency,
        sourceAmount: amountMoney.toFixed(2),
        destinationCurrency,
        destinationAmount: conv.convertedAmount,
        usdEquivalent: conv.usdEquivalent,
        exchangeRate: conv.midRate,
        feeAmountUsd: "0.00",
        settlementRail,
        status: "COMPLETED",
        executionClassification,
        settlementDurationSec: settlementRail === "XRPL_BRIDGE" ? 8 : 15,
        externalBankRef: `INBOUND-${Date.now().toString().slice(-6)}`,
        xrplTxHash: xrplRecord?.txHash ?? null,
        simulationTraceId: xrplRecord?.simulationTraceId ?? null,
        xrplRecord,
        createdAt: nowIso,
        settledAt: nowIso,
      };

      db.transactions.unshift(txRecord);

      // Credit primary USD operating account balance
      const usdAcc = db.treasuryAccounts.find((a) => a.currency === "USD");
      if (usdAcc) {
        const nextBal = DecimalMoney.fromString(usdAcc.availableBalance).add(
          DecimalMoney.fromString(conv.usdEquivalent)
        );
        usdAcc.availableBalance = nextBal.toFixed(2);
        usdAcc.usdEquivalent = nextBal.toFixed(2);
        usdAcc.lastSyncedAt = nowIso;
      }

      appendAuditLog(db, {
        action: "INBOUND_PAYMENT_RECEIVED",
        entityType: "PAYMENT",
        entityId: txRecord.id,
        summary: `Received ${sourceCurrency} ${amountMoney.toFixed(2)} ($${conv.usdEquivalent} USD) from ${senderName} [${txRecord.transactionReference}].`,
      });

      saveDatabase(db);
      return NextResponse.json({ ok: true, transaction: txRecord });
    }

    if (action === "CREATE_PAYMENT_REQUEST") {
      const payerName = String(body.payerName || "").trim();
      const requesterName = String(
        body.requesterName || db.company.legalName
      ).trim();
      const direction: PaymentRequestRecord["direction"] =
        body.direction === "INBOUND_TO_US"
          ? "INBOUND_TO_US"
          : "OUTBOUND_FROM_US";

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
      const newRequest: PaymentRequestRecord = {
        id: `req_${Date.now()}`,
        requestReference: reqRef,
        direction,
        requesterName,
        payerName,
        airportIcao: String(
          body.airportIcao || db.company.primaryHubAirport || "KJFK"
        ).toUpperCase(),
        aircraftTailNumber: body.aircraftTailNumber || undefined,
        currency,
        amount: amountMoney.toFixed(2),
        usdEquivalent: conv.usdEquivalent,
        memoText:
          String(body.memoText || "").trim() ||
          `Payment request from ${requesterName}`,
        status: "PENDING_SENDER_APPROVAL",
        createdAt: nowIso,
      };

      if (!db.paymentRequests) db.paymentRequests = [];
      db.paymentRequests.unshift(newRequest);

      appendAuditLog(db, {
        action: "PAYMENT_REQUEST_SENT_AWAITING_SENDER",
        entityType: "PAYMENT",
        entityId: newRequest.id,
        summary: `Receiver ${requesterName} sent ${reqRef} (${currency} ${amountMoney.toFixed(2)}) to sender ${payerName}. Awaiting sender approval.`,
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
      if (requestItem.status !== "PENDING_SENDER_APPROVAL") {
        return NextResponse.json(
          { error: "This payment request has already been processed." },
          { status: 400 }
        );
      }

      const decision =
        body.decision === "DECLINED" ? "DECLINED" : "APPROVED";
      const nowIso = new Date().toISOString();

      if (decision === "DECLINED") {
        requestItem.status = "DECLINED";
        requestItem.decidedAt = nowIso;
        appendAuditLog(db, {
          action: "PAYMENT_REQUEST_DECLINED_BY_SENDER",
          entityType: "PAYMENT",
          entityId: requestItem.id,
          summary: `Sender ${requestItem.payerName} declined payment request ${requestItem.requestReference}.`,
        });
        saveDatabase(db);
        return NextResponse.json({ ok: true, request: requestItem });
      }

      // Sender approved! Settle with $0 transfer fee + profitable international FX spread
      const isInboundToUs = requestItem.direction === "INBOUND_TO_US";
      const quote = generateModularPaymentQuote({
        sourceCurrency: "USD",
        destinationCurrency: requestItem.currency,
        sourceAmount: requestItem.usdEquivalent,
        settlementRail: "XRPL_BRIDGE",
        isInternational:
          requestItem.currency !== "USD" ||
          requestItem.airportIcao.startsWith("MY") ||
          !requestItem.airportIcao.startsWith("K"),
      });

      const usdAcc = db.treasuryAccounts.find((a) => a.currency === "USD");
      if (usdAcc && isInboundToUs) {
        const curBal = DecimalMoney.fromString(usdAcc.availableBalance);
        const amt = DecimalMoney.fromString(requestItem.usdEquivalent);
        if (amt.greaterThan(curBal)) {
          return NextResponse.json(
            { error: "Insufficient balance to approve this payment request." },
            { status: 400 }
          );
        }
        const nextBal = curBal.subtract(amt);
        usdAcc.availableBalance = nextBal.toFixed(2);
        usdAcc.usdEquivalent = nextBal.toFixed(2);
        usdAcc.lastSyncedAt = nowIso;
      } else if (usdAcc && !isInboundToUs) {
        const curBal = DecimalMoney.fromString(usdAcc.availableBalance);
        const amt = DecimalMoney.fromString(requestItem.usdEquivalent);
        const nextBal = curBal.add(amt);
        usdAcc.availableBalance = nextBal.toFixed(2);
        usdAcc.usdEquivalent = nextBal.toFixed(2);
        usdAcc.lastSyncedAt = nowIso;
      }

      const txRef = `TXN-AS-${requestItem.requestReference.replace("REQ-", "")}`;
      const txRecord: TransactionLedgerRecord = {
        id: `tx_req_${Date.now()}`,
        transactionReference: txRef,
        direction: isInboundToUs ? "SENT" : "RECEIVED",
        paymentId: `pay_req_${Date.now()}`,
        paymentReference: requestItem.requestReference,
        companyId: db.company.id,
        beneficiaryId: "payment_request",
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

      db.transactions.unshift(txRecord);
      requestItem.status = "APPROVED_AND_PAID";
      requestItem.decidedAt = nowIso;
      requestItem.matchedTransactionId = txRecord.id;

      appendAuditLog(db, {
        action: "PAYMENT_REQUEST_APPROVED_BY_SENDER",
        entityType: "PAYMENT",
        entityId: requestItem.id,
        summary: `Sender ${requestItem.payerName} approved ${requestItem.requestReference} ($${requestItem.usdEquivalent} USD, $0 fee, spread ${quote.corridorSpreadBps} bps / $${quote.spreadRevenueUsd}).`,
      });

      saveDatabase(db);
      return NextResponse.json({
        ok: true,
        request: requestItem,
        transaction: txRecord,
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
