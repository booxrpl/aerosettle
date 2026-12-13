"use client";

import React, { useEffect, useState } from "react";
import {
  BarChart3,
  Download,
  History,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plane,
  Receipt,
  RefreshCw,
  Sliders,
  Users,
  X,
} from "lucide-react";
import {
  PublicTenantAccountRecord,
  TransactionLedgerRecord,
  VerificationStatus,
} from "@/types/aerosettle";
import { ReceiptSheetModal } from "@/components/ReceiptSheetModal";
import { AdminDashboardPayload, AdminSectionId } from "./admin/types";
import { SpreadAnalyticsTab } from "./admin/SpreadAnalyticsTab";
import { SpreadSettingsTab } from "./admin/SpreadSettingsTab";
import { CustomersTab } from "./admin/CustomersTab";
import { GlobalLedgerTab } from "./admin/GlobalLedgerTab";
import { AuditTab } from "./admin/AuditTab";

interface AdminPortalViewProps {
  user: PublicTenantAccountRecord;
  onLogout: () => void;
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
  const [selectedTx, setSelectedTx] = useState<TransactionLedgerRecord | null>(
    null
  );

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
      showToast(
        "success",
        `Updated ${currency} spread to ${Math.round(bpsVal)} bps.`
      );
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

  const handleCreateAdmin = async (payload: {
    fullName: string;
    email: string;
    password: string;
  }): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_ADMIN_ACCOUNT",
          ...payload,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to create admin.");
      await loadAdminData();
      showToast("success", `Provisioned Admin account ${json.account.email}.`);
      return true;
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Could not create admin."
      );
      return false;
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
          {section === "analytics" && <SpreadAnalyticsTab data={data} />}

          {section === "spreads" && (
            <SpreadSettingsTab
              spreadConfig={data.spreadConfig}
              spreadDrafts={spreadDrafts}
              onDraftChange={(currency, value) =>
                setSpreadDrafts((prev) => ({ ...prev, [currency]: value }))
              }
              onSaveSpread={handleSaveSpread}
              onResetSpreads={handleResetSpreads}
              busy={busy}
            />
          )}

          {section === "customers" && (
            <CustomersTab
              accounts={data.accounts}
              currentUserId={user.id}
              busy={busy}
              onUpdateAccount={handleUpdateAccount}
              onCreateAdmin={handleCreateAdmin}
            />
          )}

          {section === "ledger" && (
            <GlobalLedgerTab
              transactions={data.transactions}
              onInspectTransaction={(tx) => setSelectedTx(tx)}
            />
          )}

          {section === "audit" && (
            <AuditTab
              auditLogs={data.auditLogs}
              busy={busy}
              onResetDemoData={handleResetDemoData}
            />
          )}
        </main>
      </div>

      <ReceiptSheetModal
        transaction={selectedTx}
        onClose={() => setSelectedTx(null)}
      />
    </div>
  );
}
