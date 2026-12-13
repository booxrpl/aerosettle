"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowDownLeft,
  CheckCircle2,
  Home,
  Landmark,
  LogOut,
  Plane,
  Receipt,
  Send,
  User,
  Wallet,
  X,
} from "lucide-react";
import {
  PublicTenantAccountRecord,
  TransactionLedgerRecord,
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
import { AppTab, PlatformState } from "@/components/customer/types";
import { CustomerHomeView } from "@/components/customer/CustomerHomeView";
import { CustomerSendView } from "@/components/customer/CustomerSendView";
import { CustomerReceiveView } from "@/components/customer/CustomerReceiveView";
import { CustomerReceiptsView } from "@/components/customer/CustomerReceiptsView";

export default function AeroSettleApp() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionUser, setSessionUser] =
    useState<PublicTenantAccountRecord | null>(null);
  const [oneTimeWalletSecret, setOneTimeWalletSecret] =
    useState<OneTimeWalletSecret | null>(null);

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

  const [selectedTarget, setSelectedTarget] = useState<{
    kind: "PEER" | "SUPPLIER";
    id: string;
  } | null>(null);
  const [showAddContact, setShowAddContact] = useState(false);
  const [sentSuccessTx, setSentSuccessTx] =
    useState<TransactionLedgerRecord | null>(null);
  const [bankMode, setBankMode] = useState<"DEPOSIT" | "WITHDRAW">("DEPOSIT");

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3400);
  };

  const loadState = async (): Promise<PlatformState | null> => {
    setLoading(true);
    try {
      const res = await fetch("/api/platform", { cache: "no-store" });
      if (res.status === 401) {
        setSessionUser(null);
        setData(null);
        return null;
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
      return json;
    } catch {
      showToast("error", "Could not connect to AeroSettle server.");
      return null;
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

  if (!sessionUser) {
    return <AuthGateView onAuthenticated={handleAuthenticated} />;
  }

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

  if (sessionUser.tenantType === "ADMIN") {
    return <AdminPortalView user={sessionUser} onLogout={handleLogout} />;
  }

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

  return (
    <div className="min-h-screen bg-[#F2F2F7] text-slate-900 flex flex-col">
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

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-28 md:pb-12">
        {activeTab === "home" && (
          <CustomerHomeView
            data={data}
            sessionUser={sessionUser}
            operatingBalanceUsd={operatingBalanceUsd}
            primaryWalletAddr={primaryWalletAddr}
            pendingRequests={pendingRequests}
            pendingPayments={pendingPayments}
            submitting={submitting}
            onNavigate={(tab, opts) => {
              if (tab === "send") setSentSuccessTx(null);
              if (opts?.bankMode) setBankMode(opts.bankMode);
              if (opts?.openAddContact !== undefined) {
                setShowAddContact(opts.openAddContact);
              }
              setActiveTab(tab);
            }}
            onQuickSendToPeer={(peerId) => {
              setSelectedTarget({ kind: "PEER", id: peerId });
              setSentSuccessTx(null);
              setActiveTab("send");
            }}
            onQuickSendToSupplier={(beneficiaryId) => {
              setSelectedTarget({ kind: "SUPPLIER", id: beneficiaryId });
              setSentSuccessTx(null);
              setActiveTab("send");
            }}
            onSenderRequestDecision={handleSenderRequestDecision}
            onApprovePending={handleApprovePending}
            onInspectReceipt={(tx) => setSelectedReceipt(tx)}
          />
        )}

        {activeTab === "send" && (
          <CustomerSendView
            data={data}
            operatingBalanceUsd={operatingBalanceUsd}
            selectedTarget={selectedTarget}
            onSelectTarget={(target) => setSelectedTarget(target)}
            showAddContact={showAddContact}
            onToggleAddContact={(open) => setShowAddContact(open)}
            onPaymentSent={async (paymentId) => {
              const fresh = await loadState();
              const matchedTx = fresh?.transactions.find(
                (t) => t.paymentId === paymentId
              );
              setSentSuccessTx(matchedTx || fresh?.transactions[0] || null);
              showToast("success", "Sent with $0 fee & receipt saved!");
            }}
            onContactAdded={async (beneficiaryId) => {
              await loadState();
              setSelectedTarget({ kind: "SUPPLIER", id: beneficiaryId });
              showToast("success", "Aviation contact added!");
            }}
            onInspectReceipt={(tx) => setSelectedReceipt(tx)}
            onToast={showToast}
            sentSuccessTx={sentSuccessTx}
            onClearSuccess={() => setSentSuccessTx(null)}
          />
        )}

        {activeTab === "receive" && (
          <CustomerReceiveView
            sessionUser={sessionUser}
            primaryWalletAddr={primaryWalletAddr}
            peerProfiles={data.peerProfiles || []}
            pendingRequests={pendingRequests}
            submitting={submitting}
            onSenderRequestDecision={handleSenderRequestDecision}
            onRequestCreated={async () => {
              await loadState();
            }}
            onToast={showToast}
          />
        )}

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

        {activeTab === "receipts" && (
          <CustomerReceiptsView
            transactions={data.transactions}
            companyLegalName={data.company.legalName}
            payTag={sessionUser.payTag}
            onInspectReceipt={(tx) => setSelectedReceipt(tx)}
          />
        )}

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

      <ReceiptSheetModal
        transaction={selectedReceipt}
        onClose={() => setSelectedReceipt(null)}
      />
    </div>
  );
}
