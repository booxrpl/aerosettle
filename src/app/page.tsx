"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Home,
  Plane,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { formatDecimalCurrency } from "@/lib/decimal";
import {
  BeneficiaryRecord,
  CompanyRecord,
  PaymentRecord,
  SettlementRail,
  TransactionLedgerRecord,
  UserRecord,
} from "@/types/aerosettle";
import { ReceiptSheetModal } from "@/components/ReceiptSheetModal";

type AppTab = "home" | "send" | "receive" | "receipts";

interface PlatformState {
  isDemoEnvironment: boolean;
  company: CompanyRecord;
  activeUser: UserRecord;
  beneficiaries: BeneficiaryRecord[];
  payments: PaymentRecord[];
  transactions: TransactionLedgerRecord[];
  treasuryAccounts?: Array<{
    id: string;
    currency: string;
    availableBalance: string;
  }>;
  wallets: Array<{ id: string; label: string; classicAddress: string }>;
  fxRates: Record<string, string>;
  kpis: {
    totalVolumeUsd: string;
    totalPaymentsSentUsd: string;
    totalPaymentsReceivedUsd: string;
    completedPaymentsCount: number;
    pendingPaymentsCount: number;
    averageSettlementSec: number;
    totalTreasuryUsd: string;
  };
}

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function formatUsd(val: string | number): string {
  const num = Number(val || 0);
  return num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatShortDate(iso?: string): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

const AVATAR_COLORS = [
  "bg-violet-100 text-violet-700",
  "bg-sky-100 text-sky-700",
  "bg-emerald-100 text-emerald-700",
  "bg-amber-100 text-amber-700",
  "bg-rose-100 text-rose-700",
  "bg-indigo-100 text-indigo-700",
];

export default function AeroSettleMobileApp() {
  const [data, setData] = useState<PlatformState | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<AppTab>("home");
  const [selectedReceipt, setSelectedReceipt] =
    useState<TransactionLedgerRecord | null>(null);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Send state (Zelle-style)
  const [sendSearch, setSendSearch] = useState("");
  const [selectedRecipientId, setSelectedRecipientId] = useState<string>("");
  const [sendAmount, setSendAmount] = useState("25000");
  const [sendNote, setSendNote] = useState("");
  const [sendTail, setSendTail] = useState("N789AS");
  const [sendSpeed, setSendSpeed] = useState<"INSTANT" | "WIRE">("INSTANT");
  const [sentSuccessTx, setSentSuccessTx] =
    useState<TransactionLedgerRecord | null>(null);

  // Add Contact quick sheet
  const [showAddContact, setShowAddContact] = useState(false);
  const [newContactName, setNewContactName] = useState("");
  const [newContactAirport, setNewContactAirport] = useState("");
  const [newContactCurrency, setNewContactCurrency] = useState("USD");

  // Receive state
  const [receiveSender, setReceiveSender] = useState("");
  const [receiveAmount, setReceiveAmount] = useState("15000");
  const [receiveCurrency, setReceiveCurrency] = useState("USD");
  const [receiveAirport, setReceiveAirport] = useState("KJFK");
  const [receiveNote, setReceiveNote] = useState("");
  const [copiedTag, setCopiedTag] = useState(false);

  // Receipts filter state
  const [receiptFilter, setReceiptFilter] = useState<
    "ALL" | "SENT" | "RECEIVED"
  >("ALL");
  const [receiptSearch, setReceiptSearch] = useState("");

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3200);
  };

  const loadState = async () => {
    try {
      const res = await fetch("/api/platform", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load AeroSettle");
      const json: PlatformState = await res.json();
      setData(json);
      if (!selectedRecipientId && json.beneficiaries.length > 0) {
        const firstVerified =
          json.beneficiaries.find((b) => b.sanctionsStatus === "CLEARED") ||
          json.beneficiaries[0];
        setSelectedRecipientId(firstVerified.id);
      }
    } catch {
      showToast("error", "Could not connect to AeroSettle server.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedRecipient = useMemo(
    () =>
      data?.beneficiaries.find((b) => b.id === selectedRecipientId) || null,
    [data, selectedRecipientId]
  );

  const estimatedConverted = useMemo(() => {
    if (!selectedRecipient || !data?.fxRates) return null;
    const amt = Number(sendAmount || 0);
    if (!amt || amt <= 0) return null;
    const rate = Number(data.fxRates[selectedRecipient.defaultCurrency] || "1");
    return (amt * rate).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }, [selectedRecipient, sendAmount, data]);

  const pendingPayments = useMemo(
    () =>
      (data?.payments || []).filter((p) => p.status === "AWAITING_APPROVAL"),
    [data]
  );

  const filteredContacts = useMemo(() => {
    const list = data?.beneficiaries || [];
    const q = sendSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (b) =>
        b.tradingName.toLowerCase().includes(q) ||
        b.airportIcao.toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q) ||
        b.defaultCurrency.toLowerCase().includes(q)
    );
  }, [data, sendSearch]);

  const filteredReceipts = useMemo(() => {
    const list = data?.transactions || [];
    return list.filter((tx) => {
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
  }, [data, receiptFilter, receiptSearch]);

  const handleQuickSendTo = (beneficiaryId: string) => {
    setSelectedRecipientId(beneficiaryId);
    setSentSuccessTx(null);
    setActiveTab("send");
  };

  const handleSendPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecipient) {
      showToast("error", "Pick a recipient first.");
      return;
    }
    const numericAmount = Number(sendAmount);
    if (!numericAmount || numericAmount <= 0) {
      showToast("error", "Enter an amount greater than $0.");
      return;
    }

    setSubmitting(true);
    try {
      const supportsXrpl =
        selectedRecipient.supportedRails.includes("XRPL_BRIDGE");
      const chosenRail: SettlementRail =
        sendSpeed === "INSTANT" && supportsXrpl ? "XRPL_BRIDGE" : "SWIFT_GPI";

      const res = await fetch("/api/platform", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_PAYMENT",
          beneficiaryId: selectedRecipient.id,
          sourceCurrency: "USD",
          destinationCurrency: selectedRecipient.defaultCurrency,
          sourceAmount: numericAmount.toFixed(2),
          settlementRail: chosenRail,
          aircraftTailNumber: sendTail.trim() || "N789AS",
          airportIcao: selectedRecipient.airportIcao,
          memoText:
            sendNote.trim() ||
            `Payment to ${selectedRecipient.tradingName} (${selectedRecipient.airportIcao})`,
          forceImmediateAuthorizedExecution: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Payment failed");
      }

      await loadState();
      const refreshed = await fetch("/api/platform", { cache: "no-store" });
      const freshJson: PlatformState = await refreshed.json();
      setData(freshJson);
      const matchedTx = freshJson.transactions.find(
        (t) => t.paymentId === json.payment.id
      );
      setSentSuccessTx(matchedTx || freshJson.transactions[0] || null);
      setSendNote("");
      showToast("success", "Payment sent & receipt saved!");
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Could not send payment."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleReceivePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(receiveAmount);
    if (!receiveSender.trim()) {
      showToast("error", "Enter who sent the payment.");
      return;
    }
    if (!numericAmount || numericAmount <= 0) {
      showToast("error", "Enter an amount greater than $0.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/platform", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RECEIVE_PAYMENT",
          senderName: receiveSender.trim(),
          amount: numericAmount.toFixed(2),
          currency: receiveCurrency,
          airportIcao: receiveAirport.trim() || "KJFK",
          memoText:
            receiveNote.trim() ||
            `Incoming aviation payment from ${receiveSender.trim()}`,
          settlementRail: "XRPL_BRIDGE",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Could not record incoming payment");
      }
      await loadState();
      setReceiveSender("");
      setReceiveNote("");
      setSelectedReceipt(json.transaction);
      showToast("success", "Payment received & receipt saved!");
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Failed to save receipt."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprovePending = async (paymentId: string) => {
    setSubmitting(true);
    try {
      const res = await fetch("/api/platform", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPROVE_OR_REJECT_PAYMENT",
          paymentId,
          decision: "APPROVED",
          comment: "Approved via AeroSettle Mobile.",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Approval failed");
      await loadState();
      showToast("success", "Approved & receipt added to Records.");
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Approval failed."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContactName.trim()) {
      showToast("error", "Enter a partner name.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/platform", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_BENEFICIARY",
          legalName: newContactName.trim(),
          tradingName: newContactName.trim(),
          airportIcao: (newContactAirport.trim() || "KJFK").toUpperCase(),
          defaultCurrency: newContactCurrency,
          supportedRails: ["XRPL_BRIDGE", "SWIFT_GPI"],
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not add contact");
      await loadState();
      setSelectedRecipientId(json.beneficiary.id);
      setNewContactName("");
      setNewContactAirport("");
      setShowAddContact(false);
      showToast("success", "Aviation contact added!");
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Could not add contact."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetDemo = async () => {
    setSubmitting(true);
    try {
      await fetch("/api/platform", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RESET_DEMO_DATA" }),
      });
      setSentSuccessTx(null);
      await loadState();
      showToast("success", "Demo records reset.");
    } finally {
      setSubmitting(false);
    }
  };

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
    a.download = `AeroSettle_All_Receipts_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportReceiptsJson = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            company: data?.company.legalName,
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
    a.download = `AeroSettle_All_Receipts_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#e5e5ea]">
        <div className="w-full sm:w-[420px] h-screen sm:h-[820px] bg-[#F2F2F7] sm:rounded-[44px] sm:border-[8px] sm:border-[#1c1c1e] flex flex-col items-center justify-center p-8 shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-600 to-[#007AFF] flex items-center justify-center shadow-lg mb-4 animate-pulse">
            <Plane className="w-7 h-7 text-white" />
          </div>
          <p className="text-[17px] font-semibold text-slate-900">
            AeroSettle
          </p>
          <p className="text-[13px] text-slate-500 mt-1">
            Loading your aviation wallet...
          </p>
        </div>
      </div>
    );
  }

  const primaryWalletAddr =
    data.wallets?.[0]?.classicAddress || "rAtlasGlobalTreasury9921XRPkL8mN2";

  return (
    <div className="min-h-screen w-full flex items-center justify-center sm:py-6 sm:px-4 bg-gradient-to-b from-[#e5e5ea] to-[#d1d1d6]">
      {/* iPhone App Shell */}
      <div className="relative w-full sm:max-w-[430px] min-h-screen sm:min-h-[820px] sm:max-h-[880px] bg-[#F2F2F7] sm:rounded-[46px] sm:border-[9px] sm:border-[#1c1c1e] sm:shadow-[0_30px_80px_-15px_rgba(0,0,0,0.35)] flex flex-col overflow-hidden">
        {/* Desktop iPhone Dynamic Island & Status Bar */}
        <div className="hidden sm:flex items-center justify-between px-7 pt-3 pb-1 bg-[#F2F2F7]/90 backdrop-blur-xl z-20 shrink-0">
          <span className="text-[13px] font-semibold tracking-tight text-slate-900">
            9:41
          </span>
          <div className="w-28 h-7 rounded-full bg-black flex items-center justify-center gap-1.5 px-3">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span className="text-[10px] font-medium text-white/90 tracking-tight">
              AeroSettle
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800">
            <span>5G</span>
            <div className="w-5 h-2.5 rounded-[3px] border border-slate-800 p-[1px] flex items-center">
              <div className="w-full h-full bg-slate-900 rounded-[1px]" />
            </div>
          </div>
        </div>

        {/* Sticky Frosted Header */}
        <header className="px-5 pt-3 pb-3 bg-[#F2F2F7]/85 backdrop-blur-xl border-b border-black/[0.04] flex items-center justify-between z-10 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-600 via-indigo-600 to-[#007AFF] flex items-center justify-center shadow-sm">
              <Plane className="w-4 h-4 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="text-[18px] font-bold tracking-tight text-slate-900">
                  {activeTab === "home" && "AeroSettle"}
                  {activeTab === "send" && "Send Money"}
                  {activeTab === "receive" && "Receive & Record"}
                  {activeTab === "receipts" && "All Receipts"}
                </h1>
                <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-emerald-100 text-emerald-700">
                  Demo
                </span>
              </div>
              <p className="text-[11px] text-slate-500 font-medium">
                {data.company.tradingName.replace(" (DEMO DATA)", "")} •{" "}
                {data.company.primaryHubAirport}
              </p>
            </div>
          </div>

          <button
            onClick={handleResetDemo}
            disabled={submitting}
            title="Reset demo records"
            className="w-8 h-8 rounded-full bg-white shadow-sm border border-black/5 flex items-center justify-center text-slate-600 hover:text-slate-900 active:scale-95 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${submitting ? "animate-spin" : ""}`} />
          </button>
        </header>

        {/* Floating iOS Toast */}
        {toast && (
          <div className="absolute top-16 left-4 right-4 z-40 pointer-events-none flex justify-center">
            <div
              className={`px-4 py-2.5 rounded-full shadow-lg text-[13px] font-semibold flex items-center gap-2 backdrop-blur-xl ${
                toast.type === "success"
                  ? "bg-slate-900/90 text-white"
                  : "bg-rose-600/95 text-white"
              }`}
            >
              {toast.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <X className="w-4 h-4 text-white shrink-0" />
              )}
              <span>{toast.text}</span>
            </div>
          </div>
        )}

        {/* Scrollable Content Area */}
        <main className="flex-1 overflow-y-auto px-4 pt-4 pb-28 space-y-5 no-scrollbar">
          {/* ================= HOME TAB ================= */}
          {activeTab === "home" && (
            <>
              {/* Apple Wallet Style Balance Card */}
              <div className="rounded-[26px] p-5 text-white bg-gradient-to-br from-[#0f172a] via-[#2e1065] to-[#4c1d95] shadow-lg relative overflow-hidden">
                <div className="absolute -right-8 -top-8 w-36 h-36 rounded-full bg-white/10 blur-2xl pointer-events-none" />
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-white/75 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Aviation Operating Balance
                  </span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/15 text-white">
                    Instant XRPL
                  </span>
                </div>

                <p className="text-[34px] font-bold tracking-tight tabular-nums mt-2">
                  ${formatUsd(data.treasuryAccounts?.[0]?.availableBalance || data.kpis.totalTreasuryUsd)}
                </p>

                <div className="grid grid-cols-2 gap-2.5 mt-4 pt-3.5 border-t border-white/15 text-[12px]">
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
                </div>
              </div>

              {/* Zelle-Style Big Quick Actions */}
              <div className="grid grid-cols-3 gap-3">
                <button
                  onClick={() => {
                    setSentSuccessTx(null);
                    setActiveTab("send");
                  }}
                  className="bg-white rounded-[22px] py-4 px-2 flex flex-col items-center gap-2 shadow-sm border border-black/[0.04] active:scale-[0.97] transition"
                >
                  <div className="w-12 h-12 rounded-full bg-gradient-to-br from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-sm">
                    <ArrowUpRight className="w-6 h-6" />
                  </div>
                  <span className="text-[13px] font-semibold text-slate-900">
                    Send
                  </span>
                </button>

                <button
                  onClick={() => setActiveTab("receive")}
                  className="bg-white rounded-[22px] py-4 px-2 flex flex-col items-center gap-2 shadow-sm border border-black/[0.04] active:scale-[0.97] transition"
                >
                  <div className="w-12 h-12 rounded-full bg-[#007AFF] text-white flex items-center justify-center shadow-sm">
                    <ArrowDownLeft className="w-6 h-6" />
                  </div>
                  <span className="text-[13px] font-semibold text-slate-900">
                    Receive
                  </span>
                </button>

                <button
                  onClick={() => setActiveTab("receipts")}
                  className="bg-white rounded-[22px] py-4 px-2 flex flex-col items-center gap-2 shadow-sm border border-black/[0.04] active:scale-[0.97] transition"
                >
                  <div className="w-12 h-12 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-sm">
                    <Receipt className="w-5 h-5" />
                  </div>
                  <span className="text-[13px] font-semibold text-slate-900">
                    Receipts
                  </span>
                </button>
              </div>

              {/* Quick Send Contacts Carousel */}
              <div>
                <div className="flex items-center justify-between px-1 mb-2.5">
                  <h2 className="text-[15px] font-bold text-slate-900">
                    Quick Send
                  </h2>
                  <button
                    onClick={() => {
                      setShowAddContact(true);
                      setActiveTab("send");
                    }}
                    className="text-[13px] font-semibold text-[#007AFF] flex items-center gap-0.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Partner
                  </button>
                </div>

                <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
                  {data.beneficiaries
                    .filter((b) => b.sanctionsStatus === "CLEARED")
                    .map((ben, idx) => (
                      <button
                        key={ben.id}
                        onClick={() => handleQuickSendTo(ben.id)}
                        className="shrink-0 w-[76px] flex flex-col items-center gap-1.5 group active:scale-95 transition"
                      >
                        <div
                          className={`w-14 h-14 rounded-full flex items-center justify-center font-bold text-[15px] shadow-sm border border-black/5 ${
                            AVATAR_COLORS[idx % AVATAR_COLORS.length]
                          }`}
                        >
                          {getInitials(ben.tradingName)}
                        </div>
                        <span className="text-[11px] font-semibold text-slate-800 truncate w-full text-center">
                          {ben.tradingName.split(" ")[0]}
                        </span>
                        <span className="text-[10px] font-medium text-slate-400 -mt-1">
                          {ben.airportIcao}
                        </span>
                      </button>
                    ))}
                </div>
              </div>

              {/* Pending Approval Alert (If Any) */}
              {pendingPayments.length > 0 && (
                <div className="bg-white rounded-[22px] p-4 shadow-sm border border-amber-200/80 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-amber-700">
                      <Clock className="w-3.5 h-3.5" />
                      Waiting for Your Approval
                    </span>
                    <span className="text-[11px] font-semibold text-slate-400">
                      {pendingPayments.length} pending
                    </span>
                  </div>
                  {pendingPayments.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-3 pt-1"
                    >
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold text-slate-900 truncate">
                          {p.beneficiaryName}
                        </p>
                        <p className="text-[12px] text-slate-500">
                          ${formatUsd(p.usdEquivalent)} • {p.airportIcao}
                        </p>
                      </div>
                      <button
                        onClick={() => handleApprovePending(p.id)}
                        disabled={submitting}
                        className="shrink-0 px-3.5 py-2 rounded-full bg-violet-600 hover:bg-violet-700 text-white text-[12px] font-semibold active:scale-95 transition"
                      >
                        Approve & Pay
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Recent Receipts List */}
              <div>
                <div className="flex items-center justify-between px-1 mb-2.5">
                  <h2 className="text-[15px] font-bold text-slate-900">
                    Recent Receipts
                  </h2>
                  <button
                    onClick={() => setActiveTab("receipts")}
                    className="text-[13px] font-semibold text-[#007AFF] flex items-center gap-0.5"
                  >
                    See All ({data.transactions.length})
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="bg-white rounded-[24px] overflow-hidden shadow-sm border border-black/[0.04] divide-y divide-slate-100">
                  {data.transactions.slice(0, 5).map((tx) => {
                    const isRec = tx.direction === "RECEIVED";
                    return (
                      <button
                        key={tx.id}
                        onClick={() => setSelectedReceipt(tx)}
                        className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 active:bg-slate-100 transition text-left"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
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
                            <p className="text-[14px] font-semibold text-slate-900 truncate">
                              {isRec ? tx.senderName : tx.recipientName}
                            </p>
                            <p className="text-[12px] text-slate-500 truncate">
                              {isRec ? "Received" : "Sent"} • {tx.airportIcao} •{" "}
                              {formatShortDate(tx.settledAt || tx.createdAt)}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p
                            className={`text-[14px] font-bold tabular-nums ${
                              isRec ? "text-emerald-600" : "text-slate-900"
                            }`}
                          >
                            {isRec ? "+" : "-"}${formatUsd(tx.usdEquivalent)}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            Receipt
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* ================= SEND TAB (ZELLE FLOW) ================= */}
          {activeTab === "send" && (
            <>
              {sentSuccessTx ? (
                <div className="bg-white rounded-[28px] p-6 text-center shadow-sm border border-black/[0.04] space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>
                  <div>
                    <h2 className="text-[22px] font-bold text-slate-900">
                      Money Sent!
                    </h2>
                    <p className="text-[14px] text-slate-500 mt-1">
                      ${formatUsd(sentSuccessTx.usdEquivalent)} sent to{" "}
                      <span className="font-semibold text-slate-800">
                        {sentSuccessTx.recipientName}
                      </span>
                    </p>
                    <p className="text-[12px] font-mono text-slate-400 mt-2">
                      Receipt #{sentSuccessTx.transactionReference}
                    </p>
                  </div>

                  <div className="space-y-2.5 pt-2">
                    <button
                      onClick={() => setSelectedReceipt(sentSuccessTx)}
                      className="w-full py-3.5 rounded-2xl bg-[#007AFF] hover:bg-[#0066d6] text-white font-semibold text-[15px] active:scale-[0.98] transition"
                    >
                      View & Save Receipt
                    </button>
                    <button
                      onClick={() => setSentSuccessTx(null)}
                      className="w-full py-3.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-[15px] active:scale-[0.98] transition"
                    >
                      Send Another Payment
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSendPayment} className="space-y-4">
                  {/* Recipient Picker Card */}
                  <div className="bg-white rounded-[24px] p-4 shadow-sm border border-black/[0.04] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] font-bold text-slate-900">
                        1. Who are you paying?
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAddContact((v) => !v)}
                        className="text-[12px] font-semibold text-[#007AFF] flex items-center gap-0.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {showAddContact ? "Cancel" : "New Contact"}
                      </button>
                    </div>

                    {showAddContact ? (
                      <div className="p-3 rounded-2xl bg-[#F2F2F7] space-y-2.5">
                        <input
                          type="text"
                          placeholder="Company or Partner Name"
                          value={newContactName}
                          onChange={(e) => setNewContactName(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white text-[14px] outline-none border border-black/5"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder="Airport (e.g. KLAX)"
                            value={newContactAirport}
                            onChange={(e) =>
                              setNewContactAirport(e.target.value)
                            }
                            className="w-full px-3.5 py-2.5 rounded-xl bg-white text-[14px] uppercase outline-none border border-black/5"
                          />
                          <select
                            value={newContactCurrency}
                            onChange={(e) =>
                              setNewContactCurrency(e.target.value)
                            }
                            className="w-full px-3 py-2.5 rounded-xl bg-white text-[14px] outline-none border border-black/5"
                          >
                            <option value="USD">USD ($)</option>
                            <option value="EUR">EUR (€)</option>
                            <option value="GBP">GBP (£)</option>
                            <option value="AED">AED</option>
                            <option value="SGD">SGD</option>
                            <option value="BRL">BRL</option>
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={handleAddContact}
                          disabled={submitting}
                          className="w-full py-2.5 rounded-xl bg-[#007AFF] text-white font-semibold text-[13px]"
                        >
                          Save Aviation Contact
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="relative">
                          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            placeholder="Search airline, fuel, airport..."
                            value={sendSearch}
                            onChange={(e) => setSendSearch(e.target.value)}
                            className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-[#F2F2F7] text-[14px] outline-none placeholder:text-slate-400"
                          />
                        </div>

                        <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 -mx-1 px-1">
                          {filteredContacts.map((b, idx) => {
                            const isSelected = b.id === selectedRecipientId;
                            const isCleared = b.sanctionsStatus === "CLEARED";
                            return (
                              <button
                                key={b.id}
                                type="button"
                                disabled={!isCleared}
                                onClick={() => setSelectedRecipientId(b.id)}
                                className={`w-full py-2.5 px-2 rounded-xl flex items-center justify-between gap-3 text-left transition ${
                                  isSelected
                                    ? "bg-violet-50"
                                    : "hover:bg-slate-50"
                                } ${!isCleared ? "opacity-50" : ""}`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div
                                    className={`w-9 h-9 rounded-full flex items-center justify-center text-[12px] font-bold shrink-0 ${
                                      AVATAR_COLORS[idx % AVATAR_COLORS.length]
                                    }`}
                                  >
                                    {getInitials(b.tradingName)}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-[13px] font-semibold text-slate-900 truncate">
                                      {b.tradingName}
                                    </p>
                                    <p className="text-[11px] text-slate-500">
                                      {b.airportIcao} • {b.city} •{" "}
                                      {b.defaultCurrency}
                                    </p>
                                  </div>
                                </div>
                                {isSelected ? (
                                  <div className="w-6 h-6 rounded-full bg-violet-600 text-white flex items-center justify-center shrink-0">
                                    <Check className="w-3.5 h-3.5" />
                                  </div>
                                ) : !isCleared ? (
                                  <span className="text-[10px] font-semibold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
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

                  {/* Amount Input Card */}
                  <div className="bg-white rounded-[24px] p-5 shadow-sm border border-black/[0.04] text-center space-y-3">
                    <span className="text-[13px] font-bold text-slate-900 block text-left">
                      2. How much? (USD)
                    </span>

                    <div className="flex items-center justify-center gap-1 py-1">
                      <span className="text-[32px] font-bold text-slate-400">
                        $
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="1"
                        value={sendAmount}
                        onChange={(e) => setSendAmount(e.target.value)}
                        className="w-48 text-center text-[42px] font-bold tracking-tight text-slate-900 outline-none tabular-nums bg-transparent"
                        placeholder="0.00"
                      />
                    </div>

                    {selectedRecipient && estimatedConverted && (
                      <p className="text-[13px] font-medium text-violet-700 bg-violet-50 py-1.5 px-3 rounded-full inline-block">
                        They receive{" "}
                        {selectedRecipient.defaultCurrency}{" "}
                        {estimatedConverted}
                      </p>
                    )}

                    <div className="flex flex-wrap justify-center gap-2 pt-1">
                      {["5000", "25000", "50000", "100000"].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setSendAmount(preset)}
                          className={`px-3 py-1.5 rounded-full text-[12px] font-semibold transition ${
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

                  {/* Note & Speed */}
                  <div className="bg-white rounded-[24px] p-4 shadow-sm border border-black/[0.04] space-y-3">
                    <span className="text-[13px] font-bold text-slate-900 block">
                      3. Add a note & send
                    </span>

                    <input
                      type="text"
                      placeholder="What's this for? (e.g. Jet Fuel at Dubai)"
                      value={sendNote}
                      onChange={(e) => setSendNote(e.target.value)}
                      className="w-full px-3.5 py-3 rounded-xl bg-[#F2F2F7] text-[14px] outline-none placeholder:text-slate-400"
                    />

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setSendSpeed("INSTANT")}
                        className={`py-2.5 px-3 rounded-xl text-[12px] font-semibold flex items-center justify-center gap-1.5 border transition ${
                          sendSpeed === "INSTANT"
                            ? "bg-violet-50 border-violet-300 text-violet-800"
                            : "bg-[#F2F2F7] border-transparent text-slate-600"
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Instant (~15s)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSendSpeed("WIRE")}
                        className={`py-2.5 px-3 rounded-xl text-[12px] font-semibold flex items-center justify-center gap-1.5 border transition ${
                          sendSpeed === "WIRE"
                            ? "bg-slate-900 border-slate-900 text-white"
                            : "bg-[#F2F2F7] border-transparent text-slate-600"
                        }`}
                      >
                        Bank Wire
                      </button>
                    </div>

                    <div className="flex items-center justify-between text-[12px] text-slate-500 px-1">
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
                    disabled={submitting || !selectedRecipient}
                    className="w-full py-4 rounded-[22px] bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 disabled:opacity-50 text-white font-bold text-[16px] shadow-md flex items-center justify-center gap-2 active:scale-[0.98] transition"
                  >
                    <Send className="w-4 h-4" />
                    {submitting
                      ? "Sending..."
                      : `Send $${formatUsd(sendAmount || 0)}`}
                  </button>
                </form>
              )}
            </>
          )}

          {/* ================= RECEIVE TAB ================= */}
          {activeTab === "receive" && (
            <div className="space-y-4">
              {/* Your AeroSettle Receive Tag Card */}
              <div className="bg-white rounded-[24px] p-5 shadow-sm border border-black/[0.04] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-bold uppercase tracking-wider text-slate-400">
                    Your AeroSettle Pay Tag
                  </span>
                  <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                    Ready to Receive
                  </span>
                </div>

                <div>
                  <p className="text-[20px] font-bold text-slate-900">
                    @atlasglobal • {data.company.primaryHubAirport}
                  </p>
                  <p className="text-[12px] text-slate-500 mt-0.5">
                    Share this tag or address to receive instant aviation
                    settlements and automatic receipts.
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

              {/* Record Incoming Payment & Receipt */}
              <form
                onSubmit={handleReceivePayment}
                className="bg-white rounded-[24px] p-5 shadow-sm border border-black/[0.04] space-y-4"
              >
                <div>
                  <h2 className="text-[16px] font-bold text-slate-900">
                    Receive Payment & Save Receipt
                  </h2>
                  <p className="text-[12px] text-slate-500 mt-0.5">
                    Record an incoming payment from a partner to create an
                    official receipt in your history.
                  </p>
                </div>

                {/* Quick Sender Pills */}
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Lufthansa Codeshare",
                    "Emirates SkyCargo",
                    "Delta Charter Ops",
                    "Signature Flight Support",
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setReceiveSender(preset)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition ${
                        receiveSender === preset
                          ? "bg-[#007AFF] text-white"
                          : "bg-[#F2F2F7] text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                <div className="space-y-2.5">
                  <input
                    type="text"
                    placeholder="Who paid you? (Airline, Charter, FBO...)"
                    value={receiveSender}
                    onChange={(e) => setReceiveSender(e.target.value)}
                    className="w-full px-3.5 py-3 rounded-xl bg-[#F2F2F7] text-[14px] outline-none placeholder:text-slate-400"
                  />

                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      placeholder="Amount"
                      value={receiveAmount}
                      onChange={(e) => setReceiveAmount(e.target.value)}
                      className="col-span-2 px-3.5 py-3 rounded-xl bg-[#F2F2F7] text-[16px] font-bold tabular-nums outline-none"
                    />
                    <select
                      value={receiveCurrency}
                      onChange={(e) => setReceiveCurrency(e.target.value)}
                      className="px-3 py-3 rounded-xl bg-[#F2F2F7] text-[14px] font-semibold outline-none"
                    >
                      <option value="USD">USD</option>
                      <option value="EUR">EUR</option>
                      <option value="GBP">GBP</option>
                      <option value="AED">AED</option>
                      <option value="SGD">SGD</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      placeholder="Airport (KJFK)"
                      value={receiveAirport}
                      onChange={(e) => setReceiveAirport(e.target.value)}
                      className="px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] text-[13px] uppercase outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Note (e.g. Charter deposit)"
                      value={receiveNote}
                      onChange={(e) => setReceiveNote(e.target.value)}
                      className="col-span-2 px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] text-[13px] outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-2xl bg-[#007AFF] hover:bg-[#0066d6] disabled:opacity-50 text-white font-bold text-[15px] shadow-sm flex items-center justify-center gap-2 active:scale-[0.98] transition"
                >
                  <ArrowDownLeft className="w-4 h-4" />
                  {submitting
                    ? "Saving Receipt..."
                    : "Receive Payment & Get Receipt"}
                </button>
              </form>
            </div>
          )}

          {/* ================= RECEIPTS TAB ================= */}
          {activeTab === "receipts" && (
            <div className="space-y-4">
              {/* Search & Segmented Control */}
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search receipts, partners, airports..."
                    value={receiptSearch}
                    onChange={(e) => setReceiptSearch(e.target.value)}
                    className="w-full pl-9 pr-4 py-2.5 rounded-2xl bg-white text-[14px] shadow-sm border border-black/[0.04] outline-none placeholder:text-slate-400"
                  />
                </div>

                {/* iOS Segmented Control */}
                <div className="p-1 rounded-2xl bg-black/[0.06] grid grid-cols-3 gap-1">
                  {(["ALL", "SENT", "RECEIVED"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setReceiptFilter(tab)}
                      className={`py-1.5 rounded-xl text-[13px] font-semibold transition ${
                        receiptFilter === tab
                          ? "bg-white text-slate-900 shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {tab === "ALL"
                        ? "All"
                        : tab === "SENT"
                          ? "Sent"
                          : "Received"}
                    </button>
                  ))}
                </div>

                {/* Export All Records Row */}
                <div className="flex items-center justify-between px-1">
                  <span className="text-[12px] font-semibold text-slate-500">
                    {filteredReceipts.length} Receipt Record
                    {filteredReceipts.length === 1 ? "" : "s"}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={exportReceiptsCsv}
                      className="px-3 py-1.5 rounded-full bg-white text-[12px] font-semibold text-slate-700 shadow-sm border border-black/5 flex items-center gap-1 hover:bg-slate-50"
                    >
                      <Download className="w-3 h-3 text-[#007AFF]" />
                      CSV
                    </button>
                    <button
                      onClick={exportReceiptsJson}
                      className="px-3 py-1.5 rounded-full bg-white text-[12px] font-semibold text-slate-700 shadow-sm border border-black/5 flex items-center gap-1 hover:bg-slate-50"
                    >
                      <Download className="w-3 h-3 text-violet-600" />
                      JSON
                    </button>
                  </div>
                </div>
              </div>

              {/* All Receipts List */}
              <div className="bg-white rounded-[24px] overflow-hidden shadow-sm border border-black/[0.04] divide-y divide-slate-100">
                {filteredReceipts.length === 0 ? (
                  <div className="p-8 text-center text-[13px] text-slate-500">
                    No matching receipts found.
                  </div>
                ) : (
                  filteredReceipts.map((tx) => {
                    const isRec = tx.direction === "RECEIVED";
                    const isPending = tx.status !== "COMPLETED";
                    return (
                      <button
                        key={tx.id}
                        onClick={() => setSelectedReceipt(tx)}
                        className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 active:bg-slate-100 transition text-left"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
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
                            <p className="text-[14px] font-semibold text-slate-900 truncate">
                              {isRec ? tx.senderName : tx.recipientName}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {tx.transactionReference} • {tx.airportIcao} •{" "}
                              {formatShortDate(tx.settledAt || tx.createdAt)}
                            </p>
                            {tx.memoText && (
                              <p className="text-[11px] text-slate-400 truncate">
                                {tx.memoText}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <p
                            className={`text-[14px] font-bold tabular-nums ${
                              isRec ? "text-emerald-600" : "text-slate-900"
                            }`}
                          >
                            {isRec ? "+" : "-"}${formatUsd(tx.usdEquivalent)}
                          </p>
                          <p className="text-[11px] font-medium text-[#007AFF]">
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
          )}
        </main>

        {/* iOS Frosted Glass Bottom Tab Bar */}
        <nav className="absolute bottom-0 inset-x-0 bg-white/85 backdrop-blur-xl border-t border-black/[0.06] px-4 pt-2 pb-5 sm:pb-6 grid grid-cols-4 gap-1 z-20">
          {(
            [
              { id: "home", label: "Home", icon: Home },
              { id: "send", label: "Send", icon: Send },
              { id: "receive", label: "Receive", icon: ArrowDownLeft },
              { id: "receipts", label: "Receipts", icon: Receipt },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  if (item.id === "send") setSentSuccessTx(null);
                  setActiveTab(item.id);
                }}
                className={`flex flex-col items-center gap-1 py-1 rounded-xl transition ${
                  active
                    ? "text-violet-700"
                    : "text-slate-400 hover:text-slate-600"
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 1.9} />
                  {item.id === "receipts" && data.transactions.length > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 px-1 min-w-[16px] h-4 rounded-full bg-[#007AFF] text-white text-[9px] font-bold flex items-center justify-center">
                      {data.transactions.length}
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-semibold">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Digital Receipt Sheet Modal */}
        <ReceiptSheetModal
          transaction={selectedReceipt}
          onClose={() => setSelectedReceipt(null)}
        />
      </div>
    </div>
  );
}
