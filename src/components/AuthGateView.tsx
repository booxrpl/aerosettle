"use client";

import React, { useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Lock,
  Plane,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from "lucide-react";
import {
  AviationCategory,
  PublicTenantAccountRecord,
} from "@/types/aerosettle";

export interface OneTimeWalletSecret {
  familySeed: string;
  classicAddress: string;
  publicKey: string;
  algorithm: "ed25519";
}

interface AuthGateViewProps {
  onAuthenticated: (
    user: PublicTenantAccountRecord,
    oneTimeWalletSecret?: OneTimeWalletSecret
  ) => void;
}

export function AuthGateView({ onAuthenticated }: AuthGateViewProps) {
  const [mode, setMode] = useState<"LOGIN" | "REGISTER">("LOGIN");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDemoHelper, setShowDemoHelper] = useState(false);

  // Login fields
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Register fields
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirmPassword, setRegConfirmPassword] = useState("");
  const [payTag, setPayTag] = useState("");
  const [aviationCategory, setAviationCategory] = useState<AviationCategory>(
    "PRIVATE_JET_OPERATOR"
  );
  const [homeAirportIcao, setHomeAirportIcao] = useState("KMIA");
  const [defaultCurrency, setDefaultCurrency] = useState("USD");

  const suggestedPayTag = (companyName || fullName)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 18);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: loginEmail,
          password: loginPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Sign in failed.");
      }
      onAuthenticated(json.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (regPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: regEmail,
          password: regPassword,
          fullName,
          companyName: companyName || fullName,
          payTag: payTag.trim() || suggestedPayTag || undefined,
          aviationCategory,
          homeAirportIcao: homeAirportIcao.trim() || "KMIA",
          defaultCurrency,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Registration failed.");
      }
      onAuthenticated(json.user, json.oneTimeWalletSecret);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create profile."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemoAccount = (email: string, password: string) => {
    setMode("LOGIN");
    setLoginEmail(email);
    setLoginPassword(password);
    setError(null);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#071320] via-[#0a1929] to-[#17123b] text-white flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Brand & Architecture Panel */}
        <div className="lg:col-span-5 rounded-[28px] bg-white/[0.06] backdrop-blur-xl border border-white/10 p-7 flex flex-col justify-between space-y-6">
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-500 to-blue-600 flex items-center justify-center shadow-lg">
                <Plane className="w-6 h-6 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xl font-bold tracking-tight">
                    AeroSettle
                  </span>
                  <span className="px-2 py-0.5 text-[10px] font-mono rounded-full bg-blue-500/20 text-blue-300 border border-blue-400/30">
                    XRPL
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  Global Aviation Payment & Settlement OS
                </p>
              </div>
            </div>

            <div>
              <h1 className="text-2xl font-bold tracking-tight leading-snug">
                Instant aviation transfers with your own non-custodial XRPL
                wallet.
              </h1>
              <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                Sign in to access your aviation treasury workspace or create a
                new profile with a cryptographically generated XRPL Ed25519
                address and family seed.
              </p>
            </div>

            <div className="space-y-3 pt-2 text-xs">
              <div className="p-3.5 rounded-2xl bg-white/[0.05] border border-white/10 flex items-start gap-3">
                <KeyRound className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-white">
                    Strictly Non-Custodial Wallet Generation
                  </p>
                  <p className="text-slate-300 mt-0.5">
                    Your Ed25519 family seed (`sEd...`) is generated once at
                    signup and never stored on AeroSettle servers.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/[0.05] border border-white/10 flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-white">
                    Multi-Tenant Isolation (Customer & Admin)
                  </p>
                  <p className="text-slate-300 mt-0.5">
                    Customer profiles have isolated balances, receipts, and P2P
                    @paytags; platform admins manage spread profits and KYB.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="text-[11px] text-slate-400 pt-4 border-t border-white/10 flex items-center justify-between">
            <span>Western Hemisphere • $0 Transfer Fee</span>
            <span className="font-mono text-blue-300">Ed25519 / XRPL</span>
          </div>
        </div>

        {/* Right Auth Card */}
        <div className="lg:col-span-7 bg-white text-slate-900 rounded-[28px] p-6 sm:p-8 shadow-2xl border border-black/5 flex flex-col justify-between">
          <div>
            {/* Segmented Mode Switcher */}
            <div className="p-1 rounded-2xl bg-[#F2F2F7] grid grid-cols-2 gap-1 mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode("LOGIN");
                  setError(null);
                }}
                className={`py-2.5 rounded-xl text-[14px] font-semibold flex items-center justify-center gap-2 transition ${
                  mode === "LOGIN"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Lock className="w-4 h-4" />
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("REGISTER");
                  setError(null);
                }}
                className={`py-2.5 rounded-xl text-[14px] font-semibold flex items-center justify-center gap-2 transition ${
                  mode === "REGISTER"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <UserPlus className="w-4 h-4" />
                Create Profile
              </button>
            </div>

            {error && (
              <div className="mb-4 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-[13px] font-semibold">
                {error}
              </div>
            )}

            {mode === "LOGIN" ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    Sign in to AeroSettle
                  </h2>
                  <p className="text-[13px] text-slate-500 mt-0.5">
                    Authentication is required to access customer transfers or
                    the admin portal.
                  </p>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                      Work or Operator Email
                    </label>
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="you@airline.com"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl bg-[#F2F2F7] text-[14px] outline-none focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl bg-[#F2F2F7] text-[14px] outline-none focus:ring-2 focus:ring-violet-500"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 disabled:opacity-50 text-white font-bold text-[15px] shadow-md flex items-center justify-center gap-2 transition"
                >
                  {submitting ? "Signing in..." : "Sign In"}
                  <ArrowRight className="w-4 h-4" />
                </button>

                {/* Collapsible Demo Accounts Helper */}
                <div className="pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowDemoHelper((v) => !v)}
                    className="w-full flex items-center justify-between text-[12px] font-semibold text-slate-600 hover:text-slate-900 py-1"
                  >
                    <span>Demo Accounts (Customer & Admin)</span>
                    {showDemoHelper ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>

                  {showDemoHelper && (
                    <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12px]">
                      <button
                        type="button"
                        onClick={() =>
                          fillDemoAccount("atlas@aerosettle.io", "AtlasAir2026!")
                        }
                        className="p-3 rounded-xl bg-[#F2F2F7] hover:bg-violet-50 border border-black/5 text-left transition"
                      >
                        <div className="font-bold text-slate-900">
                          Customer Tenant (Atlas Air)
                        </div>
                        <div className="font-mono text-[11px] text-slate-600 mt-0.5">
                          atlas@aerosettle.io
                        </div>
                        <div className="text-[11px] text-violet-600 font-semibold mt-1">
                          Click to fill credentials →
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          fillDemoAccount("admin@aerosettle.io", "AeroAdmin2026!")
                        }
                        className="p-3 rounded-xl bg-[#0a1929] hover:bg-slate-800 text-white text-left transition"
                      >
                        <div className="font-bold">
                          Company Admin Portal
                        </div>
                        <div className="font-mono text-[11px] text-slate-300 mt-0.5">
                          admin@aerosettle.io
                        </div>
                        <div className="text-[11px] text-blue-300 font-semibold mt-1">
                          Click to fill credentials →
                        </div>
                      </button>
                    </div>
                  )}
                </div>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">
                      Create Your Aviation Profile
                    </h2>
                    <p className="text-[12px] text-slate-500 mt-0.5">
                      Generates a fresh non-custodial XRPL wallet & family seed
                      for your account.
                    </p>
                  </div>
                  <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-violet-100 text-violet-700 text-[11px] font-semibold">
                    <Sparkles className="w-3 h-3" />
                    XRPL Wallet
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Jordan Blake"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] text-[13px] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Aviation Company / Operator
                    </label>
                    <input
                      type="text"
                      placeholder="Bahamas Charter Aviation"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] text-[13px] outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="ops@bahamascharter.com"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] text-[13px] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      AeroSettle @PayTag
                    </label>
                    <input
                      type="text"
                      placeholder={
                        suggestedPayTag ? `@${suggestedPayTag}` : "@operator"
                      }
                      value={payTag}
                      onChange={(e) => setPayTag(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] text-[13px] font-mono outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="col-span-3 sm:col-span-1">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Category
                    </label>
                    <select
                      aria-label="Aviation Category"
                      value={aviationCategory}
                      onChange={(e) =>
                        setAviationCategory(e.target.value as AviationCategory)
                      }
                      className="w-full px-2.5 py-2.5 rounded-xl bg-[#F2F2F7] text-[12px] font-medium outline-none"
                    >
                      <option value="PRIVATE_JET_OPERATOR">
                        Private Jet / Charter
                      </option>
                      <option value="COMMERCIAL_AIRLINE">
                        Commercial Airline
                      </option>
                      <option value="FUEL_SUPPLIER">Fuel Supplier / FBO</option>
                      <option value="MRO_FACILITY">MRO Facility</option>
                      <option value="GROUND_HANDLING">Ground Handling</option>
                      <option value="PARTS_DISTRIBUTOR">AOG Parts</option>
                      <option value="AIRCRAFT_LEASING">Aircraft Leasing</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Home ICAO
                    </label>
                    <input
                      type="text"
                      maxLength={4}
                      value={homeAirportIcao}
                      onChange={(e) =>
                        setHomeAirportIcao(e.target.value.toUpperCase())
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-[#F2F2F7] text-[13px] font-mono uppercase outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Currency
                    </label>
                    <select
                      aria-label="Default Currency"
                      value={defaultCurrency}
                      onChange={(e) => setDefaultCurrency(e.target.value)}
                      className="w-full px-2.5 py-2.5 rounded-xl bg-[#F2F2F7] text-[13px] font-mono outline-none"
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Password (8+ chars) *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] text-[13px] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Confirm Password *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] text-[13px] outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-2xl bg-[#007AFF] hover:bg-[#0066d6] disabled:opacity-50 text-white font-bold text-[15px] shadow-md flex items-center justify-center gap-2 transition"
                >
                  {submitting
                    ? "Generating XRPL Wallet & Profile..."
                    : "Create Profile & Generate XRPL Wallet"}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
