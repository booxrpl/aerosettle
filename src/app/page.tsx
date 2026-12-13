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
  Landmark,
  LogOut,
  Plane,
  Plus,
  Receipt,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  User,
  Wallet,
  X,
} from "lucide-react";
import { formatDecimalCurrency } from "@/lib/decimal";
import {
  AviationCategory,
  BeneficiaryRecord,
  CompanyRecord,
  PaymentRecord,
  PaymentRequestRecord,
  PublicTenantAccountRecord,
  SettlementRail,
  TransactionLedgerRecord,
  VerificationStatus,
} from "@/types/aerosettle";
import { ReceiptSheetModal } from "@/components/ReceiptSheetModal";
import { CoinbaseBankView } from "@/components/CoinbaseBankView";
import {
  AuthGateView,
  OneTimeWalletSecret,
} from "@/components/AuthGateView";
import { SeedBackupModal } from "@/components/SeedBackupModal";
import { CustomerProfileView } from "@/components/CustomerProfileView";
import { AdminPortalView } from "@/components/AdminPortalView";

type AppTab = "home" | "send" | "receive" | "bank" | "receipts" | "profile";

interface PeerProfile {
  id: string;
  fullName: string;
  companyName: string;
  payTag: string;
  homeAirportIcao: string;
  aviationCategory: AviationCategory;
  defaultCurrency: string;
  classicAddress: string;
  kybStatus: VerificationStatus;
}

interface PlatformState {
  isDemoEnvironment: boolean;
  currentUser: PublicTenantAccountRecord;
  company: CompanyRecord;
  beneficiaries: BeneficiaryRecord[];
  peerProfiles: PeerProfile[];
  payments: PaymentRecord[];
  paymentRequests?: PaymentRequestRecord[];
  transactions: TransactionLedgerRecord[];
  treasuryAccounts?: Array<{
    id: string;
    currency: string;
    availableBalance: string;
  }>;
  wallets: Array<{
    id: string;
    label: string;
    classicAddress: string;
    publicKey?: string;
    algorithm?: string;
  }>;
  fxRates: Record<string, string>;
  effectiveRates?: Record<string, string>;
  kpis: {
    totalVolumeUsd: string;
    totalPaymentsSentUsd: string;
    totalPaymentsReceivedUsd: string;
    completedPaymentsCount: number;
    pendingPaymentsCount: number;
    averageSettlementSec: number;
    totalTreasuryUsd: string;
    operatingBalanceUsd: string;
  };
}

type RecipientSelection =
  | { kind: "PEER"; peer: PeerProfile }
  | { kind: "SUPPLIER"; supplier: BeneficiaryRecord };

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

export default function AeroSettleApp() {
  // Mandatory Auth Gate State
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionUser, setSessionUser] =
    useState<PublicTenantAccountRecord | null>(null);
  const [oneTimeWalletSecret, setOneTimeWalletSecret] =
    useState<OneTimeWalletSecret | null>(null);

  // Customer App State
  const [data, setData] = useState<PlatformState | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>("home");
  const [selectedReceipt, setSelectedReceipt] =
    useState<TransactionLedgerRecord | null>(null);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Send state (Zelle-style: Members + Aviation Suppliers)
  const [sendSearch, setSendSearch] = useState("");
  const [sendScope, setSendScope] = useState<"ALL" | "MEMBERS" | "SUPPLIERS">(
    "ALL"
  );
  const [selectedTarget, setSelectedTarget] = useState<{
    kind: "PEER" | "SUPPLIER";
    id: string;
  } | null>(null);
  const [sendAmount, setSendAmount] = useState("2500");
  const [sendNote, setSendNote] = useState("");
  const [sendTail, setSendTail] = useState("N789AS");
  const [sendSpeed, setSendSpeed] = useState<"INSTANT" | "WIRE">("INSTANT");
  const [sentSuccessTx, setSentSuccessTx] =
    useState<TransactionLedgerRecord | null>(null);

  // Add Contact quick panel
  const [showAddContact, setShowAddContact] = useState(false);
  const [newContactName, setNewContactName] = useState("");
  const [newContactCountry, setNewContactCountry] = useState("Bahamas");
  const [newContactAirport, setNewContactAirport] = useState("MYNN");
  const [newContactCurrency, setNewContactCurrency] = useState("BSD");

  // Receive / Payment Request state (Requires Sender Approval)
  const [requestPayer, setRequestPayer] = useState("");
  const [requestPayerUserId, setRequestPayerUserId] = useState<string>("");
  const [requestAmount, setRequestAmount] = useState("1500");
  const [requestCurrency, setRequestCurrency] = useState("USD");
  const [requestAirport, setRequestAirport] = useState("MYNN");
  const [requestNote, setRequestNote] = useState("");
  const [copiedTag, setCopiedTag] = useState(false);

  // Receipts filter state
  const [receiptFilter, setReceiptFilter] = useState<
    "ALL" | "SENT" | "RECEIVED"
  >("ALL");
  const [receiptSearch, setReceiptSearch] = useState("");
  const [bankMode, setBankMode] = useState<"DEPOSIT" | "WITHDRAW">("DEPOSIT");

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3400);
  };

  const loadState = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/platform", { cache: "no-store" });
      if (res.status === 401) {
        setSessionUser(null);
        setData(null);
        return;
      }
      if (!res.ok) throw new Error("Failed to load AeroSettle");
      const json: PlatformState = await res.json();
      setData(json);
      if (json.currentUser) {
        setSessionUser(json.currentUser);
      }
      if (!selectedTarget && json.beneficiaries.length > 0) {
        const firstVerified =
          json.beneficiaries.find((b) => b.sanctionsStatus === "CLEARED") ||
          json.beneficiaries[0];
        setSelectedTarget({ kind: "SUPPLIER", id: firstVerified.id });
      }
    } catch {
      showToast("error", "Could not connect to AeroSettle server.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const initSession = async () => {
      try {
        const res = await fetch("/api/auth/session", { cache: "no-store" });
        const json = await res.json();
        if (json.authenticated && json.user) {
          setSessionUser(json.user);
          if (json.user.tenantType === "CUSTOMER") {
            await loadState();
          }
        }
      } catch {
        // remain on auth gate
      } finally {
        setCheckingSession(false);
      }
    };
    initSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAuthenticated = async (
    user: PublicTenantAccountRecord,
    secret?: OneTimeWalletSecret
  ) => {
    setSessionUser(user);
    setActiveTab("home");
    setSelectedTarget(null);
    setSentSuccessTx(null);
    if (secret) {
      setOneTimeWalletSecret(secret);
      return;
    }
    if (user.tenantType === "CUSTOMER") {
      await loadState();
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setSessionUser(null);
    setOneTimeWalletSecret(null);
    setData(null);
    setSelectedTarget(null);
    setActiveTab("home");
  };

  const resolvedRecipient: RecipientSelection | null = useMemo(() => {
    if (!data || !selectedTarget) return null;
    if (selectedTarget.kind === "PEER") {
      const peer = (data.peerProfiles || []).find(
        (p) => p.id === selectedTarget.id
      );
      return peer ? { kind: "PEER", peer } : null;
    }
    const sup = data.beneficiaries.find((b) => b.id === selectedTarget.id);
    return sup ? { kind: "SUPPLIER", supplier: sup } : null;
  }, [data, selectedTarget]);

  // Calculate live $0-fee quote preview for Customer without exposing internal company margin
  const sendQuotePreview = useMemo(() => {
    if (!resolvedRecipient || !data) return null;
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

  const pendingPayments = useMemo(
    () =>
      (data?.payments || []).filter((p) => p.status === "AWAITING_APPROVAL"),
    [data]
  );

  const pendingRequests = useMemo(
    () =>
      (data?.paymentRequests || []).filter(
        (r) => r.status === "PENDING_SENDER_APPROVAL"
      ),
    [data]
  );

  const filteredContacts = useMemo(() => {
    const q = sendSearch.trim().toLowerCase();
    const peers =
      sendScope === "SUPPLIERS"
        ? []
        : (data?.peerProfiles || []).filter((p) => {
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
        : (data?.beneficiaries || []).filter((b) => {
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

  const handleQuickSendToSupplier = (beneficiaryId: string) => {
    setSelectedTarget({ kind: "SUPPLIER", id: beneficiaryId });
    setSentSuccessTx(null);
    setActiveTab("send");
  };

  const handleQuickSendToPeer = (peerId: string) => {
    setSelectedTarget({ kind: "PEER", id: peerId });
    setSentSuccessTx(null);
    setActiveTab("send");
  };

  const handleSendPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvedRecipient) {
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

      const refreshed = await fetch("/api/platform", { cache: "no-store" });
      const freshJson: PlatformState = await refreshed.json();
      setData(freshJson);
      if (freshJson.currentUser) setSessionUser(freshJson.currentUser);
      const matchedTx = freshJson.transactions.find(
        (t) => t.paymentId === json.payment.id
      );
      setSentSuccessTx(matchedTx || freshJson.transactions[0] || null);
      setSendNote("");
      showToast("success", "Sent with $0 fee & receipt saved!");
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Could not send payment."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendPaymentRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(requestAmount);
    if (!requestPayer.trim() && !requestPayerUserId) {
      showToast("error", "Enter or choose the sender who needs to approve.");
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
          action: "CREATE_PAYMENT_REQUEST",
          payerUserId: requestPayerUserId || undefined,
          payerName: requestPayer.trim(),
          amount: numericAmount.toFixed(2),
          currency: requestCurrency,
          airportIcao: requestAirport.trim() || "MYNN",
          memoText:
            requestNote.trim() ||
            `Payment request to ${requestPayer.trim()}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Could not create request");
      }
      await loadState();
      setRequestPayer("");
      setRequestPayerUserId("");
      setRequestNote("");
      showToast(
        "success",
        "Request sent! Waiting for sender approval before funds move."
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Failed to send request."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSenderRequestDecision = async (
    requestId: string,
    decision: "APPROVED" | "DECLINED"
  ) => {
    setSubmitting(true);
    try {
      const res = await fetch("/api/platform", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPROVE_OR_DECLINE_REQUEST",
          requestId,
          decision,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to process request");
      }
      await loadState();
      if (decision === "APPROVED" && json.transaction) {
        setSelectedReceipt(json.transaction);
        showToast("success", "Sender approved! Payment settled & receipt saved.");
      } else {
        showToast("success", "Request declined by sender. No funds moved.");
      }
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Action failed."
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
          comment: "Approved by sender via AeroSettle.",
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
      await loadState();
      setSelectedTarget({ kind: "SUPPLIER", id: json.beneficiary.id });
      setNewContactName("");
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
            company: data?.company.legalName,
            payTag: sessionUser?.payTag,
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

  // 1. Session Boot Loader
  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#0a1929] text-white flex flex-col items-center justify-center p-8">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-600 to-[#0052FF] flex items-center justify-center shadow-lg mb-4 animate-pulse">
          <Plane className="w-7 h-7 text-white" />
        </div>
        <p className="text-[18px] font-bold">AeroSettle</p>
        <p className="text-[13px] text-slate-400 mt-1">
          Verifying authenticated session...
        </p>
      </div>
    );
  }

  // 2. Mandatory Login Gate
  if (!sessionUser) {
    return <AuthGateView onAuthenticated={handleAuthenticated} />;
  }

  // 3. One-Time Non-Custodial XRPL Family Seed Ceremony (right after registration)
  if (oneTimeWalletSecret) {
    return (
      <SeedBackupModal
        user={sessionUser}
        walletSecret={oneTimeWalletSecret}
        onConfirmed={async (updatedUser) => {
          setSessionUser(updatedUser);
          setOneTimeWalletSecret(null);
          if (updatedUser.tenantType === "CUSTOMER") {
            await loadState();
          }
        }}
      />
    );
  }

  // 4. ADMIN Tenant Portal (Dark-Navy Sidebar + Spread Profit Analytics)
  if (sessionUser.tenantType === "ADMIN") {
    return <AdminPortalView user={sessionUser} onLogout={handleLogout} />;
  }

  // 5. CUSTOMER Tenant Workspace Loading
  if (loading || !data) {
    return (
      <div className="min-h-screen bg-[#F2F2F7] flex flex-col items-center justify-center p-8">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-600 to-[#0052FF] flex items-center justify-center shadow-lg mb-4 animate-pulse">
          <Plane className="w-7 h-7 text-white" />
        </div>
        <p className="text-[18px] font-bold text-slate-900">AeroSettle</p>
        <p className="text-[13px] text-slate-500 mt-1">
          Loading {sessionUser.companyName} ({sessionUser.payTag})...
        </p>
      </div>
    );
  }

  const primaryWalletAddr = sessionUser.wallet.classicAddress;
  const operatingBalanceUsd = data.kpis.operatingBalanceUsd || "0.00";

  const navItems: Array<{
    id: AppTab;
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    badge?: number;
  }> = [
    { id: "home", label: "Home", icon: Home },
    { id: "send", label: "Send", icon: Send },
    {
      id: "receive",
      label: "Receive",
      icon: ArrowDownLeft,
      badge: pendingRequests.length > 0 ? pendingRequests.length : undefined,
    },
    { id: "bank", label: "Bank", icon: Landmark },
    {
      id: "receipts",
      label: "Receipts",
      icon: Receipt,
      badge: data.transactions.length,
    },
    { id: "profile", label: "Profile", icon: User },
  ];

  const totalPendingCount = pendingRequests.length + pendingPayments.length;

  return (
    <div className="min-h-screen bg-[#F2F2F7] text-slate-900 flex flex-col">
      {/* Frosted iOS-Style Website Header */}
      <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-black/[0.06]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <button
            onClick={() => setActiveTab("home")}
            className="flex items-center gap-3 text-left min-w-0"
          >
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-600 via-indigo-600 to-[#0052FF] flex items-center justify-center shadow-sm shrink-0">
              <Plane className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[18px] font-bold tracking-tight text-slate-900">
                  AeroSettle
                </span>
                <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-emerald-100 text-emerald-700">
                  $0 Fee
                </span>
              </div>
              <p className="text-[11px] text-slate-500 font-medium hidden sm:block truncate">
                {sessionUser.companyName} • {sessionUser.homeAirportIcao}
              </p>
            </div>
          </button>

          {/* Desktop & iPad Segmented Pill Navigation */}
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-1 p-1 rounded-full bg-[#F2F2F7] border border-black/[0.05]"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    if (item.id === "send") setSentSuccessTx(null);
                    setActiveTab(item.id);
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-[13px] font-semibold flex items-center gap-1.5 transition ${
                    active
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 ${active ? "text-violet-600" : ""}`}
                  />
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[11px] font-bold ${
                        item.id === "receive"
                          ? "bg-amber-100 text-amber-700"
                          : "bg-[#007AFF]/10 text-[#007AFF]"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setActiveTab("profile")}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F2F2F7] hover:bg-slate-200/80 text-slate-800 text-[12px] font-mono font-semibold transition"
              title="Open Profile & Non-Custodial XRPL Wallet"
            >
              <Wallet className="w-3.5 h-3.5 text-violet-600" />
              {sessionUser.payTag}
            </button>
            <button
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 text-[12px] font-semibold flex items-center gap-1.5 active:scale-95 transition"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Floating Toast */}
      {toast && (
        <div className="fixed top-20 inset-x-0 z-50 pointer-events-none flex justify-center px-4">
          <div
            className={`px-4 py-2.5 rounded-full shadow-lg text-[13px] font-semibold flex items-center gap-2 backdrop-blur-xl ${
              toast.type === "success"
                ? "bg-slate-900/95 text-white"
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

      {/* Main Responsive Content Container */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-28 md:pb-12">
        {/* ================= HOME TAB ================= */}
        {activeTab === "home" && (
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
                      onClick={() => setActiveTab("profile")}
                      className="font-mono font-semibold text-blue-300 hover:text-white mt-0.5 truncate block w-full text-left"
                    >
                      {primaryWalletAddr.slice(0, 8)}...
                    </button>
                  </div>
                </div>

                {/* Coinbase Business In & Out Pill Buttons */}
                <div className="grid grid-cols-2 gap-2.5 mt-4">
                  <button
                    onClick={() => {
                      setBankMode("DEPOSIT");
                      setActiveTab("bank");
                    }}
                    className="py-2.5 px-3 rounded-2xl bg-white/15 hover:bg-white/25 text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 backdrop-blur-sm transition"
                  >
                    <Plus className="w-4 h-4" />
                    Deposit In
                  </button>
                  <button
                    onClick={() => {
                      setBankMode("WITHDRAW");
                      setActiveTab("bank");
                    }}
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
                      Tap <strong>Deposit In</strong> to fund your operating
                      balance and start sending $0-fee aviation transfers.
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setBankMode("DEPOSIT");
                      setActiveTab("bank");
                    }}
                    className="shrink-0 px-3 py-1.5 rounded-full bg-[#0052FF] text-white text-[12px] font-semibold"
                  >
                    Deposit
                  </button>
                </div>
              )}

              {/* Zelle-Style Action Buttons */}
              <div className="grid grid-cols-4 gap-2.5">
                <button
                  onClick={() => {
                    setSentSuccessTx(null);
                    setActiveTab("send");
                  }}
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
                  onClick={() => setActiveTab("receive")}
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
                  onClick={() => {
                    setBankMode("DEPOSIT");
                    setActiveTab("bank");
                  }}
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
                  onClick={() => setActiveTab("receipts")}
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
                    onClick={() => {
                      setShowAddContact(true);
                      setActiveTab("send");
                    }}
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
                      onClick={() => handleQuickSendToPeer(peer.id)}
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
                        onClick={() => handleQuickSendToSupplier(ben.id)}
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
                                handleSenderRequestDecision(req.id, "DECLINED")
                              }
                              disabled={submitting}
                              className="px-3 py-2 rounded-full bg-white text-slate-700 border border-slate-200 text-[12px] font-semibold hover:bg-slate-50 transition"
                            >
                              Decline
                            </button>
                            <button
                              onClick={() =>
                                handleSenderRequestDecision(req.id, "APPROVED")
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
                        onClick={() => handleApprovePending(p.id)}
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
                    onClick={() => setActiveTab("receipts")}
                    className="text-[13px] font-semibold text-[#007AFF] hover:underline flex items-center gap-0.5 shrink-0"
                  >
                    See All ({data.transactions.length})
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {data.transactions.length === 0 ? (
                  <div className="p-8 text-center text-[13px] text-slate-500">
                    No receipts yet for {sessionUser.payTag}. Deposit via Bank
                    or send your first transfer to generate a digital receipt.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {data.transactions.slice(0, 6).map((tx) => {
                      const isRec = tx.direction === "RECEIVED";
                      return (
                        <button
                          key={tx.id}
                          onClick={() => setSelectedReceipt(tx)}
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
                                {isRec ? "Received" : "Sent"} • {tx.airportIcao}{" "}
                                • {formatShortDate(tx.settledAt || tx.createdAt)}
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
        )}

        {/* ================= SEND TAB (P2P MEMBERS + SUPPLIERS) ================= */}
        {activeTab === "send" && (
          <div className="max-w-4xl mx-auto">
            {sentSuccessTx ? (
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
                    onClick={() => setSelectedReceipt(sentSuccessTx)}
                    className="w-full py-3.5 rounded-2xl bg-[#007AFF] hover:bg-[#0066d6] text-white font-semibold text-[15px] active:scale-[0.98] transition"
                  >
                    View & Save Receipt
                  </button>
                  <button
                    onClick={() => setSentSuccessTx(null)}
                    className="w-full py-3.5 rounded-2xl bg-[#F2F2F7] hover:bg-slate-200 text-slate-800 font-semibold text-[15px] active:scale-[0.98] transition"
                  >
                    Send Another Payment
                  </button>
                </div>
              </div>
            ) : (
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
                      onClick={() => setShowAddContact((v) => !v)}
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
                          onChange={(e) =>
                            setNewContactCurrency(e.target.value)
                          }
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
                        {(["ALL", "MEMBERS", "SUPPLIERS"] as const).map(
                          (sc) => (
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
                          )
                        )}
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
                                setSelectedTarget({ kind: "PEER", id: peer.id })
                              }
                              className={`w-full py-3 px-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition ${
                                isSelected
                                  ? "bg-violet-50"
                                  : "hover:bg-slate-50"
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
                                setSelectedTarget({
                                  kind: "SUPPLIER",
                                  id: b.id,
                                })
                              }
                              className={`w-full py-3 px-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition ${
                                isSelected
                                  ? "bg-violet-50"
                                  : "hover:bg-slate-50"
                              } ${!isCleared ? "opacity-50" : ""}`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  className={`w-10 h-10 rounded-full flex items-center justify-center text-[13px] font-bold shrink-0 ${
                                    AVATAR_COLORS[
                                      (idx + 2) % AVATAR_COLORS.length
                                    ]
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
                      <span className="text-[34px] font-bold text-slate-400">
                        $
                      </span>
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
                          <span className="text-slate-500">
                            Guaranteed FX Rate
                          </span>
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
            )}
          </div>
        )}

        {/* ================= RECEIVE / REQUEST TAB ================= */}
        {activeTab === "receive" && (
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
                    When you send a payment request, the sender must approve it
                    first before funds move or a receipt is finalized.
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
                    No pending requests. Send a request to see it wait here
                    until the sender approves.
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
                                    handleSenderRequestDecision(
                                      req.id,
                                      "DECLINED"
                                    )
                                  }
                                  disabled={submitting}
                                  className="px-2.5 py-1.5 rounded-full bg-white text-slate-700 text-[11px] font-semibold border border-black/5"
                                >
                                  Decline
                                </button>
                                <button
                                  onClick={() =>
                                    handleSenderRequestDecision(
                                      req.id,
                                      "APPROVED"
                                    )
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
                  Request from a registered AeroSettle @paytag or aviation
                  partner. The sender must approve before any funds move.
                </p>
              </div>

              {/* Quick Peer & Partner Pills */}
              <div className="flex flex-wrap gap-2">
                {(data.peerProfiles || []).map((peer) => (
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
                disabled={submitting}
                className="w-full py-4 rounded-2xl bg-[#007AFF] hover:bg-[#0066d6] disabled:opacity-50 text-white font-bold text-[15px] shadow-sm flex items-center justify-center gap-2 active:scale-[0.98] transition"
              >
                <ArrowDownLeft className="w-4 h-4" />
                {submitting
                  ? "Sending Request..."
                  : "Send Request for Sender Approval"}
              </button>
            </form>
          </div>
        )}

        {/* ================= BANK / COINBASE BUSINESS TAB ================= */}
        {activeTab === "bank" && (
          <CoinbaseBankView
            availableBalance={operatingBalanceUsd}
            initialMode={bankMode}
            onCompleted={async (tx, msg) => {
              await loadState();
              setSelectedReceipt(tx);
              showToast("success", msg);
            }}
            onError={(msg) => showToast("error", msg)}
          />
        )}

        {/* ================= RECEIPTS TAB ================= */}
        {activeTab === "receipts" && (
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
                    {tab === "ALL"
                      ? "All"
                      : tab === "SENT"
                        ? "Sent"
                        : "Received"}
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
                      onClick={() => setSelectedReceipt(tx)}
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
        )}

        {/* ================= PROFILE & NON-CUSTODIAL WALLET TAB ================= */}
        {activeTab === "profile" && (
          <CustomerProfileView
            user={sessionUser}
            onUserUpdated={(updated) => {
              setSessionUser(updated);
              loadState();
            }}
            onLogout={handleLogout}
            onToast={showToast}
          />
        )}
      </main>

      {/* Mobile / iPhone Frosted Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 bg-white/85 backdrop-blur-xl border-t border-black/[0.06] px-1 pt-2 pb-5 grid grid-cols-6 gap-1 z-30"
      >
        {navItems.map((item) => {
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
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`absolute -top-1.5 -right-2.5 px-1 min-w-[16px] h-4 rounded-full text-white text-[9px] font-bold flex items-center justify-center ${
                      item.id === "receive" ? "bg-amber-500" : "bg-[#007AFF]"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-semibold">{item.label}</span>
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
  );
}
