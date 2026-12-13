import { AeroSettleDatabaseState } from "@/db/store";
import {
  getProfitableSpreadBps,
  USD_FX_RATES,
} from "@/services/payment-rails";
import {
  CurrencyExchangeQuoteRecord,
  TenantAccountRecord,
  TransactionLedgerRecord,
  UserRole,
} from "@/types/aerosettle";

export interface ServiceResult<T = Record<string, unknown>> {
  status: number;
  payload: T;
}

export function actorFromAccount(account: TenantAccountRecord): {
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

export function syncLegacyAtlasBalance(
  db: AeroSettleDatabaseState,
  account: TenantAccountRecord
): void {
  if (account.id === "acc_cust_atlas_01" && db.treasuryAccounts?.[0]) {
    db.treasuryAccounts[0].availableBalance = account.operatingBalanceUsd;
    db.treasuryAccounts[0].usdEquivalent = account.operatingBalanceUsd;
    db.treasuryAccounts[0].lastSyncedAt = new Date().toISOString();
  }
}

export function buildEffectiveRates(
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

export function sanitizeTransactionForCustomer(
  tx: TransactionLedgerRecord
): Omit<TransactionLedgerRecord, "spreadRevenueUsd" | "spreadBps"> {
  const { spreadRevenueUsd: _sr, spreadBps: _sb, ...rest } = tx;
  void _sr;
  void _sb;
  return rest;
}

export function sanitizeQuoteForCustomer(
  quote: CurrencyExchangeQuoteRecord
): Omit<CurrencyExchangeQuoteRecord, "spreadRevenueUsd"> {
  const { spreadRevenueUsd: _sr, ...rest } = quote;
  void _sr;
  return rest;
}
