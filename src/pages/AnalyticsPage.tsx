import React, { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api.ts';
import { TransactionAnalytics } from '../types/index.ts';

const STATUS_COLORS = ['#10B981', '#EF4444', '#F59E0B'];

export function AnalyticsPage() {
  const [date, setDate] = useState('all');
  const [paymentMethod, setPaymentMethod] = useState('all');
  const [data, setData] = useState<TransactionAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getTransactionAnalytics({ date, paymentMethod });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to compute analytics.');
    } finally {
      setLoading(false);
    }
  }, [date, paymentMethod]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Transaction Analytics
          </h2>
          <p className="text-sm text-slate-400">
            All metrics, failure distributions, and monetary totals are computed live from persisted database records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex p-1 rounded-lg bg-[#0D1629] border border-slate-800">
            {[
              { id: 'today', label: 'Today' },
              { id: 'last_7_days', label: '7 Days' },
              { id: 'last_30_days', label: '30 Days' },
              { id: 'all', label: 'All Time' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDate(opt.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  date === opt.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter analytics by payment method"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#0D1629] border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Payment Methods</option>
            <option value="Credit Card">Credit Card</option>
            <option value="Debit Card">Debit Card</option>
            <option value="UPI">UPI</option>
            <option value="Bank Transfer">Bank Transfer</option>
            <option value="Digital Wallet">Digital Wallet</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-950/50 border border-red-800 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* KPI Grid */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-1.5">
          <p className="text-xs text-slate-400">Total Transactions</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-white">
            {data ? data.totals.totalTransactions : '—'}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {data ? `Avg $${data.totals.averageAmount.toFixed(2)}` : 'Computing...'}
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-1.5">
          <p className="text-xs text-slate-400">Failure Rate</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-red-400">
            {data ? `${data.totals.failureRate}%` : '—'}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {data ? `${data.totals.failed} failed of ${data.totals.totalTransactions}` : 'Computing...'}
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-1.5">
          <p className="text-xs text-slate-400">Processed Volume</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-400">
            {data
              ? `$${data.totals.totalAmount.toLocaleString(undefined, { maximumFractionDigits: 0 })}`
              : '—'}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {data
              ? `$${data.totals.failedAmount.toLocaleString(undefined, { maximumFractionDigits: 0 })} failed volume`
              : 'Computing...'}
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-1.5">
          <p className="text-xs text-slate-400">Most Common Failure</p>
          <p className="text-lg font-bold text-blue-400 truncate">
            {data?.totals.mostCommonFailureReason || (loading ? '...' : 'None')}
          </p>
          <p className="text-xs text-slate-500 tabular-nums">
            {data?.totals.mostCommonFailureReason
              ? `${data.totals.mostCommonFailureCount} occurrences`
              : 'No failures in selected window'}
          </p>
        </div>
      </section>

      {/* Primary Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 p-6 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-white">Daily Transaction Volume &amp; Outcomes</h3>
            <p className="text-xs text-slate-400">
              Daily breakdown of successful, failed, and pending payments
            </p>
          </div>
          <div className="h-72">
            {data && data.dailyTrends.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.dailyTrends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                    tickFormatter={(v: string) => v.slice(5)}
                  />
                  <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B1221',
                      border: '1px solid #1E293B',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="successful"
                    name="Successful"
                    stroke="#10B981"
                    fill="#10B981"
                    fillOpacity={0.18}
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="failed"
                    name="Failed"
                    stroke="#EF4444"
                    fill="#EF4444"
                    fillOpacity={0.18}
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="pending"
                    name="Pending"
                    stroke="#F59E0B"
                    fill="#F59E0B"
                    fillOpacity={0.12}
                    strokeWidth={1.5}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No trend records for the selected filters.
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-4 p-6 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-white">Outcome Split</h3>
            <p className="text-xs text-slate-400">Successful vs Failed vs Pending</p>
          </div>
          <div className="h-56">
            {data ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.statusBreakdown}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={3}
                  >
                    {data.statusBreakdown.map((entry, idx) => (
                      <Cell key={entry.name} fill={STATUS_COLORS[idx % STATUS_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B1221',
                      border: '1px solid #1E293B',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : null}
          </div>
          {data && (
            <div className="space-y-1.5 pt-2 border-t border-slate-800/80 text-xs">
              {data.statusBreakdown.map((item, idx) => (
                <div key={item.name} className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-300">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: STATUS_COLORS[idx] }}
                    />
                    <span>{item.name}</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {item.count} · ${item.amount.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Bottom Row: Failure Reason Bar + Payment Method Volume Table */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 p-6 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-white">Failure Reason Frequency</h3>
            <p className="text-xs text-slate-400">Exact count of failed payments by gateway cause</p>
          </div>
          <div className="h-64">
            {data && data.failureReasonDistribution.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.failureReasonDistribution}
                  layout="vertical"
                  margin={{ left: 10, right: 16 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" horizontal={false} />
                  <XAxis type="number" tick={{ fill: '#94A3B8', fontSize: 11 }} allowDecimals={false} />
                  <YAxis
                    type="category"
                    dataKey="reason"
                    width={132}
                    tick={{ fill: '#CBD5E1', fontSize: 11 }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B1221',
                      border: '1px solid #1E293B',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" name="Failed Payments" fill="#3B82F6" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No failed payments in selected timeframe.
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-6 p-6 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-white">Payment Method Performance</h3>
            <p className="text-xs text-slate-400">Volume, total count, and failure rate by rail</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Payment Method</th>
                  <th className="py-2.5 px-3 font-medium text-right">Transactions</th>
                  <th className="py-2.5 px-3 font-medium text-right">Failed</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Total Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {data?.paymentMethodBreakdown.map((m) => (
                  <tr key={m.method}>
                    <td className="py-3 pr-3 font-medium text-slate-200">{m.method}</td>
                    <td className="py-3 px-3 font-mono tabular-nums text-right text-slate-300">
                      {m.total}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-right text-red-400">
                      {m.failed}
                    </td>
                    <td className="py-3 pl-3 font-mono tabular-nums text-right text-slate-100">
                      ${m.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
