"use client";

import React from "react";
import { BarChart3, DollarSign, TrendingUp, Users } from "lucide-react";
import { AdminDashboardPayload, formatAdminUsd } from "./types";

interface SpreadAnalyticsTabProps {
  data: AdminDashboardPayload;
}

export function SpreadAnalyticsTab({ data }: SpreadAnalyticsTabProps) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#0a1929] text-white rounded-xl p-5 border border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>Total Company Spread Profit</span>
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-400 mt-2">
            +${formatAdminUsd(data.summary.totalSpreadProfitUsd)}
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
            ${formatAdminUsd(data.summary.totalSettledVolumeUsd)}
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
            {(data.summary.weightedAvgSpreadBps / 100).toFixed(2)}% effective
            margin across volume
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
            ${formatAdminUsd(data.summary.totalCustomerBalancesUsd)} total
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
                    +${formatAdminUsd(row.spreadProfitUsd)}
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    style={{ width: `${Math.max(4, row.sharePct)}%` }}
                    className="h-full bg-blue-600"
                  />
                </div>
                <div className="flex justify-between text-[11px] text-slate-500 font-mono">
                  <span>Volume: ${formatAdminUsd(row.volumeUsd)}</span>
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
                  <th className="py-3 px-4 text-right">Spread Profit</th>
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
                      ${formatAdminUsd(c.volumeUsd)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                      +${formatAdminUsd(c.spreadProfitUsd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
