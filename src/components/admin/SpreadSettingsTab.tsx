"use client";

import React from "react";
import { Check } from "lucide-react";
import { AdminDashboardPayload } from "./types";

interface SpreadSettingsTabProps {
  spreadConfig: AdminDashboardPayload["spreadConfig"];
  spreadDrafts: Record<string, string>;
  onDraftChange: (currency: string, value: string) => void;
  onSaveSpread: (currency: string) => void;
  onResetSpreads: () => void;
  busy: boolean;
}

export function SpreadSettingsTab({
  spreadConfig,
  spreadDrafts,
  onDraftChange,
  onSaveSpread,
  onResetSpreads,
  busy,
}: SpreadSettingsTabProps) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Live FX Spread Basis-Point Configuration
          </h2>
          <p className="text-xs text-slate-500">
            Changes immediately apply to all new customer quotes and settlements
            (100 bps = 1.00%).
          </p>
        </div>
        <button
          type="button"
          onClick={onResetSpreads}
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
            {spreadConfig.map((sc) => {
              const draftNum = Number(
                spreadDrafts[sc.currency] ?? sc.currentBps
              );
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
                      onChange={(e) => onDraftChange(sc.currency, e.target.value)}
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
                      onClick={() => onSaveSpread(sc.currency)}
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
  );
}
