"use client";

import React, { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { TransactionLedgerRecord } from "@/types/aerosettle";
import { formatAdminUsd } from "./types";

interface GlobalLedgerTabProps {
  transactions: TransactionLedgerRecord[];
  onInspectTransaction: (tx: TransactionLedgerRecord) => void;
}

export function GlobalLedgerTab({
  transactions,
  onInspectTransaction,
}: GlobalLedgerTabProps) {
  const [search, setSearch] = useState("");

  const filteredLedger = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return transactions;
    return transactions.filter(
      (t) =>
        t.transactionReference.toLowerCase().includes(q) ||
        t.senderName.toLowerCase().includes(q) ||
        t.recipientName.toLowerCase().includes(q) ||
        (t.customerPayTag || "").toLowerCase().includes(q) ||
        t.destinationCurrency.toLowerCase().includes(q)
    );
  }, [transactions, search]);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search global ledger by ref, customer @paytag, recipient, currency..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-xs"
          />
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                <th className="py-3 px-4">Reference & Date</th>
                <th className="py-3 px-4">Tenant / Sender → Recipient</th>
                <th className="py-3 px-4 text-right">Volume (USD)</th>
                <th className="py-3 px-4 text-right">Spread</th>
                <th className="py-3 px-4 text-right">Spread Profit</th>
                <th className="py-3 px-4 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredLedger.map((tx) => (
                <tr key={tx.id} className="hover:bg-slate-50">
                  <td className="py-3.5 px-4">
                    <div className="font-mono font-bold text-slate-900">
                      {tx.transactionReference}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {new Date(tx.createdAt).toLocaleString()}
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="font-semibold text-slate-900">
                      {tx.senderName} → {tx.recipientName}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {tx.customerPayTag || "N/A"} • {tx.sourceCurrency} →{" "}
                      {tx.destinationCurrency} • {tx.settlementRail}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900">
                    ${formatAdminUsd(tx.usdEquivalent)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-slate-600">
                    {tx.spreadBps ?? 0} bps
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono font-bold text-emerald-700">
                    +${formatAdminUsd(tx.spreadRevenueUsd || "0.00")}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onInspectTransaction(tx)}
                      className="px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-100 font-semibold text-slate-700"
                    >
                      Inspect
                    </button>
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
