"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  Download,
  Search,
} from "lucide-react";
import { formatDecimalCurrency } from "@/lib/decimal";
import { TransactionLedgerRecord } from "@/types/aerosettle";
import { formatShortDate, formatUsd } from "./types";

interface CustomerReceiptsViewProps {
  transactions: TransactionLedgerRecord[];
  companyLegalName: string;
  payTag: string;
  onInspectReceipt: (tx: TransactionLedgerRecord) => void;
}

export function CustomerReceiptsView({
  transactions,
  companyLegalName,
  payTag,
  onInspectReceipt,
}: CustomerReceiptsViewProps) {
  const [receiptFilter, setReceiptFilter] = useState<
    "ALL" | "SENT" | "RECEIVED"
  >("ALL");
  const [receiptSearch, setReceiptSearch] = useState("");

  const filteredReceipts = useMemo(() => {
    return transactions.filter((tx) => {
      if (receiptFilter === "SENT" && tx.direction === "RECEIVED") return false;
      if (receiptFilter === "RECEIVED" && tx.direction !== "RECEIVED")
        return false;
      const q = receiptSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        tx.transactionReference.toLowerCase().includes(q) ||
        tx.recipientName.toLowerCase().includes(q) ||
        tx.senderName.toLowerCase().includes(q) ||
        tx.airportIcao.toLowerCase().includes(q) ||
        (tx.memoText || "").toLowerCase().includes(q) ||
        (tx.aircraftTailNumber || "").toLowerCase().includes(q)
      );
    });
  }, [transactions, receiptFilter, receiptSearch]);

  const exportReceiptsCsv = () => {
    const rows = [
      [
        "Receipt #",
        "Direction",
        "From",
        "To",
        "Airport",
        "USD Amount",
        "Local Amount",
        "Transfer Fee",
        "Rail",
        "Status",
        "Date",
        "Note",
      ].join(","),
      ...filteredReceipts.map((tx) =>
        [
          tx.transactionReference,
          tx.direction === "RECEIVED" ? "RECEIVED" : "SENT",
          `"${tx.senderName.replace(/"/g, '""')}"`,
          `"${tx.recipientName.replace(/"/g, '""')}"`,
          tx.airportIcao,
          tx.usdEquivalent,
          `"${tx.destinationCurrency} ${tx.destinationAmount}"`,
          tx.feeAmountUsd,
          tx.settlementRail,
          tx.status,
          tx.settledAt || tx.createdAt,
          `"${(tx.memoText || "").replace(/"/g, '""')}"`,
        ].join(",")
      ),
    ].join("\n");

    const blob = new Blob([rows], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `AeroSettle_Receipts_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportReceiptsJson = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            company: companyLegalName,
            payTag,
            exportedAt: new Date().toISOString(),
            totalRecords: filteredReceipts.length,
            receipts: filteredReceipts,
          },
          null,
          2
        ),
      ],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `AeroSettle_Receipts_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search receipts, partners, airports, notes..."
            value={receiptSearch}
            onChange={(e) => setReceiptSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-3 rounded-2xl bg-white text-[14px] shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-black/[0.04] outline-none placeholder:text-slate-400"
          />
        </div>

        <div className="p-1 rounded-2xl bg-black/[0.06] grid grid-cols-3 gap-1 sm:w-64 shrink-0">
          {(["ALL", "SENT", "RECEIVED"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setReceiptFilter(tab)}
              className={`py-2 rounded-xl text-[13px] font-semibold transition ${
                receiptFilter === tab
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab === "ALL" ? "All" : tab === "SENT" ? "Sent" : "Received"}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between px-1">
        <span className="text-[13px] font-semibold text-slate-500">
          {filteredReceipts.length} Receipt Record
          {filteredReceipts.length === 1 ? "" : "s"}
        </span>
        <div className="flex items-center gap-2">
          <button
            onClick={exportReceiptsCsv}
            className="px-3.5 py-1.5 rounded-full bg-white text-[12px] font-semibold text-slate-700 shadow-sm border border-black/5 flex items-center gap-1.5 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5 text-[#007AFF]" />
            Export CSV
          </button>
          <button
            onClick={exportReceiptsJson}
            className="px-3.5 py-1.5 rounded-full bg-white text-[12px] font-semibold text-slate-700 shadow-sm border border-black/5 flex items-center gap-1.5 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5 text-violet-600" />
            Export JSON
          </button>
        </div>
      </div>

      <div className="bg-white rounded-[26px] overflow-hidden shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.04] divide-y divide-slate-100">
        {filteredReceipts.length === 0 ? (
          <div className="p-10 text-center text-[14px] text-slate-500">
            No matching receipts found.
          </div>
        ) : (
          filteredReceipts.map((tx) => {
            const isRec = tx.direction === "RECEIVED";
            const isPending = tx.status !== "COMPLETED";
            return (
              <button
                key={tx.id}
                onClick={() => onInspectReceipt(tx)}
                className="w-full px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50 active:bg-slate-100 transition text-left"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                      isPending
                        ? "bg-amber-100 text-amber-600"
                        : isRec
                          ? "bg-emerald-100 text-emerald-600"
                          : "bg-violet-100 text-violet-700"
                    }`}
                  >
                    {isPending ? (
                      <Clock className="w-5 h-5" />
                    ) : isRec ? (
                      <ArrowDownLeft className="w-5 h-5" />
                    ) : (
                      <ArrowUpRight className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold text-slate-900 truncate">
                      {isRec ? tx.senderName : tx.recipientName}
                    </p>
                    <p className="text-[12px] text-slate-500 truncate">
                      {tx.transactionReference} • {tx.airportIcao} •{" "}
                      {formatShortDate(tx.settledAt || tx.createdAt)}
                    </p>
                    {tx.memoText && (
                      <p className="text-[12px] text-slate-400 truncate mt-0.5">
                        {tx.memoText}
                      </p>
                    )}
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p
                    className={`text-[15px] font-bold tabular-nums ${
                      isRec ? "text-emerald-600" : "text-slate-900"
                    }`}
                  >
                    {isRec ? "+" : "-"}${formatUsd(tx.usdEquivalent)}
                  </p>
                  <p className="text-[12px] font-medium text-[#007AFF]">
                    {tx.sourceCurrency !== tx.destinationCurrency
                      ? formatDecimalCurrency(
                          tx.destinationAmount,
                          tx.destinationCurrency
                        )
                      : "View Receipt"}
                  </p>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
