import crypto from "crypto";
import {
  AeroSettleDatabaseState,
  appendAuditLog,
  saveDatabase,
} from "@/db/store";
import { DecimalMoney } from "@/lib/decimal";
import { convertCurrencyAmount } from "@/services/payment-rails";
import { isValidXrplClassicAddress } from "@/services/xrpl-service";
import { actorFromAccount, ServiceResult } from "@/services/platform/helpers";
import {
  AviationCategory,
  BeneficiaryRecord,
  InvoiceLineItemRecord,
  InvoiceRecord,
  TenantAccountRecord,
} from "@/types/aerosettle";

export function handleCreateBeneficiary(
  db: AeroSettleDatabaseState,
  account: TenantAccountRecord,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: Record<string, any>
): ServiceResult {
  const actor = actorFromAccount(account);
  if (
    body.xrplDestinationAddr &&
    !isValidXrplClassicAddress(body.xrplDestinationAddr)
  ) {
    return {
      status: 400,
      payload: {
        error:
          "Invalid XRPL classic address format (must start with 'r' and be 25-35 base58 characters).",
      },
    };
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
    airportIcao: String(body.airportIcao || "MYNN").toUpperCase(),
    category: (body.category || "FUEL_SUPPLIER") as AviationCategory,
    defaultCurrency: body.defaultCurrency || "BSD",
    ibanOrAccount: body.ibanOrAccount || "BS0703300000123456789",
    swiftBic: String(body.swiftBic || "EBILBSNSXXX").toUpperCase(),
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
        String(body.airportIcao || "MYNN").toUpperCase(),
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
  return { status: 200, payload: { ok: true, beneficiary: newBen } };
}

export function handleCreateInvoice(
  db: AeroSettleDatabaseState,
  account: TenantAccountRecord,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: Record<string, any>
): ServiceResult {
  if (account.tenantType !== "ADMIN") {
    return { status: 403, payload: { error: "Forbidden" } };
  }

  const actor = actorFromAccount(account);
  const beneficiary = db.beneficiaries.find(
    (b) => b.id === body.beneficiaryId
  );
  if (!beneficiary) {
    return {
      status: 400,
      payload: { error: "Supplier beneficiary not found." },
    };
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
  const conv = convertCurrencyAmount(totalMoney.toFixed(2), currency, "USD");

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
  return { status: 200, payload: { ok: true, invoice: newInvoice } };
}
