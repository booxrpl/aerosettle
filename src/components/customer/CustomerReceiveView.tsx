"use client";

import React, { useState } from "react";
import { ArrowDownLeft, Check, Clock, Copy } from "lucide-react";
import {
  PaymentRequestRecord,
  PublicTenantAccountRecord,
} from "@/types/aerosettle";
import { formatUsd, PeerProfile } from "./types";

interface CustomerReceiveViewProps {
  sessionUser: PublicTenantAccountRecord;
  primaryWalletAddr: string;
  peerProfiles: PeerProfile[];
  pendingRequests: PaymentRequestRecord[];
  submitting: boolean;
  onSenderRequestDecision: (
    requestId: string,
    decision: "APPROVED" | "DECLINED"
  ) => void;
  onRequestCreated: () => Promise<void>;
  onToast: (type: "success" | "error", text: string) => void;
}

export function CustomerReceiveView({
  sessionUser,
  primaryWalletAddr,
  peerProfiles,
  pendingRequests,
  submitting,
  onSenderRequestDecision,
  onRequestCreated,
  onToast,
}: CustomerReceiveViewProps) {
  const [requestPayer, setRequestPayer] = useState("");
  const [requestPayerUserId, setRequestPayerUserId] = useState("");
  const [requestAmount, setRequestAmount] = useState("1500");
  const [requestCurrency, setRequestCurrency] = useState("USD");
  const [requestAirport, setRequestAirport] = useState("MYNN");
  const [requestNote, setRequestNote] = useState("");
  const [copiedTag, setCopiedTag] = useState(false);
  const [sendingReq, setSendingReq] = useState(false);

  const handleSendPaymentRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(requestAmount);
    if (!requestPayer.trim() && !requestPayerUserId) {
      onToast("error", "Enter or choose the sender who needs to approve.");
      return;
    }
    if (!numericAmount || numericAmount <= 0) {
      onToast("error", "Enter an amount greater than $0.");
      return;
    }

    setSendingReq(true);
    try {
      const res = await fetch("/api/platform", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_PAYMENT_REQUEST",
          payerUserId: requestPayerUserId || undefined,
          payerName: requestPayer.trim(),
          amount: numericAmount.toFixed(2),
          currency: requestCurrency,
          airportIcao: requestAirport.trim() || "MYNN",
          memoText:
            requestNote.trim() || `Payment request to ${requestPayer.trim()}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Could not create request");
      }
      await onRequestCreated();
      setRequestPayer("");
      setRequestPayerUserId("");
      setRequestNote("");
      onToast(
        "success",
        "Request sent! Waiting for sender approval before funds move."
      );
    } catch (err) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Failed to send request."
      );
    } finally {
      setSendingReq(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
      <div className="md:col-span-5 space-y-5">
        <div className="bg-white rounded-[26px] p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.04] space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-bold uppercase tracking-wider text-slate-400">
              Your AeroSettle Pay Tag
            </span>
            <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full">
              $0 Fee
            </span>
          </div>

          <div>
            <p className="text-[20px] font-bold text-slate-900">
              {sessionUser.payTag} • {sessionUser.homeAirportIcao}
            </p>
            <p className="text-[12px] text-slate-500 mt-1">
              When you send a payment request, the sender must approve it first
              before funds move or a receipt is finalized.
            </p>
          </div>

          <div className="p-3 rounded-2xl bg-[#F2F2F7] flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-slate-700 truncate">
              {primaryWalletAddr}
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(primaryWalletAddr);
                setCopiedTag(true);
                setTimeout(() => setCopiedTag(false), 1800);
              }}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-white text-[12px] font-semibold text-[#007AFF] shadow-sm flex items-center gap-1 active:scale-95 transition"
            >
              {copiedTag ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>

        {/* Pending Sender Approval List */}
        <div className="bg-white rounded-[26px] p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.04] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-bold text-slate-900">
              Awaiting Sender Approval
            </h3>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-700">
              {pendingRequests.length} Pending
            </span>
          </div>

          {pendingRequests.length === 0 ? (
            <p className="text-[13px] text-slate-500 py-2">
              No pending requests. Send a request to see it wait here until the
              sender approves.
            </p>
          ) : (
            <div className="space-y-3">
              {pendingRequests.map((req) => {
                const canApprove =
                  !req.payerUserId || req.payerUserId === sessionUser.id;
                return (
                  <div
                    key={req.id}
                    className="p-3.5 rounded-2xl bg-[#F2F2F7] space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[13px] font-bold text-slate-900 truncate">
                          Sender: {req.payerName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          To: {req.requesterName} • {req.airportIcao}
                        </p>
                      </div>
                      <span className="text-[13px] font-bold text-slate-900 shrink-0">
                        {req.currency} {formatUsd(req.amount)}
                      </span>
                    </div>

                    {req.memoText && (
                      <p className="text-[12px] text-slate-600">
                        {req.memoText}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] font-semibold text-amber-700 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Needs Sender Approval
                      </span>
                      {canApprove && (
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() =>
                              onSenderRequestDecision(req.id, "DECLINED")
                            }
                            disabled={submitting}
                            className="px-2.5 py-1.5 rounded-full bg-white text-slate-700 text-[11px] font-semibold border border-black/5"
                          >
                            Decline
                          </button>
                          <button
                            onClick={() =>
                              onSenderRequestDecision(req.id, "APPROVED")
                            }
                            disabled={submitting}
                            className="px-3 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                          >
                            Sender Approve
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right Column: Receiver Sends a Payment Request */}
      <form
        onSubmit={handleSendPaymentRequest}
        className="md:col-span-7 bg-white rounded-[26px] p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.04] space-y-4"
      >
        <div>
          <h2 className="text-[18px] font-bold text-slate-900">
            Request Money from a Sender
          </h2>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Request from a registered AeroSettle @paytag or aviation partner.
            The sender must approve before any funds move.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {peerProfiles.map((peer) => (
            <button
              key={peer.id}
              type="button"
              onClick={() => {
                setRequestPayerUserId(peer.id);
                setRequestPayer(`${peer.companyName} (${peer.payTag})`);
              }}
              className={`px-3 py-1.5 rounded-full text-[12px] font-semibold transition ${
                requestPayerUserId === peer.id
                  ? "bg-violet-600 text-white"
                  : "bg-violet-50 text-violet-700 hover:bg-violet-100"
              }`}
            >
              {peer.payTag}
            </button>
          ))}
          {[
            "Bahamasair Charter Ops",
            "Copa Airlines Panama",
            "LATAM Cargo South America",
          ].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setRequestPayerUserId("");
                setRequestPayer(preset);
              }}
              className={`px-3 py-1.5 rounded-full text-[12px] font-semibold transition ${
                requestPayer === preset && !requestPayerUserId
                  ? "bg-[#007AFF] text-white"
                  : "bg-[#F2F2F7] text-slate-700 hover:bg-slate-200"
              }`}
            >
              {preset}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          <input
            type="text"
            placeholder="Sender @paytag or company name (e.g. @atlasglobal)"
            value={requestPayer}
            onChange={(e) => {
              setRequestPayerUserId("");
              setRequestPayer(e.target.value);
            }}
            className="w-full px-3.5 py-3 rounded-xl bg-[#F2F2F7] text-[14px] outline-none placeholder:text-slate-400"
          />

          <div className="grid grid-cols-3 gap-2.5">
            <input
              type="number"
              step="0.01"
              min="1"
              placeholder="Amount"
              value={requestAmount}
              onChange={(e) => setRequestAmount(e.target.value)}
              className="col-span-2 px-3.5 py-3 rounded-xl bg-[#F2F2F7] text-[16px] font-bold tabular-nums outline-none"
            />
            <select
              value={requestCurrency}
              onChange={(e) => setRequestCurrency(e.target.value)}
              className="px-3 py-3 rounded-xl bg-[#F2F2F7] text-[14px] font-semibold outline-none"
            >
              <option value="USD">USD</option>
              <option value="BSD">BSD (Bahamas)</option>
              <option value="BRL">BRL (Brazil)</option>
              <option value="COP">COP (Colombia)</option>
              <option value="CLP">CLP (Chile)</option>
              <option value="PEN">PEN (Peru)</option>
              <option value="ARS">ARS (Argentina)</option>
              <option value="MXN">MXN (Mexico)</option>
              <option value="CAD">CAD (Canada)</option>
              <option value="EUR">EUR</option>
            </select>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <input
              type="text"
              placeholder="Airport (MYNN)"
              value={requestAirport}
              onChange={(e) => setRequestAirport(e.target.value)}
              className="px-3.5 py-3 rounded-xl bg-[#F2F2F7] text-[14px] uppercase outline-none"
            />
            <input
              type="text"
              placeholder="Note (e.g. Nassau charter handling)"
              value={requestNote}
              onChange={(e) => setRequestNote(e.target.value)}
              className="col-span-2 px-3.5 py-3 rounded-xl bg-[#F2F2F7] text-[14px] outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={sendingReq || submitting}
          className="w-full py-4 rounded-2xl bg-[#007AFF] hover:bg-[#0066d6] disabled:opacity-50 text-white font-bold text-[15px] shadow-sm flex items-center justify-center gap-2 active:scale-[0.98] transition"
        >
          <ArrowDownLeft className="w-4 h-4" />
          {sendingReq
            ? "Sending Request..."
            : "Send Request for Sender Approval"}
        </button>
      </form>
    </div>
  );
}
