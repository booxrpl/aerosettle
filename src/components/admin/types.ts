import {
  AuditLogRecord,
  PublicTenantAccountRecord,
  TransactionLedgerRecord,
  VerificationStatus,
  XrplNetworkMode,
} from "@/types/aerosettle";

export type AdminSectionId =
  | "analytics"
  | "spreads"
  | "customers"
  | "ledger"
  | "audit";

export interface AdminDashboardPayload {
  xrplNetworkMode: XrplNetworkMode;
  summary: {
    totalSpreadProfitUsd: string;
    totalSettledVolumeUsd: string;
    weightedAvgSpreadBps: number;
    totalTransactionsCount: number;
    totalCustomersCount: number;
    activeCustomersCount: number;
    verifiedKybCount: number;
    totalCustomerBalancesUsd: string;
    totalPlatformWalletsCount: number;
  };
  profitByCorridor: Array<{
    currency: string;
    txCount: number;
    volumeUsd: string;
    spreadProfitUsd: string;
    effectiveSpreadBps: number;
    defaultSpreadBps: number;
    sharePct: number;
  }>;
  profitByCustomer: Array<{
    accountId: string;
    fullName: string;
    companyName: string;
    payTag: string;
    email: string;
    classicAddress: string;
    operatingBalanceUsd: string;
    kybStatus: VerificationStatus;
    status: "ACTIVE" | "SUSPENDED";
    txCount: number;
    volumeUsd: string;
    spreadProfitUsd: string;
  }>;
  spreadConfig: Array<{
    currency: string;
    defaultBps: number;
    currentBps: number;
    isOverridden: boolean;
  }>;
  accounts: PublicTenantAccountRecord[];
  transactions: TransactionLedgerRecord[];
  auditLogs: AuditLogRecord[];
}

export function formatAdminUsd(val: string | number): string {
  return Number(val || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
