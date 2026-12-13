"use client";

import React, { useMemo, useState } from "react";
import { Plus, Search, ShieldCheck, X } from "lucide-react";
import {
  PublicTenantAccountRecord,
  VerificationStatus,
} from "@/types/aerosettle";
import { formatAdminUsd } from "./types";

interface CustomersTabProps {
  accounts: PublicTenantAccountRecord[];
  currentUserId: string;
  busy: boolean;
  onUpdateAccount: (
    accountId: string,
    updates: {
      status?: "ACTIVE" | "SUSPENDED";
      kybStatus?: VerificationStatus;
    }
  ) => void;
  onCreateAdmin: (payload: {
    fullName: string;
    email: string;
    password: string;
  }) => Promise<boolean>;
}

export function CustomersTab({
  accounts,
  currentUserId,
  busy,
  onUpdateAccount,
  onCreateAdmin,
}: CustomersTabProps) {
  const [search, setSearch] = useState("");
  const [showCreateAdmin, setShowCreateAdmin] = useState(false);
  const [newAdminName, setNewAdminName] = useState("");
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [newAdminPassword, setNewAdminPassword] = useState("");

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter(
      (a) =>
        a.fullName.toLowerCase().includes(q) ||
        a.companyName.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.payTag.toLowerCase().includes(q) ||
        a.wallet.classicAddress.toLowerCase().includes(q)
    );
  }, [accounts, search]);

  const handleSubmitAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onCreateAdmin({
      fullName: newAdminName,
      email: newAdminEmail,
      password: newAdminPassword,
    });
    if (ok) {
      setShowCreateAdmin(false);
      setNewAdminName("");
      setNewAdminEmail("");
      setNewAdminPassword("");
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search profiles, @paytag, email, XRPL r-address..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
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
                    ${formatAdminUsd(acc.operatingBalanceUsd)}
                  </td>
                  <td className="py-3.5 px-4">
                    <select
                      aria-label={`KYB status for ${acc.payTag}`}
                      value={acc.kybStatus}
                      disabled={busy}
                      onChange={(e) =>
                        onUpdateAccount(acc.id, {
                          kybStatus: e.target.value as VerificationStatus,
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
                    {acc.id !== currentUserId && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          onUpdateAccount(acc.id, {
                            status:
                              acc.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE",
                          })
                        }
                        className={`px-2.5 py-1 rounded font-semibold border ${
                          acc.status === "ACTIVE"
                            ? "border-rose-300 text-rose-700 hover:bg-rose-50"
                            : "border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                        }`}
                      >
                        {acc.status === "ACTIVE" ? "Suspend" : "Activate"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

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
            <form onSubmit={handleSubmitAdmin} className="space-y-3 text-xs">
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
    </div>
  );
}
