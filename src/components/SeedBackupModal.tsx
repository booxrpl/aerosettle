"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  ShieldAlert,
} from "lucide-react";
import { PublicTenantAccountRecord } from "@/types/aerosettle";
import { OneTimeWalletSecret } from "@/components/AuthGateView";

interface SeedBackupModalProps {
  user: PublicTenantAccountRecord;
  walletSecret: OneTimeWalletSecret;
  onConfirmed: (updatedUser: PublicTenantAccountRecord) => void;
}

export function SeedBackupModal({
  user,
  walletSecret,
  onConfirmed,
}: SeedBackupModalProps) {
  const [revealSeed, setRevealSeed] = useState(true);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const copyValue = (text: string, field: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const downloadRecoveryKit = () => {
    const content = [
      "================================================================",
      "          AEROSETTLE — NON-CUSTODIAL XRPL WALLET RECOVERY KIT   ",
      "================================================================",
      `Profile:         ${user.companyName} (${user.payTag})`,
      `Account Email:   ${user.email}`,
      `Algorithm:       Ed25519 (XRP Ledger Standard)`,
      `Created At:      ${new Date().toISOString()}`,
      "----------------------------------------------------------------",
      `Classic Address: ${walletSecret.classicAddress}`,
      `Public Key:      ${walletSecret.publicKey}`,
      `Family Seed:     ${walletSecret.familySeed}`,
      "----------------------------------------------------------------",
      "IMPORTANT SECURITY NOTICE:",
      "- AeroSettle does NOT store your Family Seed on any server.",
      "- Anyone with your Family Seed controls this XRPL account.",
      "- Store this file offline in an encrypted vault or hardware safe.",
      "================================================================",
    ].join("\n");

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `AeroSettle_XRPL_Recovery_${user.payTag.replace("@", "")}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    setDownloaded(true);
  };

  const handleConfirm = async () => {
    if (!acknowledged) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/confirm-seed", {
        method: "POST",
      });
      const json = await res.json();
      onConfirmed(json.user || user);
    } catch {
      onConfirmed(user);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#071320] text-white flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-2xl bg-white text-slate-900 rounded-[28px] shadow-2xl overflow-hidden border border-black/10">
        {/* Top Security Header */}
        <div className="bg-[#0a1929] text-white px-6 py-5 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
            <KeyRound className="w-6 h-6 text-amber-300" />
          </div>
          <div>
            <span className="text-[11px] font-mono uppercase tracking-wider text-amber-300 font-semibold">
              One-Time Non-Custodial Wallet Ceremony
            </span>
            <h1 className="text-lg font-bold tracking-tight">
              Save Your XRPL Family Seed Now
            </h1>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* Critical Warning */}
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-[13px] text-amber-950">
            <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">
                This family seed is shown ONCE and is never stored on our
                servers.
              </p>
              <p className="text-amber-900">
                AeroSettle operates strictly non-custodially for your XRPL key
                pair. Once you leave this screen, your secret family seed cannot
                be recovered by support or administrators.
              </p>
            </div>
          </div>

          {/* Public Classic Address */}
          <div className="p-4 rounded-2xl bg-[#F2F2F7] space-y-1.5">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-semibold text-slate-600">
                Your Public XRPL Classic Address
              </span>
              <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-semibold">
                Ed25519
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 bg-white px-3.5 py-2.5 rounded-xl border border-black/5">
              <span className="font-mono text-[13px] font-bold text-slate-900 break-all">
                {walletSecret.classicAddress}
              </span>
              <button
                type="button"
                onClick={() =>
                  copyValue(walletSecret.classicAddress, "address")
                }
                className="shrink-0 px-2.5 py-1.5 rounded-lg bg-[#F2F2F7] hover:bg-slate-200 text-[12px] font-semibold text-[#007AFF] flex items-center gap-1"
              >
                {copiedField === "address" ? (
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

          {/* Secret Family Seed */}
          <div className="p-4 rounded-2xl bg-slate-950 text-white space-y-2.5 border border-slate-800">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-semibold text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                Secret XRPL Family Seed (Keep Private)
              </span>
              <button
                type="button"
                onClick={() => setRevealSeed((v) => !v)}
                className="text-slate-300 hover:text-white flex items-center gap-1 text-[11px]"
              >
                {revealSeed ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5" /> Hide
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" /> Reveal
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 bg-slate-900 px-3.5 py-3 rounded-xl border border-slate-800">
              <span className="font-mono text-[15px] font-bold tracking-wide text-emerald-300 break-all">
                {revealSeed
                  ? walletSecret.familySeed
                  : "•••••••••••••••••••••••••••••"}
              </span>
              <button
                type="button"
                onClick={() => copyValue(walletSecret.familySeed, "seed")}
                className="shrink-0 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[12px] font-semibold flex items-center gap-1"
              >
                {copiedField === "seed" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy Seed
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] font-mono text-slate-400 truncate max-w-[340px]">
                PubKey: {walletSecret.publicKey}
              </span>
              <button
                type="button"
                onClick={downloadRecoveryKit}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[12px] font-semibold transition"
              >
                <Download className="w-3.5 h-3.5" />
                {downloaded ? "Downloaded .txt ✓" : "Download Backup (.txt)"}
              </button>
            </div>
          </div>

          {/* Mandatory Confirmation */}
          <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#F2F2F7] cursor-pointer text-[13px]">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-violet-600 w-4 h-4"
            />
            <span className="text-slate-800 font-medium">
              I have securely backed up my XRPL family seed offline and
              understand AeroSettle cannot recover it if lost.
            </span>
          </label>

          <button
            type="button"
            disabled={!acknowledged || submitting}
            onClick={handleConfirm}
            className="w-full py-4 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 disabled:opacity-40 text-white font-bold text-[15px] shadow-md flex items-center justify-center gap-2 transition"
          >
            <CheckCircle2 className="w-5 h-5" />
            {submitting
              ? "Confirming..."
              : "I Saved My Family Seed — Enter AeroSettle"}
          </button>
        </div>
      </div>
    </div>
  );
}
