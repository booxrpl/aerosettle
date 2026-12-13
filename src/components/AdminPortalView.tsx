"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Check,
  DollarSign,
  Download,
  History,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plane,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Sliders,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import {
  AuditLogRecord,
  PublicTenantAccountRecord,
  TransactionLedgerRecord,
  VerificationStatus,
  XrplNetworkMode,
} from "@/types/aerosettle";
import { ReceiptSheetModal } from "@/components/ReceiptSheetModal";

type AdminSectionId = "analytics" | "spreads" | "customers" | "ledger" | "audit";

interface AdminDashboardPayload {
  xrplNetworkMode: XrplNetworkMode;
  summary: {
    totalSpreadProfitUsd: string;
    totalSettledVolumeUsd: string;
    weightedAvgSpreadBps: number;
    totalTransactionsCount: number;
    totalCustomersCount: number;
    activeCustomersCount: number;
    verifiedKybCount: number;
    totalCustomerBalancesUsd: string;
    totalPlatformWalletsCount: number;
  };
  profitByCorridor: Array<{
    currency: string;
    txCount: number;
    volumeUsd: string;
    spreadProfitUsd: string;
    effectiveSpreadBps: number;
    defaultSpreadBps: number;
    sharePct: number;
  }>;
  profitByCustomer: Array<{
    accountId: string;
    fullName: string;
    companyName: string;
    payTag: string;
    email: string;
    classicAddress: string;
    operatingBalanceUsd: string;
    kybStatus: VerificationStatus;
    status: "ACTIVE" | "SUSPENDED";
    txCount: number;
    volumeUsd: string;
    spreadProfitUsd: string;
  }>;
  spreadConfig: Array<{
    currency: string;
    defaultBps: number;
    currentBps: number;
    isOverridden: boolean;
  }>;
  accounts: PublicTenantAccountRecord[];
  transactions: TransactionLedgerRecord[];
  auditLogs: AuditLogRecord[];
}

interface AdminPortalViewProps {
  user: PublicTenantAccountRecord;
  onLogout: () => void;
}

function formatUsd(val: string | number): string {
  return Number(val || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function AdminPortalView({ user, onLogout }: AdminPortalViewProps) {
  const [section, setSection] = useState<AdminSectionId>("analytics");
  const [data, setData] = useState<AdminDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [spreadDrafts, setSpreadDrafts] = useState<Record<string, string>>({});
  const [customerSearch, setCustomerSearch] = useState("");
  const [ledgerSearch, setLedgerSearch] = useState("");
  const [selectedTx, setSelectedTx] = useState<TransactionLedgerRecord | null>(
    null
  );

  // Create Admin Modal
  const [showCreateAdmin, setShowCreateAdmin] = useState(false);
  const [newAdminName, setNewAdminName] = useState("");
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [newAdminPassword, setNewAdminPassword] = useState("");

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3600);
  };

  const loadAdminData = async () => {
    try {
      const res = await fetch("/api/admin", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load admin analytics.");
      const json: AdminDashboardPayload = await res.json();
      setData(json);
      const initialDrafts: Record<string, string> = {};
      for (const sc of json.spreadConfig) {
        initialDrafts[sc.currency] = String(sc.currentBps);
      }
      setSpreadDrafts(initialDrafts);
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Could not load admin data."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdminData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredAccounts = useMemo(() => {
    const list = data?.accounts || [];
    const q = customerSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (a) =>
        a.fullName.toLowerCase().includes(q) ||
        a.companyName.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.payTag.toLowerCase().includes(q) ||
        a.wallet.classicAddress.toLowerCase().includes(q)
    );
  }, [data, customerSearch]);

  const filteredLedger = useMemo(() => {
    const list = data?.transactions || [];
    const q = ledgerSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (t) =>
        t.transactionReference.toLowerCase().includes(q) ||
        t.senderName.toLowerCase().includes(q) ||
        t.recipientName.toLowerCase().includes(q) ||
        (t.customerPayTag || "").toLowerCase().includes(q) ||
        t.destinationCurrency.toLowerCase().includes(q)
    );
  }, [data, ledgerSearch]);

  const handleSaveSpread = async (currency: string) => {
    const bpsVal = Number(spreadDrafts[currency]);
    if (Number.isNaN(bpsVal) || bpsVal < 0 || bpsVal > 1000) {
      showToast("error", "Spread must be between 0 and 1000 bps.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_SPREAD_BPS",
          currency,
          spreadBps: Math.round(bpsVal),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update spread.");
      await loadAdminData();
      showToast("success", `Updated ${currency} spread to ${Math.round(bpsVal)} bps.`);
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Failed to update spread."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleResetSpreads = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RESET_SPREAD_DEFAULTS" }),
      });
      if (!res.ok) throw new Error("Failed to reset spreads.");
      await loadAdminData();
      showToast("success", "Restored all currency spreads to defaults.");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Reset failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateAccount = async (
    accountId: string,
    updates: {
      status?: "ACTIVE" | "SUSPENDED";
      kybStatus?: VerificationStatus;
    }
  ) => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_ACCOUNT_STATUS",
          accountId,
          ...updates,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update account.");
      await loadAdminData();
      showToast("success", "Account governance updated.");
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Account update failed."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_ADMIN_ACCOUNT",
          fullName: newAdminName,
          email: newAdminEmail,
          password: newAdminPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to create admin.");
      setShowCreateAdmin(false);
      setNewAdminName("");
      setNewAdminEmail("");
      setNewAdminPassword("");
      await loadAdminData();
      showToast("success", `Provisioned Admin account ${json.account.email}.`);
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Could not create admin."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleResetDemoData = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RESET_DEMO_DATA" }),
      });
      if (!res.ok) throw new Error("Failed to reset demo data.");
      await loadAdminData();
      showToast("success", "Demo database reset.");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Reset failed.");
    } finally {
      setBusy(false);
    }
  };

  const exportSpreadReportCsv = () => {
    if (!data) return;
    const headers = [
      "TxRef",
      "CustomerPayTag",
      "Sender",
      "Recipient",
      "SourceCurrency",
      "DestCurrency",
      "VolumeUSD",
      "SpreadBps",
      "SpreadProfitUSD",
      "Rail",
      "Status",
      "CreatedAt",
    ];
    const rows = data.transactions.map((t) =>
      [
        t.transactionReference,
        t.customerPayTag || "",
        `"${t.senderName.replace(/"/g, '""')}"`,
        `"${t.recipientName.replace(/"/g, '""')}"`,
        t.sourceCurrency,
        t.destinationCurrency,
        t.usdEquivalent,
        t.spreadBps ?? 0,
        t.spreadRevenueUsd ?? "0.00",
        t.settlementRail,
        t.status,
        t.createdAt,
      ].join(",")
    );
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `AeroSettle_Admin_Spread_Profits_${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const navItems: Array<{
    id: AdminSectionId;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string | number;
  }> = [
    {
      id: "analytics",
      label: "Spread Profits & Analytics",
      subtitle: "Company FX revenue & margins",
      icon: BarChart3,
    },
    {
      id: "spreads",
      label: "FX Spread Settings",
      subtitle: "Live basis-point pricing",
      icon: Sliders,
    },
    {
      id: "customers",
      label: "Customer Tenants",
      subtitle: "Profiles, public wallets & KYB",
      icon: Users,
      badge: data?.summary.totalCustomersCount,
    },
    {
      id: "ledger",
      label: "Global Ledger",
      subtitle: "Cross-tenant settlement feed",
      icon: Receipt,
      badge: data?.summary.totalTransactionsCount,
    },
    {
      id: "audit",
      label: "Audit & Governance",
      subtitle: "SHA-256 chain & admin controls",
      icon: History,
    },
  ];

  const activeNav = navItems.find((i) => i.id === section) || navItems[0];

  if (loading || !data) {
    return (
      <div className="min-h-screen bg-[#0a1929] text-white flex flex-col items-center justify-center p-6">
        <div className="w-12 h-12 rounded-2xl bg-blue-600/20 border border-blue-400/40 flex items-center justify-center mb-4 animate-pulse">
          <Plane className="w-6 h-6 text-blue-400" />
        </div>
        <h1 className="text-lg font-bold">AeroSettle Admin Command Portal</h1>
        <p className="text-xs text-slate-400 font-mono mt-1">
          Loading company spread profit analytics & tenant directory...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-100 text-slate-900 relative">
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-sm md:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Dark-Navy Left Navigation Panel */}
      <aside
        aria-label="Admin Navigation Panel"
        className={`fixed md:sticky top-0 left-0 z-50 h-screen bg-[#0a1929] text-white flex flex-col justify-between shrink-0 border-r border-slate-800 transition-all duration-200 overflow-y-auto ${
          sidebarCollapsed ? "w-72 md:w-20" : "w-72"
        } ${
          mobileNavOpen
            ? "translate-x-0 shadow-2xl"
            : "-translate-x-full md:translate-x-0"
        }`}
      >
        <div>
          <div className="p-4 border-b border-slate-800/90 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
                <Plane className="w-5 h-5 text-white" />
              </div>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-base tracking-tight truncate">
                      AEROSETTLE
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                      ADMIN
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 truncate">
                    Company Analytics & Spreads
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSidebarCollapsed((v) => !v)}
              className="hidden md:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80"
              aria-label="Toggle sidebar"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-white"
              aria-label="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-3 space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition ${
                    active
                      ? "bg-blue-600 text-white shadow-sm"
                      : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    {!sidebarCollapsed && (
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">
                          {item.label}
                        </div>
                        <div
                          className={`text-[11px] truncate ${
                            active ? "text-blue-100" : "text-slate-400"
                          }`}
                        >
                          {item.subtitle}
                        </div>
                      </div>
                    )}
                  </div>
                  {!sidebarCollapsed && item.badge !== undefined && (
                    <span
                      className={`ml-2 px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-3.5 border-t border-slate-800/80 space-y-2.5 text-xs bg-[#071320]">
          {!sidebarCollapsed && (
            <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
              <div className="text-[11px] text-slate-400">Admin Session:</div>
              <div className="font-semibold text-white truncate">
                {user.fullName}
              </div>
              <div className="font-mono text-[10px] text-blue-400 truncate">
                {user.email}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-rose-600/80 text-slate-200 hover:text-white text-xs font-semibold flex items-center justify-center gap-2 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            {!sidebarCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 sticky top-0 z-30 shadow-sm">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="md:hidden p-2 rounded-lg border border-slate-200 text-slate-700"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-base font-bold text-slate-900">
                {activeNav.label}
              </h1>
              <p className="text-xs text-slate-500">{activeNav.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={loadAdminData}
              disabled={busy}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={exportSpreadReportCsv}
              className="px-3.5 py-1.5 rounded-lg bg-[#0a1929] hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export Spread CSV
            </button>
          </div>
        </header>

        {toast && (
          <div
            className={`mx-6 mt-4 p-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
              toast.type === "error"
                ? "bg-rose-50 border-rose-200 text-rose-800"
                : "bg-emerald-50 border-emerald-200 text-emerald-900"
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="underline ml-4"
            >
              Close
            </button>
          </div>
        )}

        <main className="p-6 flex-1 space-y-6 max-w-[1520px] w-full mx-auto">
          {/* ================= 1. SPREAD PROFITS & ANALYTICS ================= */}
          {section === "analytics" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-[#0a1929] text-white rounded-xl p-5 border border-slate-800 shadow-sm">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>Total Company Spread Profit</span>
                    <DollarSign className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="text-2xl font-bold font-mono text-emerald-400 mt-2">
                    +${formatUsd(data.summary.totalSpreadProfitUsd)}
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    Captured from international FX spreads ($0 customer fees)
                  </p>
                </div>

                <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-sm">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Total Settled Volume</span>
                    <TrendingUp className="w-4 h-4 text-blue-600" />
                  </div>
                  <div className="text-2xl font-bold font-mono text-slate-900 mt-2">
                    ${formatUsd(data.summary.totalSettledVolumeUsd)}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {data.summary.totalTransactionsCount} total ledger records
                  </p>
                </div>

                <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-sm">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Weighted Avg FX Spread</span>
                    <BarChart3 className="w-4 h-4 text-violet-600" />
                  </div>
                  <div className="text-2xl font-bold font-mono text-slate-900 mt-2">
                    {data.summary.weightedAvgSpreadBps} bps
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {(data.summary.weightedAvgSpreadBps / 100).toFixed(2)}%
                    effective margin across volume
                  </p>
                </div>

                <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-sm">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Customer Tenants & Wallets</span>
                    <Users className="w-4 h-4 text-slate-700" />
                  </div>
                  <div className="text-2xl font-bold font-mono text-slate-900 mt-2">
                    {data.summary.totalCustomersCount} Customers
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    ${formatUsd(data.summary.totalCustomerBalancesUsd)} total
                    customer balances
                  </p>
                </div>
              </div>

              {/* Corridor Profit Breakdown & Customer Profit Table */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Spread Profit by Corridor Currency
                    </h2>
                    <p className="text-xs text-slate-500">
                      Company revenue earned per destination currency corridor
                    </p>
                  </div>

                  <div className="space-y-3 text-xs">
                    {data.profitByCorridor.map((row) => (
                      <div
                        key={row.currency}
                        className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold font-mono text-slate-900">
                            USD → {row.currency} ({row.txCount} tx •{" "}
                            {row.effectiveSpreadBps} bps avg)
                          </span>
                          <span className="font-mono font-bold text-emerald-700">
                            +${formatUsd(row.spreadProfitUsd)}
                          </span>
                        </div>
                        <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            style={{ width: `${Math.max(4, row.sharePct)}%` }}
                            className="h-full bg-blue-600"
                          />
                        </div>
                        <div className="flex justify-between text-[11px] text-slate-500 font-mono">
                          <span>Volume: ${formatUsd(row.volumeUsd)}</span>
                          <span>{row.sharePct}% of spread profit</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                  <div className="px-6 py-4 border-b border-slate-200">
                    <h2 className="text-sm font-bold text-slate-900">
                      Spread Profit by Customer Tenant
                    </h2>
                    <p className="text-xs text-slate-500">
                      Per-customer settled volume & company spread profit
                    </p>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                          <th className="py-3 px-4">Customer</th>
                          <th className="py-3 px-4 text-right">Volume</th>
                          <th className="py-3 px-4 text-right">
                            Spread Profit
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {data.profitByCustomer.map((c) => (
                          <tr key={c.accountId} className="hover:bg-slate-50">
                            <td className="py-3 px-4">
                              <div className="font-semibold text-slate-900">
                                {c.companyName}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500">
                                {c.payTag} • {c.txCount} tx
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-slate-800">
                              ${formatUsd(c.volumeUsd)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                              +${formatUsd(c.spreadProfitUsd)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= 2. LIVE FX SPREAD SETTINGS ================= */}
          {section === "spreads" && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Live FX Spread Basis-Point Configuration
                  </h2>
                  <p className="text-xs text-slate-500">
                    Changes immediately apply to all new customer quotes and
                    settlements (100 bps = 1.00%).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetSpreads}
                  disabled={busy}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-slate-700"
                >
                  Reset All to Defaults
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                      <th className="py-3 px-4">Currency</th>
                      <th className="py-3 px-4">Default Spread</th>
                      <th className="py-3 px-4">Active Spread (bps)</th>
                      <th className="py-3 px-4">Margin %</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.spreadConfig.map((sc) => {
                      const draftNum = Number(spreadDrafts[sc.currency] ?? sc.currentBps);
                      return (
                        <tr key={sc.currency} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">
                            {sc.currency}
                            {sc.isOverridden && (
                              <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px]">
                                CUSTOM
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-500">
                            {sc.defaultBps} bps
                          </td>
                          <td className="py-3 px-4">
                            <input
                              type="number"
                              min={0}
                              max={1000}
                              value={spreadDrafts[sc.currency] ?? String(sc.currentBps)}
                              onChange={(e) =>
                                setSpreadDrafts((prev) => ({
                                  ...prev,
                                  [sc.currency]: e.target.value,
                                }))
                              }
                              className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono font-semibold text-slate-900"
                            />
                          </td>
                          <td className="py-3 px-4 font-mono font-semibold text-blue-700">
                            {Number.isNaN(draftNum)
                              ? "0.00"
                              : (draftNum / 100).toFixed(2)}
                            %
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleSaveSpread(sc.currency)}
                              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold inline-flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Save
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= 3. CUSTOMER TENANTS & WALLETS ================= */}
          {section === "customers" && (
            <div className="space-y-4">
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[240px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Search profiles, @paytag, email, XRPL r-address..."
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateAdmin(true)}
                  className="px-4 py-2 rounded-lg bg-[#0a1929] hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create Admin
                </button>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                        <th className="py-3 px-4">Tenant & Profile</th>
                        <th className="py-3 px-4">Public XRPL Wallet</th>
                        <th className="py-3 px-4 text-right">Balance (USD)</th>
                        <th className="py-3 px-4">KYB Status</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Governance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredAccounts.map((acc) => (
                        <tr key={acc.id} className="hover:bg-slate-50">
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900">
                                {acc.companyName}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold ${
                                  acc.tenantType === "ADMIN"
                                    ? "bg-slate-900 text-white"
                                    : "bg-blue-50 text-blue-700 border border-blue-200"
                                }`}
                              >
                                {acc.tenantType}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {acc.fullName} •{" "}
                              <span className="font-mono">{acc.payTag}</span> •{" "}
                              {acc.email}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-mono text-slate-800">
                              {acc.wallet.classicAddress}
                            </div>
                            <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                              <ShieldCheck className="w-3 h-3 text-emerald-600" />
                              Non-Custodial (Seed never stored)
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900">
                            ${formatUsd(acc.operatingBalanceUsd)}
                          </td>
                          <td className="py-3.5 px-4">
                            <select
                              aria-label={`KYB status for ${acc.payTag}`}
                              value={acc.kybStatus}
                              disabled={busy}
                              onChange={(e) =>
                                handleUpdateAccount(acc.id, {
                                  kybStatus: e.target
                                    .value as VerificationStatus,
                                })
                              }
                              className="px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-semibold"
                            >
                              <option value="VERIFIED">VERIFIED</option>
                              <option value="PENDING_KYB">PENDING_KYB</option>
                              <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                              <option value="RESTRICTED">RESTRICTED</option>
                            </select>
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-semibold ${
                                acc.status === "ACTIVE"
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : "bg-rose-50 text-rose-700 border border-rose-200"
                              }`}
                            >
                              {acc.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            {acc.id !== user.id && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handleUpdateAccount(acc.id, {
                                    status:
                                      acc.status === "ACTIVE"
                                        ? "SUSPENDED"
                                        : "ACTIVE",
                                  })
                                }
                                className={`px-2.5 py-1 rounded font-semibold border ${
                                  acc.status === "ACTIVE"
                                    ? "border-rose-300 text-rose-700 hover:bg-rose-50"
                                    : "border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                                }`}
                              >
                                {acc.status === "ACTIVE"
                                  ? "Suspend"
                                  : "Activate"}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================= 4. GLOBAL TRANSACTION LEDGER ================= */}
          {section === "ledger" && (
            <div className="space-y-4">
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Search global ledger by ref, customer @paytag, recipient, currency..."
                    value={ledgerSearch}
                    onChange={(e) => setLedgerSearch(e.target.value)}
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
                            ${formatUsd(tx.usdEquivalent)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-slate-600">
                            {tx.spreadBps ?? 0} bps
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-emerald-700">
                            +${formatUsd(tx.spreadRevenueUsd || "0.00")}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedTx(tx)}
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
          )}

          {/* ================= 5. AUDIT TRAIL & DEMO RESET ================= */}
          {section === "audit" && (
            <div className="space-y-4">
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Immutable SHA-256 Hash-Chained Audit Trail
                  </h2>
                  <p className="text-xs text-slate-500">
                    {data.auditLogs.length} cryptographically chained security &
                    settlement events.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleResetDemoData}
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
                      {data.auditLogs.map((log) => (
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
          )}
        </main>
      </div>

      {/* Create Admin Modal */}
      {showCreateAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Create New Admin Account
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateAdmin(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateAdmin} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={newAdminName}
                  onChange={(e) => setNewAdminName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Admin Email
                </label>
                <input
                  type="email"
                  required
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Password (8+ chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newAdminPassword}
                  onChange={(e) => setNewAdminPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateAdmin(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold"
                >
                  {busy ? "Creating..." : "Create Admin"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ReceiptSheetModal
        transaction={selectedTx}
        onClose={() => setSelectedTx(null)}
      />
    </div>
  );
}
