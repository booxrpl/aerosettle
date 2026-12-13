import { AeroSettleDatabaseState } from "@/db/store";
import { toPublicAccount } from "@/lib/auth";
import { DecimalMoney } from "@/lib/decimal";
import {
  AVIATION_SETTLEMENT_CORRIDORS,
  USD_FX_RATES,
} from "@/services/payment-rails";
import {
  buildEffectiveRates,
  sanitizeTransactionForCustomer,
} from "@/services/platform/helpers";
import { TenantAccountRecord } from "@/types/aerosettle";

export function buildPlatformStateResponse(
  db: AeroSettleDatabaseState,
  account: TenantAccountRecord
) {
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

  const scopedTransactions = isAdmin
    ? scopedTransactionsRaw
    : scopedTransactionsRaw.map(sanitizeTransactionForCustomer);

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

  return {
    isDemoEnvironment: db.isDemoEnvironment,
    xrplNetworkMode: db.xrplNetworkMode,
    currentUser: toPublicAccount(account),
    company: {
      ...db.company,
      legalName: account.companyName || account.fullName,
      primaryHubAirport:
        account.homeAirportIcao || db.company.primaryHubAirport,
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
  };
}
