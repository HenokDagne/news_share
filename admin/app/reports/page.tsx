'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { AdminShell } from '@/components/layout/admin-shell';
import { apiRequest } from '@/lib/api';
import {
  Search,
  Flag,
  Clock,
  CheckCircle2,
  FileWarning,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronRight as ViewArrow,
  User as UserIcon,
  FileText,
  RotateCcw,
} from 'lucide-react';

interface ReasonBreakdownItem {
  reason: string;
  count: number;
}

interface ReportTargetItem {
  id: string;
  targetKey: string;
  targetType: 'POST' | 'USER';
  targetUserId?: string;
  targetUsername?: string;
  targetUserAvatar?: string | null;
  targetUser?: {
    id: string;
    email?: string;
    status?: string;
    profile?: {
      username?: string;
      fullName?: string;
      avatarUrl?: string | null;
    };
  };
  targetPost?: {
    id: string;
    title?: string | null;
    content?: string | null;
    imageUrl?: string | null;
    status?: string;
    createdAt?: string;
  } | null;
  targetTitle?: string | null;
  targetContent?: string | null;
  targetImageUrl?: string | null;
  status: string;
  priorityScore: number;
  priorityLevel?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  reportCount: number;
  totalReportsCount: number;
  topReason?: string | null;
  reasonsBreakdown?: ReasonBreakdownItem[];
  firstReportedAt: string;
  lastReportedAt: string;
}

interface SummaryStats {
  reportedItems: number;
  pendingReviews: number;
  totalReports: number;
  resolvedReports: number;
}

function formatReasonLabel(reason?: string | null): string {
  if (!reason) return 'Other';
  const map: Record<string, string> = {
    SPAM: 'Spam',
    HARASSMENT: 'Harassment',
    HARASSMENT_BULLYING: 'Harassment & Bullying',
    HATE_SPEECH: 'Hate Speech',
    MISINFORMATION: 'Misinformation',
    VIOLENCE: 'Violence',
    VIOLENCE_INCITEMENT: 'Violence & Threats',
    NUDITY: 'Adult Content',
    ILLEGAL_CONTENT: 'Illegal Content',
    INAPPROPRIATE_CONTENT: 'Inappropriate Content',
    IMPERSONATION: 'Impersonation',
    SCAM_FRAUD: 'Scam or Fraud',
    SELF_HARM: 'Self-Harm',
    OTHER: 'Other',
  };
  if (map[reason]) return map[reason];
  return reason
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function getSimplePriority(item: ReportTargetItem): 'High' | 'Medium' | 'Low' {
  const level = item.priorityLevel?.toUpperCase();
  if (level === 'CRITICAL' || level === 'HIGH' || item.priorityScore >= 10) {
    return 'High';
  }
  if (level === 'MEDIUM' || item.priorityScore >= 5) {
    return 'Medium';
  }
  return 'Low';
}

function SimplePriorityBadge({ level }: { level: 'High' | 'Medium' | 'Low' }) {
  const styles =
    level === 'High'
      ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
      : level === 'Medium'
        ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
        : 'bg-slate-500/15 text-slate-300 border-slate-500/30';

  const dot =
    level === 'High'
      ? 'bg-rose-400'
      : level === 'Medium'
        ? 'bg-amber-400'
        : 'bg-slate-400';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {level}
    </span>
  );
}

function SimpleStatusBadge({ status }: { status: string }) {
  const normalized = status?.toUpperCase() || 'PENDING';
  const config: Record<string, { label: string; className: string }> = {
    PENDING: {
      label: 'Pending',
      className: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    },
    UNDER_REVIEW: {
      label: 'In Review',
      className: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    },
    ACTION_TAKEN: {
      label: 'Action Taken',
      className: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    },
    RESOLVED: {
      label: 'Resolved',
      className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    },
    REJECTED: {
      label: 'Dismissed',
      className: 'bg-gray-500/15 text-gray-300 border-gray-500/30',
    },
  };

  const item = config[normalized] || {
    label: normalized,
    className: 'bg-gray-500/15 text-gray-300 border-gray-500/30',
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${item.className}`}
    >
      {item.label}
    </span>
  );
}

function formatDate(dateStr?: string): string {
  if (!dateStr) return '—';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function ReportsPage() {
  const [cases, setCases] = useState<ReportTargetItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 15;
  const [activeQueue, setActiveQueue] = useState<'PENDING' | 'RESOLVED'>('PENDING');

  const [summary, setSummary] = useState<SummaryStats>({
    reportedItems: 0,
    pendingReviews: 0,
    totalReports: 0,
    resolvedReports: 0,
  });

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [targetTypeFilter, setTargetTypeFilter] = useState('');
  const [sortBy, setSortBy] = useState('priorityScore');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchSummaryStats = useCallback(async () => {
    try {
      const res = await apiRequest('/admin/report-cases?page=1&pageSize=100');
      const items: ReportTargetItem[] = res.items || [];
      const reportedItems = res.total ?? items.length;
      const pendingReviews = items.filter((i) =>
        ['PENDING', 'UNDER_REVIEW'].includes(i.status),
      ).length;
      const resolvedReports = items.filter((i) =>
        ['RESOLVED', 'ACTION_TAKEN', 'REJECTED'].includes(i.status),
      ).length;
      const totalReports = items.reduce(
        (acc, i) => acc + (i.totalReportsCount ?? i.reportCount ?? 0),
        0,
      );

      setSummary({
        reportedItems,
        pendingReviews,
        totalReports,
        resolvedReports,
      });
    } catch {
      // Keep existing summary values if background count fetch fails
    }
  }, []);

  const fetchCases = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        sort: sortBy,
        order: sortOrder,
        queue: activeQueue,
      });
      if (statusFilter) params.set('status', statusFilter);
      if (priorityFilter) params.set('priority', priorityFilter);
      if (targetTypeFilter) params.set('targetType', targetTypeFilter);
      if (debouncedSearch) params.set('q', debouncedSearch);

      const res = await apiRequest(`/admin/report-cases?${params.toString()}`);
      setCases(res.items || []);
      setTotal(res.total || 0);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load reports.');
    } finally {
      setIsLoading(false);
    }
  }, [page, activeQueue, statusFilter, priorityFilter, targetTypeFilter, debouncedSearch, sortBy, sortOrder]);

  useEffect(() => {
    fetchCases();
  }, [fetchCases]);

  useEffect(() => {
    fetchSummaryStats();
  }, [fetchSummaryStats]);

  const handleSortToggle = (field: string) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(field);
      setSortOrder('desc');
    }
    setPage(1);
  };

  const resetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setStatusFilter('');
    setPriorityFilter('');
    setTargetTypeFilter('');
    setSortBy('priorityScore');
    setSortOrder('desc');
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasActiveFilters = Boolean(
    debouncedSearch || statusFilter || priorityFilter || targetTypeFilter,
  );

  return (
    <AdminShell title="Reports">
      <div className="space-y-6">
        {/* Page Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-white">Reported Content &amp; Users</h1>
            <p className="text-sm text-gray-400 mt-0.5">
              Review community reports, inspect reported items, and take moderation action.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              fetchCases();
              fetchSummaryStats();
            }}
            className="inline-flex items-center gap-2 self-start rounded-xl border border-[#232733] bg-[#12141A] px-3.5 py-2 text-xs font-medium text-gray-300 hover:bg-[#181B22] hover:text-white transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {/* 4 Simplified Summary Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#232733] bg-[#12141A] p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-gray-400">Reported Items</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-400">
                <FileWarning className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-white">{summary.reportedItems}</p>
            <p className="mt-1 text-xs text-gray-500">Total unique posts and accounts</p>
          </div>

          <div className="rounded-2xl border border-[#232733] bg-[#12141A] p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-gray-400">Pending Reviews</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/10 text-amber-400">
                <Clock className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-amber-300">{summary.pendingReviews}</p>
            <p className="mt-1 text-xs text-gray-500">Waiting for reviewer decision</p>
          </div>

          <div className="rounded-2xl border border-[#232733] bg-[#12141A] p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-gray-400">Total Reports</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-500/10 text-rose-400">
                <Flag className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-white">{summary.totalReports}</p>
            <p className="mt-1 text-xs text-gray-500">Individual user submissions</p>
          </div>

          <div className="rounded-2xl border border-[#232733] bg-[#12141A] p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-gray-400">Resolved Reports</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-emerald-300">{summary.resolvedReports}</p>
            <p className="mt-1 text-xs text-gray-500">Completed or dismissed items</p>
          </div>
        </div>

        {/* Pending vs Resolved Queue Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveQueue('PENDING');
              setStatusFilter('');
              setPage(1);
            }}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold border transition-colors ${
              activeQueue === 'PENDING'
                ? 'border-[#FE2C55] bg-[#FE2C55]/15 text-white'
                : 'border-[#232733] bg-[#12141A] text-gray-400 hover:text-white'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            Pending Reports
            <span className="rounded-full bg-[#181B22] px-2 py-0.5 text-[11px] text-amber-300">
              {summary.pendingReviews}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveQueue('RESOLVED');
              setStatusFilter('');
              setPage(1);
            }}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold border transition-colors ${
              activeQueue === 'RESOLVED'
                ? 'border-emerald-500/70 bg-emerald-500/15 text-white'
                : 'border-[#232733] bg-[#12141A] text-gray-400 hover:text-white'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Resolved Reports
            <span className="rounded-full bg-[#181B22] px-2 py-0.5 text-[11px] text-emerald-300">
              {summary.resolvedReports}
            </span>
          </button>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="rounded-2xl border border-[#232733] bg-[#12141A] p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Search Box */}
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by username, post title, or keyword..."
                className="w-full rounded-xl border border-[#232733] bg-[#181B22] py-2 pl-10 pr-4 text-sm text-white placeholder-gray-500 focus:border-[#FE2C55] focus:outline-none"
              />
            </div>

            {/* Filters & Clear */}
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by status"
                className="rounded-xl border border-[#232733] bg-[#181B22] px-3 py-2 text-xs text-gray-200 focus:border-[#FE2C55] focus:outline-none"
              >
                {activeQueue === 'PENDING' ? (
                  <>
                    <option value="">All Pending</option>
                    <option value="PENDING">Pending</option>
                    <option value="UNDER_REVIEW">In Review</option>
                  </>
                ) : (
                  <>
                    <option value="">All Reviewed</option>
                    <option value="ACTION_TAKEN">Action Taken</option>
                    <option value="RESOLVED">Resolved</option>
                    <option value="REJECTED">Dismissed</option>
                  </>
                )}
              </select>

              <select
                value={targetTypeFilter}
                onChange={(e) => {
                  setTargetTypeFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by item type"
                className="rounded-xl border border-[#232733] bg-[#181B22] px-3 py-2 text-xs text-gray-200 focus:border-[#FE2C55] focus:outline-none"
              >
                <option value="">All Types</option>
                <option value="POST">Posts</option>
                <option value="USER">Users</option>
              </select>

              <select
                value={priorityFilter}
                onChange={(e) => {
                  setPriorityFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by priority"
                className="rounded-xl border border-[#232733] bg-[#181B22] px-3 py-2 text-xs text-gray-200 focus:border-[#FE2C55] focus:outline-none"
              >
                <option value="">All Priorities</option>
                <option value="HIGH">High Priority</option>
                <option value="MEDIUM">Medium Priority</option>
                <option value="LOW">Low Priority</option>
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="rounded-xl border border-[#232733] bg-[#181B22] px-3 py-2 text-xs font-medium text-gray-400 hover:text-white transition-colors"
                >
                  Clear Filters
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Reports Table */}
        <div className="overflow-hidden rounded-2xl border border-[#232733] bg-[#12141A]">
          {errorMsg && (
            <div className="border-b border-rose-500/30 bg-rose-500/10 px-6 py-3 text-sm text-rose-300">
              {errorMsg}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#232733] bg-[#181B22]/70 text-xs font-semibold text-gray-400">
                  <th className="py-3.5 pl-6 pr-4">Reported Content</th>
                  <th className="px-4 py-3.5">Reported User</th>
                  <th className="px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => handleSortToggle('totalReportsCount')}
                      className="inline-flex items-center gap-1 hover:text-white transition-colors"
                    >
                      Reports
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-4 py-3.5">Report Reasons</th>
                  <th className="px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => handleSortToggle('priorityScore')}
                      className="inline-flex items-center gap-1 hover:text-white transition-colors"
                    >
                      Priority
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => handleSortToggle('lastReportedAt')}
                      className="inline-flex items-center gap-1 hover:text-white transition-colors"
                    >
                      Reported Date
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="py-3.5 pl-4 pr-6 text-right">Action</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#232733] text-sm">
                {isLoading ? (
                  Array.from({ length: 6 }).map((_, idx) => (
                    <tr key={idx} className="animate-pulse">
                      <td className="py-4 pl-6 pr-4">
                        <div className="flex items-center gap-3">
                          <div className="h-11 w-11 rounded-xl bg-[#181B22]" />
                          <div className="space-y-1.5">
                            <div className="h-3.5 w-36 rounded bg-[#181B22]" />
                            <div className="h-3 w-20 rounded bg-[#181B22]" />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="h-3.5 w-24 rounded bg-[#181B22]" />
                      </td>
                      <td className="px-4 py-4">
                        <div className="h-3.5 w-12 rounded bg-[#181B22]" />
                      </td>
                      <td className="px-4 py-4">
                        <div className="h-5 w-28 rounded-full bg-[#181B22]" />
                      </td>
                      <td className="px-4 py-4">
                        <div className="h-5 w-16 rounded-full bg-[#181B22]" />
                      </td>
                      <td className="px-4 py-4">
                        <div className="h-5 w-20 rounded-full bg-[#181B22]" />
                      </td>
                      <td className="px-4 py-4">
                        <div className="h-3.5 w-24 rounded bg-[#181B22]" />
                      </td>
                      <td className="py-4 pl-4 pr-6 text-right">
                        <div className="ml-auto h-8 w-24 rounded-lg bg-[#181B22]" />
                      </td>
                    </tr>
                  ))
                ) : cases.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-14 text-center">
                      <div className="mx-auto flex max-w-sm flex-col items-center">
                        <CheckCircle2 className="h-10 w-10 text-gray-600 mb-3" />
                        <p className="text-sm font-medium text-white">No reported items found</p>
                        <p className="mt-1 text-xs text-gray-500">
                          {hasActiveFilters
                            ? 'Try adjusting or clearing your filters to see more reports.'
                            : 'When users submit reports, they will appear here for review.'}
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  cases.map((item) => {
                    const username =
                      item.targetUsername ||
                      item.targetUser?.profile?.username ||
                      item.targetUser?.email?.split('@')[0] ||
                      'unknown';
                    const avatarUrl =
                      item.targetUserAvatar || item.targetUser?.profile?.avatarUrl || null;
                    const postTitle =
                      item.targetTitle ||
                      item.targetPost?.title ||
                      item.targetContent ||
                      item.targetPost?.content ||
                      (item.targetType === 'USER'
                        ? `User profile @${username}`
                        : 'Reported post');
                    const thumbnailUrl = item.targetImageUrl || item.targetPost?.imageUrl || null;
                    const reportCount = item.totalReportsCount ?? item.reportCount ?? 1;
                    const mainReason = formatReasonLabel(
                      item.topReason || item.reasonsBreakdown?.[0]?.reason,
                    );
                    const extraReasonsCount = Math.max(
                      0,
                      (item.reasonsBreakdown?.length || 1) - 1,
                    );
                    const priority = getSimplePriority(item);

                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-[#181B22]/60 transition-colors"
                      >
                        {/* Reported Content */}
                        <td className="py-4 pl-6 pr-4">
                          <div className="flex items-center gap-3 min-w-[220px] max-w-[300px]">
                            {item.targetType === 'POST' ? (
                              thumbnailUrl ? (
                                <img
                                  src={thumbnailUrl}
                                  alt="Reported post thumbnail"
                                  className="h-11 w-11 shrink-0 rounded-xl object-cover border border-[#232733]"
                                />
                              ) : (
                                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#232733] bg-[#181B22] text-gray-400">
                                  <FileText className="h-5 w-5" />
                                </div>
                              )
                            ) : (
                              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#232733] bg-[#181B22] text-sky-400">
                                <UserIcon className="h-5 w-5" />
                              </div>
                            )}

                            <div className="min-w-0">
                              <p className="truncate font-medium text-white" title={postTitle}>
                                {postTitle}
                              </p>
                              <span className="text-xs text-gray-500">
                                {item.targetType === 'POST' ? 'Post' : 'User Account'}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* Reported User */}
                        <td className="px-4 py-4">
                          <div className="flex items-center gap-2.5 min-w-[140px]">
                            {avatarUrl ? (
                              <img
                                src={avatarUrl}
                                alt={username}
                                className="h-8 w-8 shrink-0 rounded-full object-cover border border-[#232733]"
                              />
                            ) : (
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#232733] bg-[#181B22] text-xs font-semibold text-gray-300">
                                {username.charAt(0).toUpperCase()}
                              </div>
                            )}
                            <span className="truncate text-sm font-medium text-gray-200 max-w-[140px]">
                              @{username}
                            </span>
                          </div>
                        </td>

                        {/* Reports */}
                        <td className="px-4 py-4 whitespace-nowrap">
                          <span className="inline-flex items-center rounded-lg bg-[#181B22] border border-[#232733] px-2.5 py-1 text-xs font-semibold text-white">
                            {reportCount} {reportCount === 1 ? 'report' : 'reports'}
                          </span>
                        </td>

                        {/* Report Reasons */}
                        <td className="px-4 py-4">
                          <div className="flex items-center gap-1.5 whitespace-nowrap">
                            <span className="rounded-md bg-[#181B22] border border-[#232733] px-2.5 py-1 text-xs text-gray-200">
                              {mainReason}
                            </span>
                            {extraReasonsCount > 0 && (
                              <span className="text-xs text-gray-500">
                                +{extraReasonsCount} more
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Priority */}
                        <td className="px-4 py-4 whitespace-nowrap">
                          <SimplePriorityBadge level={priority} />
                        </td>

                        {/* Status */}
                        <td className="px-4 py-4 whitespace-nowrap">
                          <SimpleStatusBadge status={item.status} />
                        </td>

                        {/* Reported Date */}
                        <td className="px-4 py-4 whitespace-nowrap text-xs text-gray-400">
                          {formatDate(item.lastReportedAt || item.firstReportedAt)}
                        </td>

                        {/* View Details */}
                        <td className="py-4 pl-4 pr-6 text-right whitespace-nowrap">
                          <Link
                            href={`/reports/${item.id}`}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#181B22] border border-[#232733] px-3 py-1.5 text-xs font-semibold text-white hover:border-[#FE2C55]/60 hover:bg-[#FE2C55]/10 transition-colors"
                          >
                            View Details
                            <ViewArrow className="h-3.5 w-3.5" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="flex flex-col gap-3 border-t border-[#232733] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-gray-400">
              Showing{' '}
              <span className="font-medium text-white">
                {total === 0 ? 0 : (page - 1) * pageSize + 1}
              </span>{' '}
              to{' '}
              <span className="font-medium text-white">
                {Math.min(page * pageSize, total)}
              </span>{' '}
              of <span className="font-medium text-white">{total}</span> reported items
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || isLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-[#232733] bg-[#181B22] px-3 py-1.5 text-xs font-medium text-gray-300 hover:text-white disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </button>
              <span className="px-2 text-xs text-gray-400">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages || isLoading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-[#232733] bg-[#181B22] px-3 py-1.5 text-xs font-medium text-gray-300 hover:text-white disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
