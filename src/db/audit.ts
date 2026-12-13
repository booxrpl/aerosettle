import crypto from "crypto";
import type { AeroSettleDatabaseState } from "@/db/store";
import { AuditLogRecord, UserRole } from "@/types/aerosettle";

export function computeAuditHash(
  prevHash: string,
  action: string,
  entityId: string,
  summary: string
): string {
  return crypto
    .createHash("sha256")
    .update(`${prevHash}|${action}|${entityId}|${summary}`)
    .digest("hex")
    .slice(0, 32)
    .toUpperCase();
}

export function appendAuditLog(
  state: AeroSettleDatabaseState,
  params: {
    action: string;
    entityType: AuditLogRecord["entityType"];
    entityId: string;
    summary: string;
    metadata?: Record<string, unknown>;
    actor?: { id: string; fullName: string; role: UserRole };
  }
): AuditLogRecord {
  const fallbackAccount =
    state.accounts.find((a) => a.tenantType === "ADMIN") ||
    state.accounts[0];
  const activeUser = params.actor || {
    id: fallbackAccount?.id || "system",
    fullName: fallbackAccount?.fullName || "AeroSettle System",
    role: (fallbackAccount?.tenantType === "ADMIN"
      ? "ADMINISTRATOR"
      : "FINANCE_OPERATOR") as UserRole,
  };
  const prevHash =
    state.auditLogs[0]?.integrityHash ||
    "GENESIS_AEROSETTLE_AUDIT_CHAIN_0000000000";
  const integrityHash = computeAuditHash(
    prevHash,
    params.action,
    params.entityId,
    params.summary
  );

  const entry: AuditLogRecord = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    companyId: state.company.id,
    actorUserId: activeUser.id,
    actorName: activeUser.fullName,
    actorRole: activeUser.role,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    ipAddress: "198.51.100.42",
    summary: params.summary,
    metadataJson: JSON.stringify({
      previousChainHash: prevHash,
      ...(params.metadata || {}),
    }),
    integrityHash,
    createdAt: new Date().toISOString(),
  };

  state.auditLogs.unshift(entry);
  return entry;
}
