import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { api } from '../services/api.ts';
import { TransactionRecord } from '../types/index.ts';

const PAYMENT_METHODS = [
  'all',
  'Credit Card',
  'Debit Card',
  'UPI',
  'Bank Transfer',
  'Digital Wallet',
];

export function TransactionsPage() {
  const { user } = useAuth();

  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [date, setDate] = useState('all');
  const [paymentMethod, setPaymentMethod] = useState('all');
  const [sortBy, setSortBy] = useState('transactionDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 12,
    total: 0,
    totalPages: 1,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const loadTransactions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getTransactions({
        search,
        status,
        date,
        paymentMethod,
        sortBy,
        sortDir,
        page,
        limit: 12,
      });
      setTransactions(res.transactions);
      setPagination(res.pagination);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load transactions.');
    } finally {
      setLoading(false);
    }
  }, [search, status, date, paymentMethod, sortBy, sortDir, page]);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
    setPage(1);
  };

  const handleExportCsv = async () => {
    setExportMsg(null);
    try {
      const qs = new URLSearchParams({ status, date }).toString();
      await api.downloadCsvFile(
        `/api/reports/export?${qs}`,
        `flowpilot-transactions-${status}-${date}.csv`
      );
      setExportMsg('CSV export downloaded successfully.');
    } catch (err) {
      setExportMsg(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const canExport = user?.role === 'admin' || user?.role === 'manager';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Transaction Management
          </h2>
          <p className="text-sm text-slate-400 tabular-nums">
            {pagination.total} matching records in persisted database · Search, filter, sort, and inspect failure diagnostics.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={!canExport}
          title={
            canExport
              ? 'Export filtered records as CSV'
              : 'Requires Manager or Admin role to export CSV'
          }
          className="self-start sm:self-auto px-4 py-2 rounded-lg bg-[#0D1629] hover:bg-slate-800 disabled:opacity-45 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-2 whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{canExport ? 'Export Filtered CSV' : 'CSV Export (Manager/Admin)'}</span>
        </button>
      </div>

      {exportMsg && (
        <p className="text-xs text-blue-300">{exportMsg}</p>
      )}

      {/* Filter Toolbar */}
      <section className="p-4 rounded-xl bg-[#0D1629] border border-slate-800/90 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search TXN ID, customer reference, name, or failure reason..."
            className="w-full pl-10 pr-4 py-2 rounded-lg bg-[#070D19] border border-slate-700/80 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>

        {/* Interactive Status Segmented Control */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#070D19] border border-slate-800 shrink-0">
          {(['all', 'successful', 'failed', 'pending'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStatus(st);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                status === st
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter by timeframe"
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-lg bg-[#070D19] border border-slate-700/80 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
        >
          <option value="all">All Dates</option>
          <option value="today">Today</option>
          <option value="yesterday">Yesterday</option>
          <option value="last_7_days">Last 7 Days</option>
          <option value="last_30_days">Last 30 Days</option>
        </select>

        <select
          aria-label="Filter by payment method"
          value={paymentMethod}
          onChange={(e) => {
            setPaymentMethod(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-lg bg-[#070D19] border border-slate-700/80 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
        >
          {PAYMENT_METHODS.map((pm) => (
            <option key={pm} value={pm}>
              {pm === 'all' ? 'All Methods' : pm}
            </option>
          ))}
        </select>
      </section>

      {error && (
        <div className="p-4 rounded-xl bg-red-950/50 border border-red-800 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* High-Density Transaction Data Table */}
      <section className="rounded-xl bg-[#0D1629] border border-slate-800/90 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs text-slate-400">
                <th className="py-3.5 px-5 font-medium">
                  <button
                    type="button"
                    onClick={() => toggleSort('transactionId')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    <span>Transaction ID</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3.5 px-4 font-medium">Customer Reference</th>
                <th className="py-3.5 px-4 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('amount')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    <span>Amount</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3.5 px-4 font-medium">
                  <button
                    type="button"
                    onClick={() => toggleSort('transactionDate')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    <span>Date</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3.5 px-4 font-medium">Status</th>
                <th className="py-3.5 px-4 font-medium">Method</th>
                <th className="py-3.5 px-5 font-medium">Failure Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-xs">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={7} className="py-3.5 px-5">
                      <div className="h-4 bg-slate-800/60 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 px-5 text-center text-slate-400">
                    No transactions match the current search and filter criteria.
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 px-5 font-mono text-blue-400 tabular-nums whitespace-nowrap">
                      {tx.transactionId}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="text-slate-100 font-medium">{tx.customerName}</span>
                      <span className="text-slate-500"> · </span>
                      <span className="font-mono text-slate-400">{tx.customerReference}</span>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-100 whitespace-nowrap">
                      ${tx.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {new Date(tx.transactionDate).toLocaleString([], {
                        month: 'short',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 capitalize whitespace-nowrap font-medium">
                      <span
                        className={
                          tx.status === 'successful'
                            ? 'text-emerald-400'
                            : tx.status === 'failed'
                              ? 'text-red-400'
                              : 'text-amber-400'
                        }
                      >
                        {tx.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                      {tx.paymentMethod}
                    </td>
                    <td className="py-3 px-5 text-slate-400 whitespace-nowrap">
                      {tx.failureReason ? (
                        <span>
                          {tx.failureReason}{' '}
                          <span className="font-mono text-[11px] text-slate-500">
                            ({tx.gatewayCode})
                          </span>
                        </span>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-5 py-3.5 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
          <span className="tabular-nums">
            Page {pagination.page} of {pagination.totalPages} · {pagination.total} records
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg bg-[#070D19] hover:bg-slate-800 disabled:opacity-40 border border-slate-800 text-slate-200 inline-flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              className="px-3 py-1.5 rounded-lg bg-[#070D19] hover:bg-slate-800 disabled:opacity-40 border border-slate-800 text-slate-200 inline-flex items-center gap-1"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
