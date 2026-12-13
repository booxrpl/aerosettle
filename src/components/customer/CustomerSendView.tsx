"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Plus,
  Search,
  Send,
  Sparkles,
} from "lucide-react";
import {
  SettlementRail,
  TransactionLedgerRecord,
} from "@/types/aerosettle";
import {
  AVATAR_COLORS,
  formatUsd,
  getInitials,
  PlatformState,
  RecipientSelection,
} from "./types";

interface CustomerSendViewProps {
  data: PlatformState;
  operatingBalanceUsd: string;
  selectedTarget: { kind: "PEER" | "SUPPLIER"; id: string } | null;
  onSelectTarget: (target: { kind: "PEER" | "SUPPLIER"; id: string }) => void;
  showAddContact: boolean;
  onToggleAddContact: (open: boolean) => void;
  onPaymentSent: (paymentId: string | null) => Promise<void> | void;
  onContactAdded: (beneficiaryId: string) => Promise<void> | void;
  onInspectReceipt: (tx: TransactionLedgerRecord) => void;
  onToast: (type: "success" | "error", text: string) => void;
  sentSuccessTx: TransactionLedgerRecord | null;
  onClearSuccess: () => void;
}

export function CustomerSendView({
  data,
  operatingBalanceUsd,
  selectedTarget,
  onSelectTarget,
  showAddContact,
  onToggleAddContact,
  onPaymentSent,
  onContactAdded,
  onInspectReceipt,
  onToast,
  sentSuccessTx,
  onClearSuccess,
}: CustomerSendViewProps) {
  const [sendSearch, setSendSearch] = useState("");
  const [sendScope, setSendScope] = useState<"ALL" | "MEMBERS" | "SUPPLIERS">(
    "ALL"
  );
  const [sendAmount, setSendAmount] = useState("2500");
  const [sendNote, setSendNote] = useState("");
  const [sendTail, setSendTail] = useState("N789AS");
  const [sendSpeed, setSendSpeed] = useState<"INSTANT" | "WIRE">("INSTANT");
  const [submitting, setSubmitting] = useState(false);

  const [newContactName, setNewContactName] = useState("");
  const [newContactCountry, setNewContactCountry] = useState("Bahamas");
  const [newContactAirport, setNewContactAirport] = useState("MYNN");
  const [newContactCurrency, setNewContactCurrency] = useState("BSD");

  const resolvedRecipient: RecipientSelection | null = useMemo(() => {
    if (!selectedTarget) return null;
    if (selectedTarget.kind === "PEER") {
      const peer = (data.peerProfiles || []).find(
        (p) => p.id === selectedTarget.id
      );
      return peer ? { kind: "PEER", peer } : null;
    }
    const sup = data.beneficiaries.find((b) => b.id === selectedTarget.id);
    return sup ? { kind: "SUPPLIER", supplier: sup } : null;
  }, [data, selectedTarget]);

  const sendQuotePreview = useMemo(() => {
    if (!resolvedRecipient) return null;
    const amt = Number(sendAmount || 0);
    if (!amt || amt <= 0) return null;

    const destCur =
      resolvedRecipient.kind === "PEER"
        ? resolvedRecipient.peer.defaultCurrency
        : resolvedRecipient.supplier.defaultCurrency;

    const effectiveRateStr =
      data.effectiveRates?.[destCur] || data.fxRates?.[destCur] || "1";
    const appliedRate =
      destCur === "USD" && resolvedRecipient.kind === "PEER"
        ? 1
        : Number(effectiveRateStr);
    const receivedLocal = amt * appliedRate;

    return {
      destCur,
      appliedRate,
      receivedLocalFormatted: receivedLocal.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
    };
  }, [resolvedRecipient, sendAmount, data]);

  const filteredContacts = useMemo(() => {
    const q = sendSearch.trim().toLowerCase();
    const peers =
      sendScope === "SUPPLIERS"
        ? []
        : (data.peerProfiles || []).filter((p) => {
            if (!q) return true;
            return (
              p.companyName.toLowerCase().includes(q) ||
              p.fullName.toLowerCase().includes(q) ||
              p.payTag.toLowerCase().includes(q) ||
              p.homeAirportIcao.toLowerCase().includes(q) ||
              p.defaultCurrency.toLowerCase().includes(q)
            );
          });

    const suppliers =
      sendScope === "MEMBERS"
        ? []
        : data.beneficiaries.filter((b) => {
            if (!q) return true;
            return (
              b.tradingName.toLowerCase().includes(q) ||
              b.countryName.toLowerCase().includes(q) ||
              b.airportIcao.toLowerCase().includes(q) ||
              b.city.toLowerCase().includes(q) ||
              b.defaultCurrency.toLowerCase().includes(q)
            );
          });

    return { peers, suppliers };
  }, [data, sendSearch, sendScope]);

  const handleSendPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvedRecipient) {
      onToast("error", "Pick a recipient first.");
      return;
    }
    const numericAmount = Number(sendAmount);
    if (!numericAmount || numericAmount <= 0) {
      onToast("error", "Enter an amount greater than $0.");
      return;
    }

    setSubmitting(true);
    try {
      const isPeer = resolvedRecipient.kind === "PEER";
      const supportsXrpl = isPeer
        ? true
        : resolvedRecipient.supplier.supportedRails.includes("XRPL_BRIDGE");
      const chosenRail: SettlementRail =
        sendSpeed === "INSTANT" && supportsXrpl ? "XRPL_BRIDGE" : "SWIFT_GPI";

      const payload = isPeer
        ? {
            action: "CREATE_PAYMENT",
            recipientUserId: resolvedRecipient.peer.id,
            sourceCurrency: "USD",
            destinationCurrency: resolvedRecipient.peer.defaultCurrency,
            sourceAmount: numericAmount.toFixed(2),
            settlementRail: chosenRail,
            aircraftTailNumber: sendTail.trim() || "N789AS",
            airportIcao: resolvedRecipient.peer.homeAirportIcao,
            memoText:
              sendNote.trim() ||
              `Transfer to ${resolvedRecipient.peer.payTag} (${resolvedRecipient.peer.homeAirportIcao})`,
            forceImmediateAuthorizedExecution: true,
          }
        : {
            action: "CREATE_PAYMENT",
            beneficiaryId: resolvedRecipient.supplier.id,
            sourceCurrency: "USD",
            destinationCurrency: resolvedRecipient.supplier.defaultCurrency,
            sourceAmount: numericAmount.toFixed(2),
            settlementRail: chosenRail,
            aircraftTailNumber: sendTail.trim() || "N789AS",
            airportIcao: resolvedRecipient.supplier.airportIcao,
            memoText:
              sendNote.trim() ||
              `Payment to ${resolvedRecipient.supplier.tradingName} (${resolvedRecipient.supplier.airportIcao})`,
            forceImmediateAuthorizedExecution: true,
          };

      const res = await fetch("/api/platform", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Payment failed");
      }

      setSendNote("");
      await onPaymentSent(json.payment?.id || null);
    } catch (err) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Could not send payment."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContactName.trim()) {
      onToast("error", "Enter a partner name.");
      return;
    }
    setSubmitting(true);
    try {
      const countryCodeMap: Record<string, string> = {
        Bahamas: "BS",
        "United States": "US",
        Brazil: "BR",
        Colombia: "CO",
        Chile: "CL",
        Peru: "PE",
        Argentina: "AR",
        Mexico: "MX",
        Canada: "CA",
      };
      const res = await fetch("/api/platform", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_BENEFICIARY",
          legalName: newContactName.trim(),
          tradingName: newContactName.trim(),
          countryName: newContactCountry,
          countryCode: countryCodeMap[newContactCountry] || "BS",
          city: newContactCountry,
          airportIcao: (newContactAirport.trim() || "MYNN").toUpperCase(),
          defaultCurrency: newContactCurrency,
          supportedRails: ["XRPL_BRIDGE", "SWIFT_GPI"],
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not add contact");
      setNewContactName("");
      onToggleAddContact(false);
      await onContactAdded(json.beneficiary.id);
    } catch (err) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Could not add contact."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (sentSuccessTx) {
    return (
      <div className="max-w-4xl mx-auto">
        <div className="max-w-md mx-auto bg-white rounded-[28px] p-8 text-center shadow-[0_4px_20px_rgba(0,0,0,0.05)] border border-black/[0.04] space-y-5">
          <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <div>
            <h2 className="text-[24px] font-bold text-slate-900">
              Money Sent!
            </h2>
            <p className="text-[15px] text-slate-500 mt-1">
              ${formatUsd(sentSuccessTx.usdEquivalent)} sent to{" "}
              <span className="font-semibold text-slate-900">
                {sentSuccessTx.recipientName}
              </span>
            </p>
            <p className="text-[12px] font-semibold text-emerald-600 mt-1">
              $0.00 Transfer Fee • Instant XRPL Auto-Bridge
            </p>
            <p className="text-[12px] font-mono text-slate-400 mt-1">
              Receipt #{sentSuccessTx.transactionReference}
            </p>
          </div>

          <div className="space-y-2.5 pt-2">
            <button
              onClick={() => onInspectReceipt(sentSuccessTx)}
              className="w-full py-3.5 rounded-2xl bg-[#007AFF] hover:bg-[#0066d6] text-white font-semibold text-[15px] active:scale-[0.98] transition"
            >
              View & Save Receipt
            </button>
            <button
              onClick={onClearSuccess}
              className="w-full py-3.5 rounded-2xl bg-[#F2F2F7] hover:bg-slate-200 text-slate-800 font-semibold text-[15px] active:scale-[0.98] transition"
            >
              Send Another Payment
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      <form
        onSubmit={handleSendPayment}
        className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start"
      >
        {/* Step 1: Recipient Picker */}
        <div className="md:col-span-6 bg-white rounded-[26px] p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.04] space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[15px] font-bold text-slate-900">
              1. Who are you paying?
            </span>
            <button
              type="button"
              onClick={() => onToggleAddContact(!showAddContact)}
              className="text-[13px] font-semibold text-[#007AFF] hover:underline flex items-center gap-0.5"
            >
              <Plus className="w-4 h-4" />
              {showAddContact ? "Cancel" : "New Contact"}
            </button>
          </div>

          {showAddContact ? (
            <div className="p-4 rounded-2xl bg-[#F2F2F7] space-y-3">
              <input
                type="text"
                placeholder="Company or Partner Name"
                value={newContactName}
                onChange={(e) => setNewContactName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white text-[14px] outline-none border border-black/5"
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={newContactCountry}
                  onChange={(e) => setNewContactCountry(e.target.value)}
                  className="px-2.5 py-2.5 rounded-xl bg-white text-[13px] outline-none border border-black/5"
                >
                  <option value="Bahamas">Bahamas</option>
                  <option value="United States">United States</option>
                  <option value="Brazil">Brazil</option>
                  <option value="Colombia">Colombia</option>
                  <option value="Chile">Chile</option>
                  <option value="Peru">Peru</option>
                  <option value="Argentina">Argentina</option>
                  <option value="Mexico">Mexico</option>
                  <option value="Canada">Canada</option>
                </select>
                <input
                  type="text"
                  placeholder="Airport (MYNN)"
                  value={newContactAirport}
                  onChange={(e) => setNewContactAirport(e.target.value)}
                  className="px-3 py-2.5 rounded-xl bg-white text-[13px] uppercase outline-none border border-black/5"
                />
                <select
                  value={newContactCurrency}
                  onChange={(e) => setNewContactCurrency(e.target.value)}
                  className="px-2.5 py-2.5 rounded-xl bg-white text-[13px] outline-none border border-black/5"
                >
                  <option value="BSD">BSD</option>
                  <option value="USD">USD</option>
                  <option value="BRL">BRL</option>
                  <option value="COP">COP</option>
                  <option value="CLP">CLP</option>
                  <option value="PEN">PEN</option>
                  <option value="ARS">ARS</option>
                  <option value="MXN">MXN</option>
                  <option value="CAD">CAD</option>
                  <option value="EUR">EUR</option>
                </select>
              </div>
              <button
                type="button"
                onClick={handleAddContact}
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-[#007AFF] hover:bg-[#0066d6] text-white font-semibold text-[14px] transition"
              >
                Save Aviation Contact
              </button>
            </div>
          ) : (
            <>
              <div className="p-1 rounded-xl bg-[#F2F2F7] grid grid-cols-3 gap-1 text-[12px] font-semibold">
                {(["ALL", "MEMBERS", "SUPPLIERS"] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => setSendScope(sc)}
                    className={`py-1.5 rounded-lg transition ${
                      sendScope === sc
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600"
                    }`}
                  >
                    {sc === "ALL"
                      ? "All"
                      : sc === "MEMBERS"
                        ? "Members"
                        : "Suppliers"}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search @paytag, Bahamas, airport..."
                  value={sendSearch}
                  onChange={(e) => setSendSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F2F2F7] text-[14px] outline-none placeholder:text-slate-400"
                />
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 -mx-1 px-1">
                {filteredContacts.peers.map((peer, idx) => {
                  const isSelected =
                    selectedTarget?.kind === "PEER" &&
                    selectedTarget.id === peer.id;
                  return (
                    <button
                      key={peer.id}
                      type="button"
                      onClick={() =>
                        onSelectTarget({ kind: "PEER", id: peer.id })
                      }
                      className={`w-full py-3 px-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition ${
                        isSelected ? "bg-violet-50" : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-full flex items-center justify-center text-[13px] font-bold shrink-0 border border-violet-200 ${
                            AVATAR_COLORS[idx % AVATAR_COLORS.length]
                          }`}
                        >
                          {getInitials(peer.companyName)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-[14px] font-semibold text-slate-900 truncate">
                            {peer.companyName}{" "}
                            <span className="font-mono text-[12px] text-violet-600">
                              {peer.payTag}
                            </span>
                          </p>
                          <p className="text-[12px] text-slate-500">
                            AeroSettle Member • {peer.homeAirportIcao} •{" "}
                            {peer.defaultCurrency}
                          </p>
                        </div>
                      </div>
                      {isSelected && (
                        <div className="w-6 h-6 rounded-full bg-violet-600 text-white flex items-center justify-center shrink-0">
                          <Check className="w-3.5 h-3.5" />
                        </div>
                      )}
                    </button>
                  );
                })}

                {filteredContacts.suppliers.map((b, idx) => {
                  const isSelected =
                    selectedTarget?.kind === "SUPPLIER" &&
                    selectedTarget.id === b.id;
                  const isCleared = b.sanctionsStatus === "CLEARED";
                  return (
                    <button
                      key={b.id}
                      type="button"
                      disabled={!isCleared}
                      onClick={() =>
                        onSelectTarget({ kind: "SUPPLIER", id: b.id })
                      }
                      className={`w-full py-3 px-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition ${
                        isSelected ? "bg-violet-50" : "hover:bg-slate-50"
                      } ${!isCleared ? "opacity-50" : ""}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-full flex items-center justify-center text-[13px] font-bold shrink-0 ${
                            AVATAR_COLORS[(idx + 2) % AVATAR_COLORS.length]
                          }`}
                        >
                          {getInitials(b.tradingName)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-[14px] font-semibold text-slate-900 truncate">
                            {b.tradingName}
                          </p>
                          <p className="text-[12px] text-slate-500">
                            {b.countryName} • {b.airportIcao} •{" "}
                            {b.defaultCurrency}
                          </p>
                        </div>
                      </div>
                      {isSelected ? (
                        <div className="w-6 h-6 rounded-full bg-violet-600 text-white flex items-center justify-center shrink-0">
                          <Check className="w-3.5 h-3.5" />
                        </div>
                      ) : !isCleared ? (
                        <span className="text-[11px] font-semibold text-amber-700 bg-amber-100 px-2.5 py-0.5 rounded-full">
                          Review
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Step 2 & 3: Amount, Zero-Fee Quote, Send */}
        <div className="md:col-span-6 space-y-4">
          <div className="bg-white rounded-[26px] p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.04] text-center space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[15px] font-bold text-slate-900">
                2. How much? (USD)
              </span>
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                Available: ${formatUsd(operatingBalanceUsd)}
              </span>
            </div>

            <div className="flex items-center justify-center gap-1 py-1">
              <span className="text-[34px] font-bold text-slate-400">$</span>
              <input
                type="number"
                step="0.01"
                min="1"
                value={sendAmount}
                onChange={(e) => setSendAmount(e.target.value)}
                className="w-52 text-center text-[42px] font-bold tracking-tight text-slate-900 outline-none tabular-nums bg-transparent"
                placeholder="0.00"
              />
            </div>

            {sendQuotePreview && (
              <div className="p-3 rounded-2xl bg-[#F2F2F7] text-left space-y-1 text-[12px]">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">They receive</span>
                  <span className="font-bold text-violet-700">
                    {sendQuotePreview.destCur}{" "}
                    {sendQuotePreview.receivedLocalFormatted}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Transfer fee</span>
                  <span className="font-semibold text-emerald-600">
                    $0.00 (Free)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Guaranteed FX Rate</span>
                  <span className="font-medium text-slate-700">
                    1 USD = {sendQuotePreview.appliedRate.toFixed(4)}{" "}
                    {sendQuotePreview.destCur}
                  </span>
                </div>
              </div>
            )}

            <div className="flex flex-wrap justify-center gap-2 pt-1">
              {["1000", "5000", "25000", "50000"].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setSendAmount(preset)}
                  className={`px-3.5 py-1.5 rounded-full text-[13px] font-semibold transition ${
                    sendAmount === preset
                      ? "bg-slate-900 text-white"
                      : "bg-[#F2F2F7] text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  ${Number(preset).toLocaleString()}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-[26px] p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.04] space-y-3.5">
            <span className="text-[15px] font-bold text-slate-900 block">
              3. Add a note & send
            </span>

            <input
              type="text"
              placeholder="What's this for? (e.g. Fuel in Nassau MYNN)"
              value={sendNote}
              onChange={(e) => setSendNote(e.target.value)}
              className="w-full px-3.5 py-3 rounded-xl bg-[#F2F2F7] text-[14px] outline-none placeholder:text-slate-400"
            />

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setSendSpeed("INSTANT")}
                className={`py-2.5 px-3 rounded-xl text-[13px] font-semibold flex items-center justify-center gap-1.5 border transition ${
                  sendSpeed === "INSTANT"
                    ? "bg-violet-50 border-violet-300 text-violet-800"
                    : "bg-[#F2F2F7] border-transparent text-slate-600"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                XRPL Instant (~12s)
              </button>
              <button
                type="button"
                onClick={() => setSendSpeed("WIRE")}
                className={`py-2.5 px-3 rounded-xl text-[13px] font-semibold flex items-center justify-center gap-1.5 border transition ${
                  sendSpeed === "WIRE"
                    ? "bg-slate-900 border-slate-900 text-white"
                    : "bg-[#F2F2F7] border-transparent text-slate-600"
                }`}
              >
                Bank Wire
              </button>
            </div>

            <div className="flex items-center justify-between text-[13px] text-slate-500 px-1">
              <span>Aircraft Tail (optional)</span>
              <input
                type="text"
                value={sendTail}
                onChange={(e) => setSendTail(e.target.value)}
                className="w-24 text-right font-mono font-semibold text-slate-800 bg-transparent outline-none uppercase"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || !resolvedRecipient}
            className="w-full py-4 rounded-[22px] bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 disabled:opacity-50 text-white font-bold text-[16px] shadow-md flex items-center justify-center gap-2 active:scale-[0.98] transition"
          >
            <Send className="w-4 h-4" />
            {submitting
              ? "Sending..."
              : `Send $${formatUsd(sendAmount || 0)} ($0 Fee)`}
          </button>
        </div>
      </form>
    </div>
  );
}
