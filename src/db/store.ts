import fs from "fs";
import path from "path";
import os from "os";
import { DecimalMoney } from "@/lib/decimal";
import { appendAuditLog } from "@/db/audit";
import {
  createInitialSeedDatabase,
  createSeedTenantAccounts,
} from "@/db/seed";
import {
  AuditLogRecord,
  BeneficiaryRecord,
  CompanyRecord,
  InvoiceRecord,
  NotificationRecord,
  PaymentRecord,
  PaymentRequestRecord,
  RolePermissionRecord,
  TenantAccountRecord,
  TransactionLedgerRecord,
  TreasuryAccountRecord,
  UserRecord,
  WalletReferenceRecord,
  XrplNetworkMode,
} from "@/types/aerosettle";
import { getProfitableSpreadBps } from "@/services/payment-rails";

export { appendAuditLog, createInitialSeedDatabase };

export interface AeroSettleDatabaseState {
  isDemoEnvironment: boolean;
  activeUserId: string;
  xrplNetworkMode: XrplNetworkMode;
  company: CompanyRecord;
  accounts: TenantAccountRecord[];
  spreadOverridesBps: Record<string, number>;
  users: UserRecord[];
  rolePermissions: RolePermissionRecord[];
  beneficiaries: BeneficiaryRecord[];
  invoices: InvoiceRecord[];
  payments: PaymentRecord[];
  transactions: TransactionLedgerRecord[];
  treasuryAccounts: TreasuryAccountRecord[];
  wallets: WalletReferenceRecord[];
  auditLogs: AuditLogRecord[];
  notifications: NotificationRecord[];
  paymentRequests: PaymentRequestRecord[];
}

export interface DatabaseStorageAdapter {
  read(): AeroSettleDatabaseState | null;
  write(state: AeroSettleDatabaseState): void;
}

const DATA_DIR = path.join(process.cwd(), "data");
const DB_FILE_PATH = path.join(DATA_DIR, "aerosettle-db.json");
const TMP_DB_PATH = path.join(os.tmpdir(), "aerosettle-db.json");

declare global {
  // eslint-disable-next-line no-var
  var __aerosettle_db: AeroSettleDatabaseState | undefined;
}

class JsonFileStorageAdapter implements DatabaseStorageAdapter {
  read(): AeroSettleDatabaseState | null {
    for (const candidate of [DB_FILE_PATH, TMP_DB_PATH]) {
      try {
        if (fs.existsSync(candidate)) {
          const raw = fs.readFileSync(candidate, "utf8");
          return JSON.parse(raw) as AeroSettleDatabaseState;
        }
      } catch {
        // Try next persistence fallback
      }
    }
    return null;
  }

  write(state: AeroSettleDatabaseState): void {
    const jsonStr = JSON.stringify(state, null, 2);
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(DB_FILE_PATH, jsonStr, "utf8");
      return;
    } catch {
      // Fall back to /tmp on read-only serverless runtimes (e.g., Vercel)
    }
    try {
      fs.writeFileSync(TMP_DB_PATH, jsonStr, "utf8");
    } catch {
      // In-memory cache remains current
    }
  }
}

const storageAdapter: DatabaseStorageAdapter = new JsonFileStorageAdapter();

function migrateDatabaseState(
  state: AeroSettleDatabaseState
): AeroSettleDatabaseState {
  let mutated = false;
  if (!state.paymentRequests) {
    state.paymentRequests = [];
    mutated = true;
  }
  if (!state.spreadOverridesBps) {
    state.spreadOverridesBps = {};
    mutated = true;
  }
  if (!state.accounts || state.accounts.length === 0) {
    const atlasBalance =
      state.treasuryAccounts?.[0]?.availableBalance || "7240000.00";
    state.accounts = createSeedTenantAccounts(
      state.xrplNetworkMode || "SIMULATION_SANDBOX",
      atlasBalance
    );
    mutated = true;
  }
  for (const p of state.payments || []) {
    if (!p.ownerUserId) {
      p.ownerUserId = "acc_cust_atlas_01";
      mutated = true;
    }
  }
  for (const tx of state.transactions || []) {
    if (!tx.ownerUserId) {
      tx.ownerUserId = "acc_cust_atlas_01";
      tx.customerPayTag = tx.customerPayTag || "@atlasglobal";
      mutated = true;
    }
    if (
      tx.status === "COMPLETED" &&
      tx.direction !== "RECEIVED" &&
      tx.spreadRevenueUsd === undefined &&
      tx.sourceCurrency !== tx.destinationCurrency
    ) {
      const bps = getProfitableSpreadBps(
        tx.sourceCurrency,
        tx.destinationCurrency,
        true
      );
      tx.spreadBps = bps;
      tx.spreadRevenueUsd = DecimalMoney.fromString(tx.usdEquivalent)
        .multiplyByBps(bps)
        .toFixed(2);
      mutated = true;
    }
  }
  for (const req of state.paymentRequests || []) {
    if (!req.payerUserId && !req.requesterUserId) {
      req.payerUserId = "acc_cust_atlas_01";
      mutated = true;
    }
  }
  if (mutated) {
    saveDatabase(state);
  }
  return state;
}

export function loadDatabase(): AeroSettleDatabaseState {
  if (globalThis.__aerosettle_db) {
    return migrateDatabaseState(globalThis.__aerosettle_db);
  }

  const persisted = storageAdapter.read();
  if (persisted) {
    const migrated = migrateDatabaseState(persisted);
    globalThis.__aerosettle_db = migrated;
    return migrated;
  }

  const initial = createInitialSeedDatabase();
  globalThis.__aerosettle_db = initial;
  saveDatabase(initial);
  return initial;
}

export function saveDatabase(state: AeroSettleDatabaseState): void {
  globalThis.__aerosettle_db = state;
  storageAdapter.write(state);
}

export function checkActiveUserPermission(
  state: AeroSettleDatabaseState,
  permissionKey: keyof Omit<
    RolePermissionRecord,
    "role" | "label" | "description" | "maxSingleApprovalUsd"
  >
): { allowed: boolean; user: UserRecord; rolePerm: RolePermissionRecord } {
  const user =
    state.users.find((u) => u.id === state.activeUserId) || state.users[0];
  const rolePerm =
    state.rolePermissions.find((rp) => rp.role === user.role) ||
    state.rolePermissions[0];
  return {
    allowed: Boolean(rolePerm[permissionKey]),
    user,
    rolePerm,
  };
}
