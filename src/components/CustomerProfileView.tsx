"use client";

import React, { useState } from "react";
import {
  Check,
  Copy,
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User,
  Wallet,
} from "lucide-react";
import {
  AviationCategory,
  PublicTenantAccountRecord,
  XrplNetworkMode,
} from "@/types/aerosettle";

interface CustomerProfileViewProps {
  user: PublicTenantAccountRecord;
  onUserUpdated: (user: PublicTenantAccountRecord) => void;
  onLogout: () => void;
  onToast: (type: "success" | "error", text: string) => void;
}

export function CustomerProfileView({
  user,
  onUserUpdated,
  onLogout,
  onToast,
}: CustomerProfileViewProps) {
  const [fullName, setFullName] = useState(user.fullName);
  const [companyName, setCompanyName] = useState(user.companyName);
  const [payTag, setPayTag] = useState(user.payTag);
  const [aviationCategory, setAviationCategory] = useState<AviationCategory>(
    user.aviationCategory
  );
  const [homeAirportIcao, setHomeAirportIcao] = useState(user.homeAirportIcao);
  const [defaultCurrency, setDefaultCurrency] = useState(user.defaultCurrency);
  const [savingProfile, setSavingProfile] = useState(false);

  const [showPasswordChange, setShowPasswordChange] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [rpcNetwork, setRpcNetwork] = useState<XrplNetworkMode>("XRPL_TESTNET");
  const [checkingBalance, setCheckingBalance] = useState(false);
  const [fundingFaucet, setFundingFaucet] = useState(false);
  const [walletStatus, setWalletStatus] = useState<{
    message: string;
    balanceXrp?: string;
    ledgerIndex?: number | null;
  } | null>(null);

  const copyValue = (text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          companyName,
          payTag,
          aviationCategory,
          homeAirportIcao,
          defaultCurrency,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not update profile.");
      onUserUpdated(json.user);
      onToast("success", "Profile updated.");
    } catch (err) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Failed to save profile."
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Password update failed.");
      setCurrentPassword("");
      setNewPassword("");
      setShowPasswordChange(false);
      onToast("success", "Password updated.");
    } catch (err) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Could not change password."
      );
    } finally {
      setSavingPassword(false);
    }
  };

  const handleCheckLiveBalance = async () => {
    setCheckingBalance(true);
    try {
      const res = await fetch("/api/xrpl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "QUERY_BALANCE",
          address: user.wallet.classicAddress,
          network: rpcNetwork,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to query XRPL.");
      setWalletStatus({
        message: json.accountInfo.statusMessage,
        balanceXrp: json.accountInfo.xrpBalanceDecimal,
        ledgerIndex: json.accountInfo.ledgerIndex,
      });
    } catch (err) {
      onToast(
        "error",
        err instanceof Error ? err.message : "XRPL balance check failed."
      );
    } finally {
      setCheckingBalance(false);
    }
  };

  const handleFundTestnetFaucet = async () => {
    setFundingFaucet(true);
    try {
      const res = await fetch("/api/xrpl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "FUND_TESTNET_FAUCET",
          address: user.wallet.classicAddress,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Faucet request failed.");
      setWalletStatus({
        message: json.message,
      });
      onToast("success", json.funded ? "Testnet XRP funded!" : "Faucet checked.");
    } catch (err) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Testnet faucet error."
      );
    } finally {
      setFundingFaucet(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
      {/* Left Column: Non-Custodial XRPL Wallet */}
      <div className="md:col-span-5 space-y-5">
        <div className="bg-gradient-to-br from-[#0f172a] via-[#1e1b4b] to-[#312e81] text-white rounded-[26px] p-6 shadow-lg space-y-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-blue-200">
              <Wallet className="w-4 h-4" />
              Non-Custodial XRPL Wallet
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono bg-emerald-400/20 text-emerald-200 border border-emerald-400/30">
              {user.wallet.algorithm.toUpperCase()}
            </span>
          </div>

          <div>
            <p className="text-[11px] text-white/70">Classic Address</p>
            <div className="mt-1 p-3 rounded-2xl bg-white/10 border border-white/10 flex items-center justify-between gap-2">
              <span className="font-mono text-[12px] font-semibold text-white break-all">
                {user.wallet.classicAddress}
              </span>
              <button
                type="button"
                onClick={() => copyValue(user.wallet.classicAddress, "addr")}
                className="shrink-0 p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white"
                aria-label="Copy XRPL address"
              >
                {copiedField === "addr" ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <div>
            <p className="text-[11px] text-white/70">Public Key</p>
            <div className="mt-1 p-2.5 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] text-slate-200 truncate">
                {user.wallet.publicKey}
              </span>
              <button
                type="button"
                onClick={() => copyValue(user.wallet.publicKey, "pub")}
                className="shrink-0 text-[11px] text-blue-200 hover:text-white"
              >
                {copiedField === "pub" ? "Copied" : "Copy"}
              </button>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-white/10 border border-white/10 text-[11px] space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-amber-200">
              <KeyRound className="w-3.5 h-3.5" />
              Strictly Non-Custodial Custody
            </div>
            <p className="text-white/80">
              Your family seed (`sEd...`) is not stored on AeroSettle servers.
              {user.wallet.seedBackupConfirmedAt
                ? ` Backup confirmed on ${new Date(
                    user.wallet.seedBackupConfirmedAt
                  ).toLocaleDateString()}.`
                : ""}
            </p>
          </div>
        </div>

        {/* Live XRPL Ledger Tools */}
        <div className="bg-white rounded-[26px] p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.04] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[14px] font-bold text-slate-900">
              Live XRPL Network Tools
            </h3>
            <select
              aria-label="Select XRPL Network"
              value={rpcNetwork}
              onChange={(e) => setRpcNetwork(e.target.value as XrplNetworkMode)}
              className="px-2.5 py-1 rounded-lg bg-[#F2F2F7] text-[11px] font-semibold text-slate-700 outline-none"
            >
              <option value="XRPL_TESTNET">XRPL Testnet</option>
              <option value="XRPL_MAINNET">XRPL Mainnet</option>
              <option value="SIMULATION_SANDBOX">Simulation</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              disabled={checkingBalance}
              onClick={handleCheckLiveBalance}
              className="py-2.5 px-3 rounded-xl bg-[#F2F2F7] hover:bg-slate-200 text-slate-800 text-[12px] font-semibold flex items-center justify-center gap-1.5 transition"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${checkingBalance ? "animate-spin" : ""}`}
              />
              Check Live Balance
            </button>
            <button
              type="button"
              disabled={fundingFaucet}
              onClick={handleFundTestnetFaucet}
              className="py-2.5 px-3 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-700 text-[12px] font-semibold flex items-center justify-center gap-1.5 transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {fundingFaucet ? "Funding..." : "Fund Testnet XRP"}
            </button>
          </div>

          {walletStatus && (
            <div className="p-3 rounded-2xl bg-[#F2F2F7] text-[12px] text-slate-700 space-y-1">
              {walletStatus.balanceXrp !== undefined && (
                <p className="font-mono font-bold text-slate-900">
                  On-Chain XRP: {walletStatus.balanceXrp} XRP
                </p>
              )}
              <p>{walletStatus.message}</p>
            </div>
          )}
        </div>
      </div>

      {/* Right Column: Profile Settings & Security */}
      <div className="md:col-span-7 space-y-5">
        <form
          onSubmit={handleSaveProfile}
          className="bg-white rounded-[26px] p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.04] space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-full bg-violet-100 text-violet-700 flex items-center justify-center">
                <User className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-[17px] font-bold text-slate-900">
                  Aviation Profile & Identity
                </h2>
                <p className="text-[12px] text-slate-500">{user.email}</p>
              </div>
            </div>

            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1 ${
                user.kybStatus === "VERIFIED"
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {user.kybStatus.replace(/_/g, " ")}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] text-[14px] outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Company / Operator Name
              </label>
              <input
                type="text"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] text-[14px] outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                @PayTag
              </label>
              <input
                type="text"
                required
                value={payTag}
                onChange={(e) => setPayTag(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] text-[14px] font-mono outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Home Airport (ICAO)
              </label>
              <input
                type="text"
                maxLength={4}
                value={homeAirportIcao}
                onChange={(e) =>
                  setHomeAirportIcao(e.target.value.toUpperCase())
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] text-[14px] font-mono uppercase outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Default Currency
              </label>
              <select
                aria-label="Default Currency"
                value={defaultCurrency}
                onChange={(e) => setDefaultCurrency(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F2F2F7] text-[14px] font-mono outline-none"
              >
                <option value="USD">USD</option>
                <option value="BSD">BSD</option>
                <option value="CAD">CAD</option>
                <option value="MXN">MXN</option>
                <option value="BRL">BRL</option>
                <option value="COP">COP</option>
                <option value="CLP">CLP</option>
                <option value="PEN">PEN</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Aviation Category
            </label>
            <select
              aria-label="Aviation Category"
              value={aviationCategory}
              onChange={(e) =>
                setAviationCategory(e.target.value as AviationCategory)
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] text-[14px] outline-none"
            >
              <option value="PRIVATE_JET_OPERATOR">Private Jet / Charter</option>
              <option value="COMMERCIAL_AIRLINE">Commercial Airline</option>
              <option value="FUEL_SUPPLIER">Fuel Supplier / FBO</option>
              <option value="MRO_FACILITY">MRO Facility</option>
              <option value="GROUND_HANDLING">Ground Handling</option>
              <option value="PARTS_DISTRIBUTOR">AOG Parts Distributor</option>
              <option value="AIRCRAFT_LEASING">Aircraft Leasing</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="w-full py-3.5 rounded-2xl bg-[#007AFF] hover:bg-[#0066d6] disabled:opacity-50 text-white font-bold text-[14px] transition"
          >
            {savingProfile ? "Saving Profile..." : "Save Profile Changes"}
          </button>
        </form>

        {/* Security & Sign Out Card */}
        <div className="bg-white rounded-[26px] p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.04] space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-[15px] font-bold text-slate-900">
                Account Security
              </h3>
              <p className="text-[12px] text-slate-500">
                Update your password or sign out of this session.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPasswordChange((v) => !v)}
              className="px-3.5 py-1.5 rounded-full bg-[#F2F2F7] text-[12px] font-semibold text-slate-700 hover:bg-slate-200"
            >
              {showPasswordChange ? "Cancel" : "Change Password"}
            </button>
          </div>

          {showPasswordChange && (
            <form
              onSubmit={handleChangePassword}
              className="space-y-3 pt-2 border-t border-slate-100"
            >
              <input
                type="password"
                required
                placeholder="Current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] text-[13px] outline-none"
              />
              <input
                type="password"
                required
                minLength={8}
                placeholder="New password (8+ characters)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] text-[13px] outline-none"
              />
              <button
                type="submit"
                disabled={savingPassword}
                className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-[13px] font-semibold"
              >
                {savingPassword ? "Updating..." : "Update Password"}
              </button>
            </form>
          )}

          <div className="pt-2 border-t border-slate-100 flex justify-end">
            <button
              type="button"
              onClick={onLogout}
              className="px-4 py-2.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 text-[13px] font-semibold flex items-center gap-1.5 transition"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
