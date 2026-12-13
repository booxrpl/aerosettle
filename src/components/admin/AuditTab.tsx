"use client";

import React from "react";
import { RefreshCw } from "lucide-react";
import { AuditLogRecord } from "@/types/aerosettle";

interface AuditTabProps {
  auditLogs: AuditLogRecord[];
  busy: boolean;
  onResetDemoData: () => void;
}

export function AuditTab({
  auditLogs,
  busy,
  onResetDemoData,
}: AuditTabProps) {
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Immutable SHA-256 Hash-Chained Audit Trail
          </h2>
          <p className="text-xs text-slate-500">
            {auditLogs.length} cryptographically chained security & settlement
            events.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onResetDemoData}
          className="px-3.5 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Reset Demo Data
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Event</th>
                <th className="py-3 px-4">Summary</th>
                <th className="py-3 px-4">Digest</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="font-semibold text-slate-900">
                      {log.actorName}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {log.actorRole}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono font-semibold text-blue-700 whitespace-nowrap">
                    {log.action}
                  </td>
                  <td className="py-3 px-4 text-slate-700 max-w-md">
                    {log.summary}
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                    {log.integrityHash}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
