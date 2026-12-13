"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Copy,
  Check,
  Download,
  Printer,
  X,
  ArrowUpRight,
  ArrowDownLeft,
  Plane,
  Clock,
  ShieldCheck,
} from "lucide-react";
import { formatDecimalCurrency } from "@/lib/decimal";
import { TransactionLedgerRecord } from "@/types/aerosettle";

interface ReceiptSheetModalProps {
  transaction: TransactionLedgerRecord | null;
  onClose: () => void;
}

export function ReceiptSheetModal({
  transaction,
  onClose,
}: ReceiptSheetModalProps) {
  const [copied, setCopied] = useState(false);

  if (!transaction) return null;

  const isReceived = transaction.direction === "RECEIVED";
  const isPending =
    transaction.status === "PENDING_SETTLEMENT" ||
    transaction.status === "AWAITING_APPROVAL" ||
    transaction.status === "PROCESSING";

  const copyReceiptId = () => {
    navigator.clipboard?.writeText(transaction.transactionReference);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const downloadReceipt = () => {
    const lines = [
      "==========================================",
      "          AEROSETTLE PAYMENT RECEIPT      ",
      "==========================================",
      `Receipt #:     ${transaction.transactionReference}`,
      `Payment Ref:   ${transaction.paymentReference}`,
      `Type:          ${isReceived ? "RECEIVED (INBOUND)" : "SENT (OUTBOUND)"}`,
      `Status:        ${transaction.status}`,
      `Date:          ${new Date(transaction.settledAt || transaction.createdAt).toLocaleString()}`,
      "------------------------------------------",
      `From:          ${transaction.senderName}`,
      `To:            ${transaction.recipientName}`,
      `Airport Hub:   ${transaction.airportIcao || "N/A"}`,
      transaction.aircraftTailNumber
        ? `Aircraft Tail: ${transaction.aircraftTailNumber}`
        : null,
      transaction.invoiceNumber
        ? `Invoice #:     ${transaction.invoiceNumber}`
        : null,
      transaction.memoText ? `Note:          ${transaction.memoText}` : null,
      "------------------------------------------",
      `Amount:        ${formatDecimalCurrency(transaction.sourceAmount, transaction.sourceCurrency)}`,
      transaction.sourceCurrency !== transaction.destinationCurrency
        ? `Delivered:     ${formatDecimalCurrency(transaction.destinationAmount, transaction.destinationCurrency)}`
        : null,
      `USD Value:     $${Number(transaction.usdEquivalent).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      `Fee:           $${transaction.feeAmountUsd} USD`,
      `Method:        ${transaction.settlementRail === "XRPL_BRIDGE" ? "Instant XRPL" : transaction.settlementRail.replace(/_/g, " ")}`,
      transaction.xrplTxHash
        ? `XRPL Hash:     ${transaction.xrplTxHash}`
        : transaction.simulationTraceId
          ? `Trace ID:      ${transaction.simulationTraceId} (Demo Sandbox)`
          : transaction.externalBankRef
            ? `Bank Ref:      ${transaction.externalBankRef}`
            : null,
      "==========================================",
    ]
      .filter(Boolean)
      .join("\n");

    const blob = new Blob([lines], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${transaction.transactionReference}_Receipt.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const displayDate = new Date(
    transaction.settledAt || transaction.createdAt
  ).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  const methodLabel =
    transaction.settlementRail === "XRPL_BRIDGE"
      ? "AeroSettle Instant (XRPL)"
      : transaction.settlementRail === "RLUSD_STABLECOIN"
        ? "RLUSD Digital Dollar"
        : transaction.settlementRail.replace(/_/g, " ");

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        id="aerosettle-printable-receipt"
        className="w-full sm:max-w-[420px] bg-[#F2F2F7] rounded-t-[32px] sm:rounded-[32px] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col animate-in fade-in slide-in-from-bottom-4 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* iOS Sheet Grabber */}
        <div className="pt-2.5 pb-1 flex justify-center sm:hidden no-print">
          <div className="w-10 h-1.5 rounded-full bg-slate-300" />
        </div>

        {/* Top Bar */}
        <div className="px-5 pt-3 pb-2 flex items-center justify-between no-print">
          <span className="text-[13px] font-semibold text-slate-500 uppercase tracking-wider">
            Official Receipt
          </span>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-black/5 hover:bg-black/10 flex items-center justify-center text-slate-600 transition"
            aria-label="Close receipt"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Receipt Body */}
        <div className="px-5 pb-6 overflow-y-auto space-y-4">
          {/* Hero Amount Card */}
          <div className="bg-white rounded-[24px] p-6 text-center shadow-sm border border-black/[0.04]">
            <div
              className={`w-14 h-14 mx-auto rounded-full flex items-center justify-center mb-3 ${
                isPending
                  ? "bg-amber-100 text-amber-600"
                  : isReceived
                    ? "bg-emerald-100 text-emerald-600"
                    : "bg-violet-100 text-violet-700"
              }`}
            >
              {isPending ? (
                <Clock className="w-7 h-7" />
              ) : isReceived ? (
                <ArrowDownLeft className="w-7 h-7" />
              ) : (
                <ArrowUpRight className="w-7 h-7" />
              )}
            </div>

            <p className="text-[13px] font-medium text-slate-500">
              {isReceived ? "Received from" : "Sent to"}
            </p>
            <h3 className="text-[19px] font-bold text-slate-900 mt-0.5 leading-snug">
              {isReceived
                ? transaction.senderName
                : transaction.recipientName}
            </h3>

            <div className="mt-3">
              <p
                className={`text-[36px] font-bold tracking-tight tabular-nums ${
                  isReceived ? "text-emerald-600" : "text-slate-900"
                }`}
              >
                {isReceived ? "+" : "-"}$
                {Number(transaction.usdEquivalent).toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </p>
              {transaction.sourceCurrency !== transaction.destinationCurrency && (
                <p className="text-[13px] font-medium text-slate-500 mt-0.5">
                  {formatDecimalCurrency(
                    transaction.sourceAmount,
                    transaction.sourceCurrency
                  )}{" "}
                  →{" "}
                  {formatDecimalCurrency(
                    transaction.destinationAmount,
                    transaction.destinationCurrency
                  )}
                </p>
              )}
            </div>

            <div className="mt-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-semibold bg-slate-100 text-slate-700">
              {isPending ? (
                <>
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  In Progress
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  Completed • {transaction.settlementDurationSec}s
                </>
              )}
            </div>
          </div>

          {/* iOS Grouped Receipt Details */}
          <div className="bg-white rounded-[22px] overflow-hidden shadow-sm border border-black/[0.04] divide-y divide-slate-100 text-[14px]">
            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-slate-500">Receipt #</span>
              <button
                onClick={copyReceiptId}
                className="flex items-center gap-1.5 font-mono text-[13px] font-semibold text-slate-900 hover:text-violet-700 transition"
              >
                {transaction.transactionReference}
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                )}
              </button>
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-slate-500">Date & Time</span>
              <span className="font-medium text-slate-900 text-right">
                {displayDate}
              </span>
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-slate-500">Airport Hub</span>
              <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                <Plane className="w-3.5 h-3.5 text-[#007AFF]" />
                {transaction.airportIcao || "KJFK"}
              </span>
            </div>

            {transaction.aircraftTailNumber && (
              <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                <span className="text-slate-500">Aircraft Tail</span>
                <span className="font-medium text-slate-900">
                  {transaction.aircraftTailNumber}
                </span>
              </div>
            )}

            {transaction.invoiceNumber && (
              <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                <span className="text-slate-500">Invoice #</span>
                <span className="font-mono text-[13px] font-medium text-slate-900">
                  {transaction.invoiceNumber}
                </span>
              </div>
            )}

            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-slate-500">Payment Rail</span>
              <span className="font-medium text-slate-900 text-right">
                {methodLabel}
              </span>
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-slate-500">Transfer Fee</span>
              <span className="font-semibold text-emerald-600">
                ${transaction.feeAmountUsd}{" "}
                {Number(transaction.feeAmountUsd) === 0 ? "(No Fee)" : ""}
              </span>
            </div>

            {typeof transaction.spreadBps === "number" &&
              transaction.spreadBps > 0 && (
                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500">FX Rate (Spread)</span>
                  <span className="font-medium text-slate-900">
                    1 {transaction.sourceCurrency} = {transaction.exchangeRate}{" "}
                    {transaction.destinationCurrency} (
                    {(transaction.spreadBps / 100).toFixed(2)}%)
                  </span>
                </div>
              )}

            {transaction.memoText && (
              <div className="px-4 py-3.5">
                <span className="text-slate-500 block text-[12px] mb-1">
                  Note
                </span>
                <p className="text-slate-900 font-medium leading-snug">
                  {transaction.memoText}
                </p>
              </div>
            )}

            <div className="px-4 py-3 bg-slate-50/70 flex items-center justify-between gap-3">
              <span className="text-slate-500 text-[12px] flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Verification Ref
              </span>
              <span className="font-mono text-[11px] text-slate-600 truncate max-w-[200px]">
                {transaction.xrplTxHash ||
                  transaction.simulationTraceId ||
                  transaction.externalBankRef ||
                  transaction.paymentReference}
              </span>
            </div>
          </div>

          {/* Actions */}
          <div className="grid grid-cols-2 gap-3 pt-1 no-print">
            <button
              onClick={downloadReceipt}
              className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-white text-slate-900 font-semibold text-[14px] shadow-sm border border-black/5 hover:bg-slate-50 active:scale-[0.98] transition"
            >
              <Download className="w-4 h-4 text-[#007AFF]" />
              Save Receipt
            </button>
            <button
              onClick={() => window.print()}
              className="flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-white text-slate-900 font-semibold text-[14px] shadow-sm border border-black/5 hover:bg-slate-50 active:scale-[0.98] transition"
            >
              <Printer className="w-4 h-4 text-violet-600" />
              Print / PDF
            </button>
          </div>

          <button
            onClick={onClose}
            className="w-full py-3.5 rounded-2xl bg-[#007AFF] hover:bg-[#0066d6] text-white font-semibold text-[15px] shadow-sm active:scale-[0.98] transition no-print"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
