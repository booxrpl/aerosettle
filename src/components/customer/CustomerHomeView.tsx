"use client";

import React from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Clock,
  Landmark,
  Plus,
  Receipt,
  ShieldCheck,
} from "lucide-react";
import {
  PaymentRecord,
  PaymentRequestRecord,
  PublicTenantAccountRecord,
  TransactionLedgerRecord,
} from "@/types/aerosettle";
import {
  AppTab,
  AVATAR_COLORS,
  formatShortDate,
  formatUsd,
  getInitials,
  PlatformState,
} from "./types";

interface CustomerHomeViewProps {
  data: PlatformState;
  sessionUser: PublicTenantAccountRecord;
  operatingBalanceUsd: string;
  primaryWalletAddr: string;
  pendingRequests: PaymentRequestRecord[];
  pendingPayments: PaymentRecord[];
  submitting: boolean;
  onNavigate: (tab: AppTab, opts?: { bankMode?: "DEPOSIT" | "WITHDRAW"; openAddContact?: boolean }) => void;
  onQuickSendToPeer: (peerId: string) => void;
  onQuickSendToSupplier: (beneficiaryId: string) => void;
  onSenderRequestDecision: (
    requestId: string,
    decision: "APPROVED" | "DECLINED"
  ) => void;
  onApprovePending: (paymentId: string) => void;
  onInspectReceipt: (tx: TransactionLedgerRecord) => void;
}

export function CustomerHomeView({
  data,
  sessionUser,
  operatingBalanceUsd,
  primaryWalletAddr,
  pendingRequests,
  pendingPayments,
  submitting,
  onNavigate,
  onQuickSendToPeer,
  onQuickSendToSupplier,
  onSenderRequestDecision,
  onApprovePending,
  onInspectReceipt,
}: CustomerHomeViewProps) {
  const totalPendingCount = pendingRequests.length + pendingPayments.length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Balance Card, Action Buttons & Quick Send */}
      <div className="lg:col-span-5 space-y-5">
        {/* Apple Wallet Style Balance Card (NO Spread Profit leaked to Customers) */}
        <div className="rounded-[28px] p-6 text-white bg-gradient-to-br from-[#0f172a] via-[#1e1b4b] to-[#4c1d95] shadow-[0_14px_34px_-10px_rgba(76,29,149,0.45)] relative overflow-hidden">
          <div className="absolute -right-10 -top-10 w-44 h-44 rounded-full bg-white/10 blur-2xl pointer-events-none" />
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-white/80 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Operating Balance
            </span>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 border border-emerald-400/30">
              $0 Transfer Fee
            </span>
          </div>

          <p className="text-[36px] sm:text-[40px] font-bold tracking-tight tabular-nums mt-2.5">
            ${formatUsd(operatingBalanceUsd)}
          </p>

          <div className="grid grid-cols-3 gap-2 mt-5 pt-4 border-t border-white/15 text-[12px]">
            <div>
              <p className="text-white/65">Received</p>
              <p className="font-semibold text-emerald-300 tabular-nums mt-0.5">
                +${formatUsd(data.kpis.totalPaymentsReceivedUsd)}
              </p>
            </div>
            <div>
              <p className="text-white/65">Sent</p>
              <p className="font-semibold text-white tabular-nums mt-0.5">
                ${formatUsd(data.kpis.totalPaymentsSentUsd)}
              </p>
            </div>
            <div>
              <p className="text-white/65">XRPL Wallet</p>
              <button
                type="button"
                onClick={() => onNavigate("profile")}
                className="font-mono font-semibold text-blue-300 hover:text-white mt-0.5 truncate block w-full text-left"
              >
                {primaryWalletAddr.slice(0, 8)}...
              </button>
            </div>
          </div>

          {/* Coinbase Business In & Out Pill Buttons */}
          <div className="grid grid-cols-2 gap-2.5 mt-4">
            <button
              onClick={() => onNavigate("bank", { bankMode: "DEPOSIT" })}
              className="py-2.5 px-3 rounded-2xl bg-white/15 hover:bg-white/25 text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 backdrop-blur-sm transition"
            >
              <Plus className="w-4 h-4" />
              Deposit In
            </button>
            <button
              onClick={() => onNavigate("bank", { bankMode: "WITHDRAW" })}
              className="py-2.5 px-3 rounded-2xl bg-white text-slate-900 hover:bg-white/90 text-[13px] font-semibold flex items-center justify-center gap-1.5 shadow-sm transition"
            >
              <Landmark className="w-3.5 h-3.5 text-[#0052FF]" />
              Cash Out
            </button>
          </div>
        </div>

        {/* Zero-Balance Onboarding Prompt for New Customer Profiles */}
        {Number(operatingBalanceUsd) <= 0 && (
          <div className="bg-blue-50 border border-blue-200 rounded-[22px] p-4 flex items-start justify-between gap-3">
            <div className="text-[12px] text-blue-950">
              <p className="font-bold">
                Your non-custodial XRPL wallet is ready!
              </p>
              <p className="text-blue-800 mt-0.5">
                Tap <strong>Deposit In</strong> to fund your operating balance
                and start sending $0-fee aviation transfers.
              </p>
            </div>
            <button
              onClick={() => onNavigate("bank", { bankMode: "DEPOSIT" })}
              className="shrink-0 px-3 py-1.5 rounded-full bg-[#0052FF] text-white text-[12px] font-semibold"
            >
              Deposit
            </button>
          </div>
        )}

        {/* Zelle-Style Action Buttons */}
        <div className="grid grid-cols-4 gap-2.5">
          <button
            onClick={() => onNavigate("send")}
            className="bg-white rounded-[22px] py-3.5 px-2 flex flex-col items-center gap-1.5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.04] hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98] transition"
          >
            <div className="w-11 h-11 rounded-full bg-gradient-to-br from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-sm">
              <ArrowUpRight className="w-5 h-5" />
            </div>
            <span className="text-[12px] font-semibold text-slate-900">
              Send
            </span>
          </button>

          <button
            onClick={() => onNavigate("receive")}
            className="bg-white rounded-[22px] py-3.5 px-2 flex flex-col items-center gap-1.5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.04] hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98] transition relative"
          >
            <div className="w-11 h-11 rounded-full bg-[#007AFF] text-white flex items-center justify-center shadow-sm">
              <ArrowDownLeft className="w-5 h-5" />
            </div>
            <span className="text-[12px] font-semibold text-slate-900">
              Request
            </span>
            {pendingRequests.length > 0 && (
              <span className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-amber-500" />
            )}
          </button>

          <button
            onClick={() => onNavigate("bank", { bankMode: "DEPOSIT" })}
            className="bg-white rounded-[22px] py-3.5 px-2 flex flex-col items-center gap-1.5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.04] hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98] transition"
          >
            <div className="w-11 h-11 rounded-full bg-[#0052FF] text-white flex items-center justify-center shadow-sm">
              <Landmark className="w-5 h-5" />
            </div>
            <span className="text-[12px] font-semibold text-slate-900">
              Coinbase
            </span>
          </button>

          <button
            onClick={() => onNavigate("receipts")}
            className="bg-white rounded-[22px] py-3.5 px-2 flex flex-col items-center gap-1.5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.04] hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98] transition"
          >
            <div className="w-11 h-11 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-sm">
              <Receipt className="w-5 h-5" />
            </div>
            <span className="text-[12px] font-semibold text-slate-900">
              Receipts
            </span>
          </button>
        </div>

        {/* Western Hemisphere Quick Send Contacts (Members + Suppliers) */}
        <div className="bg-white rounded-[24px] p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.04]">
          <div className="flex items-center justify-between mb-3 px-1">
            <div>
              <h2 className="text-[15px] font-bold text-slate-900">
                Quick Send
              </h2>
              <p className="text-[11px] text-slate-500">
                AeroSettle members & global aviation partners ($0 fee)
              </p>
            </div>
            <button
              onClick={() => onNavigate("send", { openAddContact: true })}
              className="text-[13px] font-semibold text-[#007AFF] hover:underline flex items-center gap-0.5 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>

          <div className="flex lg:grid lg:grid-cols-3 gap-2.5 overflow-x-auto lg:overflow-visible no-scrollbar pb-1">
            {(data.peerProfiles || []).slice(0, 2).map((peer, idx) => (
              <button
                key={peer.id}
                onClick={() => onQuickSendToPeer(peer.id)}
                className="shrink-0 w-[88px] lg:w-full py-2 px-1 rounded-2xl hover:bg-[#F2F2F7] flex flex-col items-center gap-1.5 active:scale-95 transition"
              >
                <div
                  className={`w-12 h-12 rounded-full flex items-center justify-center font-bold text-[14px] shadow-sm border border-violet-200 ${
                    AVATAR_COLORS[idx % AVATAR_COLORS.length]
                  }`}
                >
                  {getInitials(peer.companyName)}
                </div>
                <span className="text-[12px] font-semibold text-slate-800 truncate w-full text-center">
                  {peer.payTag}
                </span>
                <span className="text-[10px] font-medium text-violet-600 -mt-1">
                  {peer.homeAirportIcao} • P2P
                </span>
              </button>
            ))}

            {data.beneficiaries
              .filter((b) => b.sanctionsStatus === "CLEARED")
              .slice(0, Math.max(4, 6 - (data.peerProfiles?.length || 0)))
              .map((ben, idx) => (
                <button
                  key={ben.id}
                  onClick={() => onQuickSendToSupplier(ben.id)}
                  className="shrink-0 w-[88px] lg:w-full py-2 px-1 rounded-2xl hover:bg-[#F2F2F7] flex flex-col items-center gap-1.5 active:scale-95 transition"
                >
                  <div
                    className={`w-12 h-12 rounded-full flex items-center justify-center font-bold text-[14px] shadow-sm border border-black/5 ${
                      AVATAR_COLORS[(idx + 2) % AVATAR_COLORS.length]
                    }`}
                  >
                    {getInitials(ben.tradingName)}
                  </div>
                  <span className="text-[12px] font-semibold text-slate-800 truncate w-full text-center">
                    {ben.countryName === "United States"
                      ? "Miami USA"
                      : ben.countryName}
                  </span>
                  <span className="text-[10px] font-medium text-slate-400 -mt-1">
                    {ben.airportIcao} • {ben.defaultCurrency}
                  </span>
                </button>
              ))}
          </div>
        </div>
      </div>

      {/* Right Column: Sender Approvals Required + Recent Receipts */}
      <div className="lg:col-span-7 space-y-5">
        {totalPendingCount > 0 && (
          <div className="bg-white rounded-[24px] p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-amber-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-amber-700">
                <Clock className="w-4 h-4" />
                Sender Approval Required ({totalPendingCount})
              </span>
              <span className="text-[11px] font-medium text-slate-500">
                No funds move until sender approves
              </span>
            </div>

            {pendingRequests.map((req) => {
              const canApprove =
                !req.payerUserId || req.payerUserId === sessionUser.id;
              return (
                <div
                  key={req.id}
                  className="p-3.5 rounded-2xl bg-amber-50/60 border border-amber-200/60 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-slate-900 truncate">
                      {req.requesterName} → {req.payerName}
                    </p>
                    <p className="text-[12px] text-slate-600">
                      Requests{" "}
                      <strong>
                        {req.currency} {formatUsd(req.amount)}
                      </strong>{" "}
                      • {req.airportIcao} • {req.memoText}
                    </p>
                  </div>
                  {canApprove ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() =>
                          onSenderRequestDecision(req.id, "DECLINED")
                        }
                        disabled={submitting}
                        className="px-3 py-2 rounded-full bg-white text-slate-700 border border-slate-200 text-[12px] font-semibold hover:bg-slate-50 transition"
                      >
                        Decline
                      </button>
                      <button
                        onClick={() =>
                          onSenderRequestDecision(req.id, "APPROVED")
                        }
                        disabled={submitting}
                        className="px-3.5 py-2 rounded-full bg-violet-600 hover:bg-violet-700 text-white text-[12px] font-semibold shadow-sm active:scale-95 transition"
                      >
                        Sender Approve
                      </button>
                    </div>
                  ) : (
                    <span className="px-3 py-1 rounded-full bg-white text-amber-700 text-[11px] font-semibold border border-amber-200 shrink-0">
                      Awaiting Payer
                    </span>
                  )}
                </div>
              );
            })}

            {pendingPayments.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 pt-1"
              >
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-slate-900 truncate">
                    {p.beneficiaryName}
                  </p>
                  <p className="text-[13px] text-slate-500">
                    ${formatUsd(p.usdEquivalent)} • {p.airportIcao}
                  </p>
                </div>
                <button
                  onClick={() => onApprovePending(p.id)}
                  disabled={submitting}
                  className="shrink-0 px-4 py-2.5 rounded-full bg-violet-600 hover:bg-violet-700 text-white text-[13px] font-semibold shadow-sm active:scale-95 transition"
                >
                  Approve & Pay
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Recent Receipts Card */}
        <div className="bg-white rounded-[26px] shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.04] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-[16px] font-bold text-slate-900">
                Recent Receipts
              </h2>
              <p className="text-[12px] text-slate-500">
                Tap any transaction to view, print, or save its receipt
              </p>
            </div>
            <button
              onClick={() => onNavigate("receipts")}
              className="text-[13px] font-semibold text-[#007AFF] hover:underline flex items-center gap-0.5 shrink-0"
            >
              See All ({data.transactions.length})
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {data.transactions.length === 0 ? (
            <div className="p-8 text-center text-[13px] text-slate-500">
              No receipts yet for {sessionUser.payTag}. Deposit via Bank or send
              your first transfer to generate a digital receipt.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.transactions.slice(0, 6).map((tx) => {
                const isRec = tx.direction === "RECEIVED";
                return (
                  <button
                    key={tx.id}
                    onClick={() => onInspectReceipt(tx)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50/90 active:bg-slate-100 transition text-left"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                          isRec
                            ? "bg-emerald-100 text-emerald-600"
                            : "bg-violet-100 text-violet-700"
                        }`}
                      >
                        {isRec ? (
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
                          {isRec ? "Received" : "Sent"} • {tx.airportIcao} •{" "}
                          {formatShortDate(tx.settledAt || tx.createdAt)}
                          {tx.memoText ? ` • ${tx.memoText}` : ""}
                        </p>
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
                      <p className="text-[11px] font-medium text-[#007AFF]">
                        View Receipt
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
