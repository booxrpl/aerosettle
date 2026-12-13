import {
  AviationCategory,
  BeneficiaryRecord,
  CompanyRecord,
  PaymentRecord,
  PaymentRequestRecord,
  PublicTenantAccountRecord,
  TransactionLedgerRecord,
  VerificationStatus,
} from "@/types/aerosettle";

export type AppTab =
  | "home"
  | "send"
  | "receive"
  | "bank"
  | "receipts"
  | "profile";

export interface PeerProfile {
  id: string;
  fullName: string;
  companyName: string;
  payTag: string;
  homeAirportIcao: string;
  aviationCategory: AviationCategory;
  defaultCurrency: string;
  classicAddress: string;
  kybStatus: VerificationStatus;
}

export interface PlatformState {
  isDemoEnvironment: boolean;
  currentUser: PublicTenantAccountRecord;
  company: CompanyRecord;
  beneficiaries: BeneficiaryRecord[];
  peerProfiles: PeerProfile[];
  payments: PaymentRecord[];
  paymentRequests?: PaymentRequestRecord[];
  transactions: TransactionLedgerRecord[];
  treasuryAccounts?: Array<{
    id: string;
    currency: string;
    availableBalance: string;
  }>;
  wallets: Array<{
    id: string;
    label: string;
    classicAddress: string;
    publicKey?: string;
    algorithm?: string;
  }>;
  fxRates: Record<string, string>;
  effectiveRates?: Record<string, string>;
  kpis: {
    totalVolumeUsd: string;
    totalPaymentsSentUsd: string;
    totalPaymentsReceivedUsd: string;
    completedPaymentsCount: number;
    pendingPaymentsCount: number;
    averageSettlementSec: number;
    totalTreasuryUsd: string;
    operatingBalanceUsd: string;
  };
}

export type RecipientSelection =
  | { kind: "PEER"; peer: PeerProfile }
  | { kind: "SUPPLIER"; supplier: BeneficiaryRecord };

export const AVATAR_COLORS = [
  "bg-violet-100 text-violet-700",
  "bg-sky-100 text-sky-700",
  "bg-emerald-100 text-emerald-700",
  "bg-amber-100 text-amber-700",
  "bg-rose-100 text-rose-700",
  "bg-indigo-100 text-indigo-700",
];

export function getInitials(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export function formatUsd(val: string | number): string {
  const num = Number(val || 0);
  return num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatShortDate(iso?: string): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}
