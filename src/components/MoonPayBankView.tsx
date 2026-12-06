"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Landmark,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { TransactionLedgerRecord } from "@/types/aerosettle";

interface MoonPayBankViewProps {
  availableBalance: string;
  initialMode?: "DEPOSIT" | "WITHDRAW";
  onCompleted: (tx: TransactionLedgerRecord, message: string) => void;
  onError: (msg: string) => void;
}

const PRESET_BANKS = [
  { name: "Chase Business Checking", last4: "4821" },
  { name: "Mercury Checking", last4: "9014" },
  { name: "Bank of America", last4: "3310" },
];

export function MoonPayBankView({
  availableBalance,
  initialMode = "DEPOSIT",
  onCompleted,
  onError,
}: MoonPayBankViewProps) {
  const [mode, setMode] = useState<"DEPOSIT" | "WITHDRAW">(initialMode);
  const [amount, setAmount] = useState("5000");
  const [paymentMethod, setPaymentMethod] = useState<
    "Apple Pay" | "Debit Card" | "Bank Transfer (ACH)"
  >("Apple Pay");
  const [bankName, setBankName] = useState("Chase Business Checking");
  const [accountLast4, setAccountLast4] = useState("4821");
  const [payoutSpeed, setPayoutSpeed] = useState<
    "Instant Bank Payout" | "Standard ACH (1-2 Days)"
  >("Instant Bank Payout");
  const [submitting, setSubmitting] = useState(false);
  const [moonpayInfo, setMoonpayInfo] = useState<{
    configured: boolean;
    environment: string;
  }>({ configured: false, environment: "sandbox" });

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    fetch("/api/moonpay")
      .then((r) => r.json())
      .then((d) =>
        setMoonpayInfo({
          configured: Boolean(d.configured),
          environment: d.environment || "sandbox",
        })
      )
      .catch(() => {});
  }, []);

  const formatMoney = (val: string | number) =>
    Number(val || 0).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!numeric || numeric <= 0) {
      onError("Enter an amount greater than $0.");
      return;
    }
    if (mode === "WITHDRAW" && numeric > Number(availableBalance || 0)) {
      onError("You cannot cash out more than your available balance.");
      return;
    }

    setSubmitting(true);
    try {
      // If live MoonPay API key is configured, open the signed MoonPay widget as well
      if (moonpayInfo.configured) {
        const widgetRes = await fetch("/api/moonpay", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "CREATE_WIDGET_URL",
            flow: mode === "DEPOSIT" ? "BUY" : "SELL",
            amountUsd: numeric.toFixed(2),
          }),
        });
        const widgetJson = await widgetRes.json();
        if (widgetJson.widgetUrl) {
          window.open(widgetJson.widgetUrl, "_blank", "noopener,noreferrer");
        }
      }

      const res = await fetch("/api/moonpay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RECORD_MOONPAY_TRANSFER",
          flow: mode,
          amountUsd: numeric.toFixed(2),
          paymentMethod,
          bankName: bankName.trim() || "Chase Business Checking",
          accountLast4: accountLast4.trim() || "4821",
          payoutSpeed,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "MoonPay transfer failed.");
      }

      onCompleted(
        json.transaction,
        mode === "DEPOSIT"
          ? `Deposited $${formatMoney(numeric)} via MoonPay!`
          : `Sent $${formatMoney(numeric)} back to ${bankName} (•••• ${accountLast4})!`
      );
    } catch (err) {
      onError(
        err instanceof Error ? err.message : "Could not complete transfer."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
      {/* Left Column: MoonPay Overview & Balance */}
      <div className="md:col-span-5 space-y-4">
        <div className="bg-white rounded-[26px] p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.04] space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-[#7D00FF] text-white flex items-center justify-center shadow-sm">
                <Landmark className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-[16px] font-bold text-slate-900">
                  MoonPay Bank Ramp
                </h2>
                <p className="text-[11px] font-medium text-slate-500">
                  {moonpayInfo.configured
                    ? `Connected (${moonpayInfo.environment})`
                    : "Interactive Sandbox Mode"}
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-violet-100 text-violet-700">
              In & Out
            </span>
          </div>

          <div className="p-4 rounded-2xl bg-[#F2F2F7]">
            <p className="text-[12px] font-medium text-slate-500">
              Available AeroSettle Balance
            </p>
            <p className="text-[28px] font-bold tracking-tight text-slate-900 tabular-nums mt-0.5">
              ${formatMoney(availableBalance)}
            </p>
          </div>

          <ul className="space-y-2.5 text-[13px] text-slate-600">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <span>
                <strong>Deposit In:</strong> Add funds with Apple Pay, debit
                card, or bank transfer.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <span>
                <strong>Cash Out to Bank:</strong> Withdraw money directly back
                into your checking account.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#007AFF] shrink-0 mt-0.5" />
              <span>
                Every deposit and bank cash-out creates a saved receipt in{" "}
                <strong>Receipts</strong>.
              </span>
            </li>
          </ul>
        </div>
      </div>

      {/* Right Column: Deposit / Cash Out Form */}
      <form
        onSubmit={handleSubmit}
        className="md:col-span-7 bg-white rounded-[26px] p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border border-black/[0.04] space-y-5"
      >
        {/* iOS Segmented Mode Switcher */}
        <div className="p-1 rounded-2xl bg-black/[0.06] grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => setMode("DEPOSIT")}
            className={`py-2.5 rounded-xl text-[13px] font-semibold flex items-center justify-center gap-1.5 transition ${
              mode === "DEPOSIT"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
            Deposit In
          </button>
          <button
            type="button"
            onClick={() => setMode("WITHDRAW")}
            className={`py-2.5 rounded-xl text-[13px] font-semibold flex items-center justify-center gap-1.5 transition ${
              mode === "WITHDRAW"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <ArrowUpRight className="w-4 h-4 text-[#7D00FF]" />
            Cash Out to Bank
          </button>
        </div>

        {/* Big Amount Input */}
        <div className="text-center space-y-3 py-1">
          <p className="text-[13px] font-semibold text-slate-500">
            {mode === "DEPOSIT"
              ? "How much would you like to deposit?"
              : "How much would you like to send to your bank?"}
          </p>

          <div className="flex items-center justify-center gap-1">
            <span className="text-[32px] font-bold text-slate-400">$</span>
            <input
              type="number"
              step="0.01"
              min="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-52 text-center text-[42px] font-bold tracking-tight text-slate-900 outline-none tabular-nums bg-transparent"
              placeholder="0.00"
            />
          </div>

          <div className="flex flex-wrap justify-center gap-2">
            {["1000", "5000", "10000", "50000"].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setAmount(preset)}
                className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold transition ${
                  amount === preset
                    ? "bg-slate-900 text-white"
                    : "bg-[#F2F2F7] text-slate-700 hover:bg-slate-200"
                }`}
              >
                ${Number(preset).toLocaleString()}
              </button>
            ))}
          </div>
        </div>

        {/* Mode-Specific Controls */}
        {mode === "DEPOSIT" ? (
          <div className="space-y-3">
            <span className="text-[13px] font-bold text-slate-900 block">
              Pay With
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  { id: "Apple Pay", icon: Smartphone },
                  { id: "Debit Card", icon: CreditCard },
                  { id: "Bank Transfer (ACH)", icon: Building2 },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                const active = paymentMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`py-3 px-3 rounded-2xl text-[12px] font-semibold flex items-center justify-center gap-1.5 border transition ${
                      active
                        ? "bg-violet-50 border-violet-300 text-violet-800"
                        : "bg-[#F2F2F7] border-transparent text-slate-700 hover:bg-slate-200/70"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{m.id}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-bold text-slate-900">
                Destination Bank Account
              </span>
              <span className="text-[11px] font-medium text-slate-400">
                MoonPay Off-Ramp
              </span>
            </div>

            {/* Quick Saved Bank Pills */}
            <div className="flex flex-wrap gap-2">
              {PRESET_BANKS.map((bank) => {
                const selected =
                  bankName === bank.name && accountLast4 === bank.last4;
                return (
                  <button
                    key={bank.last4}
                    type="button"
                    onClick={() => {
                      setBankName(bank.name);
                      setAccountLast4(bank.last4);
                    }}
                    className={`px-3 py-1.5 rounded-full text-[12px] font-semibold transition ${
                      selected
                        ? "bg-slate-900 text-white"
                        : "bg-[#F2F2F7] text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {bank.name.split(" ")[0]} •••• {bank.last4}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <input
                type="text"
                placeholder="Bank Name"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                className="col-span-2 px-3.5 py-3 rounded-xl bg-[#F2F2F7] text-[14px] outline-none"
              />
              <input
                type="text"
                maxLength={4}
                placeholder="Last 4"
                value={accountLast4}
                onChange={(e) =>
                  setAccountLast4(e.target.value.replace(/\D/g, ""))
                }
                className="px-3.5 py-3 rounded-xl bg-[#F2F2F7] text-[14px] font-mono outline-none text-center"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  "Instant Bank Payout",
                  "Standard ACH (1-2 Days)",
                ] as const
              ).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => setPayoutSpeed(spd)}
                  className={`py-2.5 px-3 rounded-xl text-[12px] font-semibold border transition flex items-center justify-center gap-1.5 ${
                    payoutSpeed === spd
                      ? "bg-violet-50 border-violet-300 text-violet-800"
                      : "bg-[#F2F2F7] border-transparent text-slate-600"
                  }`}
                >
                  {spd === "Instant Bank Payout" && (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>{spd}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className={`w-full py-4 rounded-[22px] text-white font-bold text-[16px] shadow-md flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-50 transition ${
            mode === "DEPOSIT"
              ? "bg-gradient-to-r from-[#7D00FF] to-[#007AFF] hover:opacity-95"
              : "bg-gradient-to-r from-slate-900 to-[#7D00FF] hover:opacity-95"
          }`}
        >
          <Landmark className="w-4 h-4" />
          {submitting
            ? "Processing with MoonPay..."
            : mode === "DEPOSIT"
              ? `Deposit $${formatMoney(amount || 0)} via MoonPay`
              : `Cash Out $${formatMoney(amount || 0)} to Bank`}
          {moonpayInfo.configured && <ExternalLink className="w-4 h-4 ml-1" />}
        </button>
      </form>
    </div>
  );
}
