import {
  AeroSettleDatabaseState,
  appendAuditLog,
  saveDatabase,
} from "@/db/store";
import { isValidXrplClassicAddress } from "@/services/xrpl-service";
import { actorFromAccount, ServiceResult } from "@/services/platform/helpers";
import {
  AviationCategory,
  BeneficiaryRecord,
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
