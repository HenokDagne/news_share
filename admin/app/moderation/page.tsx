'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { AdminShell } from '@/components/layout/admin-shell';
import { StatusBadge, PriorityBadge } from '@/components/ui/status-badge';
import { ConfirmModal } from '@/components/ui/confirm-modal';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  ShieldAlert,
  Clock,
  RotateCcw,
  UserCheck,
  FileText,
  History,
  CheckCircle,
  ExternalLink,
  Search,
} from 'lucide-react';
import Link from 'next/link';

export default function ModerationPage() {
  const { hasPermission } = useAuth();
  const [activeTab, setActiveTab] = useState<
    'QUEUE' | 'VIOLATIONS' | 'APPEALS' | 'RESTRICTIONS' | 'REMOVED_POSTS' | 'ACTIONS' | 'POLICY'
  >('QUEUE');

  // Queue State
  const [queue, setQueue] = useState<any[]>([]);

  // Violations & Strikes State
  const [violations, setViolations] = useState<any[]>([]);
  const [violationsTotal, setViolationsTotal] = useState(0);
  const [violationsPage, setViolationsPage] = useState(1);
  const [violationsSearch, setViolationsSearch] = useState('');
  const [violationsStatus, setViolationsStatus] = useState('');
  const [violationsSeverity, setViolationsSeverity] = useState('');
  const [reverseTarget, setReverseTarget] = useState<any | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  // Appeals State
  const [appeals, setAppeals] = useState<any[]>([]);
  const [appealsTotal, setAppealsTotal] = useState(0);
  const [appealsPage, setAppealsPage] = useState(1);
  const [appealsStatus, setAppealsStatus] = useState('');
  const [appealsSearch, setAppealsSearch] = useState('');
  const [reviewAppealTarget, setReviewAppealTarget] = useState<any | null>(null);
  const [appealDecision, setAppealDecision] = useState<'APPROVED' | 'REJECTED'>('APPROVED');
  const [appealDecisionReason, setAppealDecisionReason] = useState('');
  const [appealInternalNotes, setAppealInternalNotes] = useState('');
  const [appealResubmitAllowed, setAppealResubmitAllowed] = useState(false);

  // Policy State
  const [policy, setPolicy] = useState<any | null>(null);
  const [policySaving, setPolicySaving] = useState(false);

  // Restrictions State
  const [restrictions, setRestrictions] = useState<any[]>([]);

  // Removed Posts State
  const [removedPosts, setRemovedPosts] = useState<any[]>([]);
  const [restoreTargetPost, setRestoreTargetPost] = useState<any | null>(null);
  const [restoreLoading, setRestoreLoading] = useState(false);

  // Actions History State
  const [actions, setActions] = useState<any[]>([]);

  const [isLoading, setIsLoading] = useState(true);

  const fetchTabData = useCallback(async () => {
    setIsLoading(true);
    try {
      if (activeTab === 'QUEUE') {
        const res = await apiRequest<any>('/admin/moderation/queue');
        setQueue(Array.isArray(res) ? res : res?.items || []);
      } else if (activeTab === 'VIOLATIONS') {
        const q = new URLSearchParams({ page: String(violationsPage), pageSize: '15' });
        if (violationsSearch.trim()) q.set('q', violationsSearch.trim());
        if (violationsStatus) q.set('status', violationsStatus);
        if (violationsSeverity) q.set('severity', violationsSeverity);
        const res = await apiRequest<any>(`/admin/enforcement/violations?${q.toString()}`);
        setViolations(res?.items || []);
        setViolationsTotal(res?.total || 0);
      } else if (activeTab === 'APPEALS') {
        const q = new URLSearchParams({ page: String(appealsPage), pageSize: '15' });
        if (appealsStatus) q.set('status', appealsStatus);
        if (appealsSearch.trim()) q.set('q', appealsSearch.trim());
        const res = await apiRequest<any>(`/admin/enforcement/appeals?${q.toString()}`);
        setAppeals(res?.items || []);
        setAppealsTotal(res?.total || 0);
      } else if (activeTab === 'POLICY') {
        const res = await apiRequest<any>('/admin/enforcement/policy');
        setPolicy(res);
      } else if (activeTab === 'RESTRICTIONS') {
        const res = await apiRequest<any>('/admin/moderation/restrictions?active=true');
        setRestrictions(Array.isArray(res) ? res : res?.items || []);
      } else if (activeTab === 'REMOVED_POSTS') {
        const res = await apiRequest<any>('/admin/moderation/removed-posts');
        setRemovedPosts(Array.isArray(res) ? res : res?.items || []);
      } else if (activeTab === 'ACTIONS') {
        const res = await apiRequest<any>('/admin/moderation/actions');
        setActions(Array.isArray(res) ? res : res?.items || []);
      }
    } catch (err) {
      console.error('Failed to fetch moderation tab data:', err);
    } finally {
      setIsLoading(false);
    }
  }, [
    activeTab,
    violationsPage,
    violationsSearch,
    violationsStatus,
    violationsSeverity,
    appealsPage,
    appealsStatus,
    appealsSearch,
  ]);

  const handleReverseViolation = async () => {
    if (!reverseTarget || reverseReason.trim().length < 5) {
      alert('Please provide a reversal reason (minimum 5 characters).');
      return;
    }
    try {
      await apiRequest(`/admin/enforcement/violations/${reverseTarget.id}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ reason: reverseReason.trim() }),
      });
      setReverseTarget(null);
      setReverseReason('');
      fetchTabData();
    } catch (err: any) {
      alert(`Reversal failed: ${err.message}`);
    }
  };

  const handleReviewAppealSubmit = async () => {
    if (!reviewAppealTarget || appealDecisionReason.trim().length < 5) {
      alert('Decision reason must be at least 5 characters.');
      return;
    }
    try {
      await apiRequest(`/admin/enforcement/appeals/${reviewAppealTarget.id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          decision: appealDecision,
          decisionReason: appealDecisionReason.trim(),
          internalNotes: appealInternalNotes.trim() || undefined,
          resubmissionAllowed: appealDecision === 'REJECTED' ? appealResubmitAllowed : false,
        }),
      });
      setReviewAppealTarget(null);
      setAppealDecisionReason('');
      setAppealInternalNotes('');
      setAppealResubmitAllowed(false);
      fetchTabData();
    } catch (err: any) {
      alert(`Appeal review failed: ${err.message}`);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policy) return;
    setPolicySaving(true);
    try {
      const updated = await apiRequest('/admin/enforcement/policy', {
        method: 'PATCH',
        body: JSON.stringify({
          strikeExpirationDays: Number(policy.strikeExpirationDays),
          warningThreshold: Number(policy.warningThreshold),
          featureRestrictionThreshold: Number(policy.featureRestrictionThreshold),
          suspensionThreshold: Number(policy.suspensionThreshold),
          permanentBanThreshold: Number(policy.permanentBanThreshold),
          defaultRestrictionDays: Number(policy.defaultRestrictionDays),
          defaultSuspensionDays: Number(policy.defaultSuspensionDays),
          defaultRestrictionTypes: policy.defaultRestrictionTypes,
          permanentBanConditions: policy.permanentBanConditions,
          allowAppealResubmission: Boolean(policy.allowAppealResubmission),
        }),
      });
      setPolicy(updated);
      alert('Enforcement policy updated successfully.');
    } catch (err: any) {
      alert(`Failed to update policy: ${err.message}`);
    } finally {
      setPolicySaving(false);
    }
  };

  useEffect(() => {
    fetchTabData();
  }, [fetchTabData]);

  const handleRestorePost = async () => {
    if (!restoreTargetPost) return;
    setRestoreLoading(true);
    try {
      await apiRequest(`/admin/posts/${restoreTargetPost.id}/restore`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Post restored after moderation review' }),
      });
      alert('Post restored to public visibility.');
      setRestoreTargetPost(null);
      fetchTabData();
    } catch (err: any) {
      alert(`Restore failed: ${err.message}`);
    } finally {
      setRestoreLoading(false);
    }
  };

  const handleLiftRestriction = async (userId: string) => {
    if (!confirm('Are you sure you want to lift this restriction?')) return;
    try {
      await apiRequest(`/admin/users/${userId}/unban`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Restriction lifted from Moderation Hub' }),
      });
      alert('Restriction lifted successfully.');
      fetchTabData();
    } catch (err: any) {
      alert(`Failed to lift restriction: ${err.message}`);
    }
  };

  return (
    <AdminShell
      title="Content Moderation Hub"
      subtitle="Moderation queue triage, active sanctions monitoring, removed content, and decision history"
    >
      <div className="space-y-6">
        {/* Navigation Tabs */}
        <div className="flex overflow-x-auto border-b border-[#232733] pb-px">
          {[
            { key: 'QUEUE', label: 'Triage Queue', count: queue.length },
            { key: 'VIOLATIONS', label: 'Violations & Strikes', count: violationsTotal || violations.length },
            { key: 'APPEALS', label: 'Appeals Queue', count: appealsTotal || appeals.length },
            { key: 'RESTRICTIONS', label: 'Active Sanctions', count: restrictions.length },
            { key: 'REMOVED_POSTS', label: 'Removed Posts Archive', count: removedPosts.length },
            { key: 'ACTIONS', label: 'Decision Audit History', count: actions.length },
            { key: 'POLICY', label: 'Enforcement Policy', count: null },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as any)}
              className={`flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-xs font-semibold transition-all ${
                activeTab === tab.key
                  ? 'border-[#00F2FE] text-[#00F2FE]'
                  : 'border-transparent text-gray-400 hover:text-white'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== null && (
                <span className="rounded-full bg-[#181B22] px-2 py-0.5 text-[10px] text-gray-300">
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Tab 1: Queue */}
        {activeTab === 'QUEUE' && (
          <div className="rounded-2xl border border-[#232733] bg-[#12141A] p-6 shadow-xl">
            <h3 className="text-base font-bold text-white mb-4">
              Open Case Queue (Sorted by Priority Score)
            </h3>
            <div className="space-y-3">
              {isLoading ? (
                <div className="py-12 text-center text-gray-500">Loading queue...</div>
              ) : queue.length === 0 ? (
                <div className="py-12 text-center text-gray-500">
                  Queue is clear! No active pending cases.
                </div>
              ) : (
                queue.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between rounded-xl border border-[#232733] bg-[#181B22] p-4 transition-colors hover:border-[#2B303F]"
                  >
                    <div className="flex items-center gap-4">
                      <PriorityBadge priority={c.priorityScore} />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-white">
                            {c.targetType}: @{c.targetUser?.username}
                          </span>
                          <span className="rounded bg-[#232733] px-2 py-0.5 text-[10px] text-gray-300">
                            {c.reportCount} reports
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-gray-400">
                          Top Reason: <strong className="text-gray-200">{c.topReason}</strong>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-1.5 text-xs text-gray-400">
                        <Clock className="h-3.5 w-3.5" />
                        <span>{Math.round(c.ageHours ?? c.slaAgeHours ?? 0)}h open</span>
                      </div>
                      <Link
                        href={`/reports/${c.id}`}
                        className="rounded-xl bg-[#00F2FE] px-3.5 py-1.5 text-xs font-bold text-black hover:bg-[#25F4EE]"
                      >
                        Review
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Violations & Strikes */}
        {activeTab === 'VIOLATIONS' && (
          <div className="rounded-2xl border border-[#232733] bg-[#12141A] shadow-xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232733] p-5">
              <div>
                <h3 className="text-base font-bold text-white">Confirmed Violations &amp; Strikes</h3>
                <p className="text-xs text-gray-400">Only confirmed violations contribute to user strikes and enforcement escalation</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={violationsSearch}
                  onChange={(e) => {
                    setViolationsSearch(e.target.value);
                    setViolationsPage(1);
                  }}
                  placeholder="Search user, category, reason..."
                  className="rounded-lg border border-[#232733] bg-[#181B22] px-3 py-1.5 text-xs text-white placeholder-gray-500"
                />
                <select
                  value={violationsSeverity}
                  onChange={(e) => {
                    setViolationsSeverity(e.target.value);
                    setViolationsPage(1);
                  }}
                  className="rounded-lg border border-[#232733] bg-[#181B22] px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="">All Severities</option>
                  <option value="LOW">LOW</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HIGH">HIGH</option>
                  <option value="CRITICAL">CRITICAL</option>
                </select>
                <select
                  value={violationsStatus}
                  onChange={(e) => {
                    setViolationsStatus(e.target.value);
                    setViolationsPage(1);
                  }}
                  className="rounded-lg border border-[#232733] bg-[#181B22] px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="">All Statuses</option>
                  <option value="CONFIRMED">CONFIRMED</option>
                  <option value="REVERSED">REVERSED</option>
                </select>
              </div>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#232733] bg-[#181B22] text-gray-400">
                <tr>
                  <th className="px-5 py-3 font-semibold">User</th>
                  <th className="px-5 py-3 font-semibold">Category / Severity</th>
                  <th className="px-5 py-3 font-semibold">Action &amp; Strike</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Confirmed</th>
                  <th className="px-5 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232733]">
                {violations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-gray-500">No violations found.</td>
                  </tr>
                ) : (
                  violations.map((v) => (
                    <tr key={v.id} className="hover:bg-[#181B22]/50">
                      <td className="px-5 py-3.5 font-semibold text-white">
                        @{v.user?.profile?.username || v.userId?.substring(0, 8)}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="font-bold text-gray-200">{v.category}</span>
                        <span className="ml-2 rounded bg-[#232733] px-1.5 py-0.5 text-[10px] text-amber-300">
                          {v.severity}
                        </span>
                        <p className="mt-1 text-[11px] text-gray-400 line-clamp-1">{v.reason}</p>
                      </td>
                      <td className="px-5 py-3.5 text-gray-300">
                        <div className="font-mono text-[11px] text-[#00F2FE]">{v.actionTaken}</div>
                        {v.strike && (
                          <div className="text-[10px] text-gray-400 mt-0.5">
                            Strike: {v.strike.status} (wt {v.strike.weight}) • Exp {new Date(v.strike.expiresAt).toLocaleDateString()}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={v.status} />
                      </td>
                      <td className="px-5 py-3.5 text-gray-400">
                        {new Date(v.confirmedAt).toLocaleDateString()}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {v.status === 'CONFIRMED' && hasPermission('REPORTS_MODERATE') && (
                          <button
                            onClick={() => setReverseTarget(v)}
                            className="rounded-lg border border-amber-700/60 bg-amber-950/40 px-3 py-1 text-xs font-semibold text-amber-300 hover:bg-amber-900/50"
                          >
                            Reverse
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 3: Appeals Queue */}
        {activeTab === 'APPEALS' && (
          <div className="rounded-2xl border border-[#232733] bg-[#12141A] shadow-xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232733] p-5">
              <div>
                <h3 className="text-base font-bold text-white">Moderation Appeals Queue</h3>
                <p className="text-xs text-gray-400">Approving an appeal reverses the linked violation/strike and recalculates account standing</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={appealsSearch}
                  onChange={(e) => {
                    setAppealsSearch(e.target.value);
                    setAppealsPage(1);
                  }}
                  placeholder="Search appellant or reason..."
                  className="rounded-lg border border-[#232733] bg-[#181B22] px-3 py-1.5 text-xs text-white placeholder-gray-500"
                />
                <select
                  value={appealsStatus}
                  onChange={(e) => {
                    setAppealsStatus(e.target.value);
                    setAppealsPage(1);
                  }}
                  className="rounded-lg border border-[#232733] bg-[#181B22] px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="">All Statuses</option>
                  <option value="PENDING">PENDING</option>
                  <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                  <option value="APPROVED">APPROVED</option>
                  <option value="REJECTED">REJECTED</option>
                </select>
              </div>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#232733] bg-[#181B22] text-gray-400">
                <tr>
                  <th className="px-5 py-3 font-semibold">User</th>
                  <th className="px-5 py-3 font-semibold">Target</th>
                  <th className="px-5 py-3 font-semibold">Appeal Reason</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Submitted</th>
                  <th className="px-5 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232733]">
                {appeals.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-gray-500">No appeals found.</td>
                  </tr>
                ) : (
                  appeals.map((a) => (
                    <tr key={a.id} className="hover:bg-[#181B22]/50">
                      <td className="px-5 py-3.5 font-semibold text-white">
                        @{a.user?.profile?.username || a.userId?.substring(0, 8)}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-[11px] text-[#00F2FE]">
                        {a.targetType}
                      </td>
                      <td className="px-5 py-3.5 max-w-sm">
                        <p className="text-gray-200 line-clamp-2">{a.reason}</p>
                        {a.decisionReason && (
                          <p className="mt-1 text-[11px] text-gray-400">Decision: {a.decisionReason}</p>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={a.status} />
                      </td>
                      <td className="px-5 py-3.5 text-gray-400">
                        {new Date(a.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {(a.status === 'PENDING' || a.status === 'UNDER_REVIEW') &&
                          hasPermission('REPORTS_MODERATE') && (
                            <button
                              onClick={() => {
                                setReviewAppealTarget(a);
                                setAppealDecision('APPROVED');
                              }}
                              className="rounded-lg bg-[#00F2FE] px-3 py-1 text-xs font-bold text-black hover:bg-[#25F4EE]"
                            >
                              Review Appeal
                            </button>
                          )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 4: Configurable Enforcement Policy */}
        {activeTab === 'POLICY' && policy && (
          <form onSubmit={handleSavePolicy} className="rounded-2xl border border-[#232733] bg-[#12141A] p-6 shadow-xl space-y-6">
            <div className="flex items-center justify-between border-b border-[#232733] pb-4">
              <div>
                <h3 className="text-base font-bold text-white">Configurable Enforcement Policy</h3>
                <p className="text-xs text-gray-400">
                  Configure strike thresholds, expiration windows, restriction durations, and permanent ban rules
                </p>
              </div>
              {!hasPermission('ENFORCEMENT_POLICY_MANAGE') && (
                <span className="rounded-lg bg-amber-950/50 border border-amber-800/50 px-3 py-1 text-[11px] text-amber-300">
                  Read-only (Requires ENFORCEMENT_POLICY_MANAGE)
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 text-xs">
              <div>
                <label className="text-gray-400 font-semibold block mb-1">Strike Expiration (Days)</label>
                <input
                  type="number"
                  min={1}
                  max={730}
                  disabled={!hasPermission('ENFORCEMENT_POLICY_MANAGE')}
                  value={policy.strikeExpirationDays}
                  onChange={(e) => setPolicy({ ...policy, strikeExpirationDays: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#232733] bg-[#181B22] px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="text-gray-400 font-semibold block mb-1">Warning Threshold</label>
                <input
                  type="number"
                  min={1}
                  disabled={!hasPermission('ENFORCEMENT_POLICY_MANAGE')}
                  value={policy.warningThreshold}
                  onChange={(e) => setPolicy({ ...policy, warningThreshold: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#232733] bg-[#181B22] px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="text-gray-400 font-semibold block mb-1">Feature Restriction Threshold (Strikes)</label>
                <input
                  type="number"
                  min={1}
                  disabled={!hasPermission('ENFORCEMENT_POLICY_MANAGE')}
                  value={policy.featureRestrictionThreshold}
                  onChange={(e) => setPolicy({ ...policy, featureRestrictionThreshold: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#232733] bg-[#181B22] px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="text-gray-400 font-semibold block mb-1">Temporary Suspension Threshold (Strikes)</label>
                <input
                  type="number"
                  min={1}
                  disabled={!hasPermission('ENFORCEMENT_POLICY_MANAGE')}
                  value={policy.suspensionThreshold}
                  onChange={(e) => setPolicy({ ...policy, suspensionThreshold: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#232733] bg-[#181B22] px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="text-gray-400 font-semibold block mb-1">Permanent Ban Threshold (Strikes)</label>
                <input
                  type="number"
                  min={1}
                  disabled={!hasPermission('ENFORCEMENT_POLICY_MANAGE')}
                  value={policy.permanentBanThreshold}
                  onChange={(e) => setPolicy({ ...policy, permanentBanThreshold: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#232733] bg-[#181B22] px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="text-gray-400 font-semibold block mb-1">Default Feature Restriction Days</label>
                <input
                  type="number"
                  min={1}
                  disabled={!hasPermission('ENFORCEMENT_POLICY_MANAGE')}
                  value={policy.defaultRestrictionDays}
                  onChange={(e) => setPolicy({ ...policy, defaultRestrictionDays: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#232733] bg-[#181B22] px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="text-gray-400 font-semibold block mb-1">Default Suspension Days</label>
                <input
                  type="number"
                  min={1}
                  disabled={!hasPermission('ENFORCEMENT_POLICY_MANAGE')}
                  value={policy.defaultSuspensionDays}
                  onChange={(e) => setPolicy({ ...policy, defaultSuspensionDays: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#232733] bg-[#181B22] px-3 py-2 text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-6 text-xs">
              <label className="flex items-center gap-2 text-gray-200 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!hasPermission('ENFORCEMENT_POLICY_MANAGE')}
                  checked={policy.permanentBanConditions?.criticalSeverityAutoBan !== false}
                  onChange={(e) =>
                    setPolicy({
                      ...policy,
                      permanentBanConditions: {
                        ...(policy.permanentBanConditions || {}),
                        criticalSeverityAutoBan: e.target.checked,
                      },
                    })
                  }
                  className="rounded border-[#232733] bg-[#181B22]"
                />
                <span>Auto-ban on CRITICAL severity violations</span>
              </label>
              <label className="flex items-center gap-2 text-gray-200 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!hasPermission('ENFORCEMENT_POLICY_MANAGE')}
                  checked={Boolean(policy.allowAppealResubmission)}
                  onChange={(e) =>
                    setPolicy({ ...policy, allowAppealResubmission: e.target.checked })
                  }
                  className="rounded border-[#232733] bg-[#181B22]"
                />
                <span>Allow repeat appeal resubmissions globally</span>
              </label>
            </div>

            {hasPermission('ENFORCEMENT_POLICY_MANAGE') && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={policySaving}
                  className="rounded-xl bg-[#00F2FE] px-5 py-2.5 text-xs font-bold text-black hover:bg-[#25F4EE] disabled:opacity-50"
                >
                  {policySaving ? 'Saving Policy...' : 'Save Enforcement Policy'}
                </button>
              </div>
            )}
          </form>
        )}

        {/* Tab 2: Active Restrictions */}
        {activeTab === 'RESTRICTIONS' && (
          <div className="rounded-2xl border border-[#232733] bg-[#12141A] shadow-xl overflow-hidden">
            <div className="p-5 border-b border-[#232733]">
              <h3 className="text-base font-bold text-white">
                Active Enforcements & Sanctions
              </h3>
              <p className="text-xs text-gray-400">
                Temporary suspensions and permanent account bans currently in effect
              </p>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#232733] bg-[#181B22] text-gray-400">
                <tr>
                  <th className="px-5 py-3 font-semibold">Sanction Type</th>
                  <th className="px-5 py-3 font-semibold">User</th>
                  <th className="px-5 py-3 font-semibold">Public Reason</th>
                  <th className="px-5 py-3 font-semibold">Internal Reason</th>
                  <th className="px-5 py-3 font-semibold">Starts At</th>
                  <th className="px-5 py-3 font-semibold">Expires At</th>
                  <th className="px-5 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232733]">
                {restrictions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-gray-500">
                      No active sanctions recorded.
                    </td>
                  </tr>
                ) : (
                  restrictions.map((r) => (
                    <tr key={r.id} className="hover:bg-[#181B22]/50">
                      <td className="px-5 py-3.5">
                        <StatusBadge status={r.type} />
                      </td>
                      <td className="px-5 py-3.5 font-bold text-white">
                        @{r.username || r.user?.username || r.userId.substring(0, 8)}
                      </td>
                      <td className="px-5 py-3.5 text-gray-300">{r.publicReason || 'None'}</td>
                      <td className="px-5 py-3.5 text-gray-400">{r.reason}</td>
                      <td className="px-5 py-3.5 text-gray-400">
                        {new Date(r.startsAt).toLocaleDateString()}
                      </td>
                      <td className="px-5 py-3.5 text-gray-400">
                        {r.expiresAt ? new Date(r.expiresAt).toLocaleDateString() : 'Permanent'}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {hasPermission('USERS_BAN') && (
                          <button
                            onClick={() => handleLiftRestriction(r.userId)}
                            className="rounded-lg bg-emerald-950/60 border border-emerald-800/60 px-3 py-1 text-xs font-semibold text-emerald-400 hover:bg-emerald-900/60"
                          >
                            Lift Sanction
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 3: Removed Posts */}
        {activeTab === 'REMOVED_POSTS' && (
          <div className="rounded-2xl border border-[#232733] bg-[#12141A] shadow-xl overflow-hidden">
            <div className="p-5 border-b border-[#232733]">
              <h3 className="text-base font-bold text-white">
                Archived & Removed Post Catalog
              </h3>
              <p className="text-xs text-gray-400">
                Posts removed by moderation team. Media retained for evidence retention period.
              </p>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#232733] bg-[#181B22] text-gray-400">
                <tr>
                  <th className="px-5 py-3 font-semibold">Post Title</th>
                  <th className="px-5 py-3 font-semibold">Author</th>
                  <th className="px-5 py-3 font-semibold">Removal Policy Reason</th>
                  <th className="px-5 py-3 font-semibold">Removed Date</th>
                  <th className="px-5 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232733]">
                {removedPosts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-gray-500">
                      No posts currently marked as removed.
                    </td>
                  </tr>
                ) : (
                  removedPosts.map((p) => (
                    <tr key={p.id} className="hover:bg-[#181B22]/50">
                      <td className="px-5 py-3.5">
                        <span className="font-bold text-white">{p.title || 'Untitled Post'}</span>
                        <p className="text-[11px] text-gray-400 line-clamp-1">{p.content}</p>
                      </td>
                      <td className="px-5 py-3.5 text-gray-300">
                        @{p.author?.username || p.author?.profile?.username}
                      </td>
                      <td className="px-5 py-3.5 text-rose-400 font-medium">
                        {p.removalReason || 'Violation of terms'}
                      </td>
                      <td className="px-5 py-3.5 text-gray-400">
                        {p.removedAt ? new Date(p.removedAt).toLocaleDateString() : 'N/A'}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {hasPermission('POSTS_REMOVE') && (
                          <button
                            onClick={() => setRestoreTargetPost(p)}
                            className="flex items-center gap-1.5 ml-auto rounded-lg bg-[#232733] px-3 py-1 text-xs font-semibold text-white hover:bg-[#00F2FE] hover:text-black transition-colors"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Restore Post</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 4: Action History */}
        {activeTab === 'ACTIONS' && (
          <div className="rounded-2xl border border-[#232733] bg-[#12141A] shadow-xl overflow-hidden">
            <div className="p-5 border-b border-[#232733]">
              <h3 className="text-base font-bold text-white">
                Historical Moderation Audit Trail
              </h3>
              <p className="text-xs text-gray-400">
                Log of all enforcement decisions, content removals, warnings, and sanctions
              </p>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#232733] bg-[#181B22] text-gray-400">
                <tr>
                  <th className="px-5 py-3 font-semibold">Action</th>
                  <th className="px-5 py-3 font-semibold">Target User</th>
                  <th className="px-5 py-3 font-semibold">Policy Ref</th>
                  <th className="px-5 py-3 font-semibold">Internal Reason</th>
                  <th className="px-5 py-3 font-semibold">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232733]">
                {(!Array.isArray(actions) || actions.length === 0) ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-gray-500">
                      No moderation actions recorded yet.
                    </td>
                  </tr>
                ) : (
                  (Array.isArray(actions) ? actions : []).map((a) => (
                    <tr key={a.id} className="hover:bg-[#181B22]/50">
                      <td className="px-5 py-3.5 font-bold text-white">
                        <StatusBadge status={a.type} />
                      </td>
                      <td className="px-5 py-3.5 text-gray-300">
                        @{a.targetUsername || a.targetUser?.username || a.targetUserId?.substring(0, 8)}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-gray-400">
                        {a.policyRef || 'GEN-1'}
                      </td>
                      <td className="px-5 py-3.5 text-gray-400">{a.reason}</td>
                      <td className="px-5 py-3.5 text-gray-500">
                        {new Date(a.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Confirm Restore Post Modal */}
      <ConfirmModal
        isOpen={Boolean(restoreTargetPost)}
        title={`Restore Post "${restoreTargetPost?.title || 'Selected Post'}"?`}
        description="Restoring this post will return it to active public visibility across user feeds and profiles."
        confirmLabel="Restore Post to Platform"
        isLoading={restoreLoading}
        onConfirm={handleRestorePost}
        onClose={() => setRestoreTargetPost(null)}
      />

      {/* Reverse Violation Modal */}
      {reverseTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#232733] bg-[#12141A] p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white">Reverse Violation &amp; Recalculate Standing</h3>
            <p className="text-xs text-gray-400">
              Reversing this violation revokes any associated strike and lifts invalidated restrictions.
            </p>
            <textarea
              rows={3}
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="Document reason for reversing this violation (min 5 chars)..."
              className="w-full rounded-xl border border-[#232733] bg-[#181B22] p-3 text-xs text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setReverseTarget(null)}
                className="rounded-xl border border-[#232733] px-4 py-2 text-xs text-gray-300"
              >
                Cancel
              </button>
              <button
                onClick={handleReverseViolation}
                className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-black hover:bg-amber-400"
              >
                Confirm Reversal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Review Appeal Modal */}
      {reviewAppealTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[#232733] bg-[#12141A] p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white">
              Review Appeal ({reviewAppealTarget.targetType})
            </h3>
            <div className="rounded-xl border border-[#232733] bg-[#181B22] p-3 text-xs text-gray-300">
              <span className="text-[10px] font-bold uppercase text-gray-500 block mb-1">User Appeal Reason</span>
              {reviewAppealTarget.reason}
              {reviewAppealTarget.details && (
                <p className="mt-2 text-gray-400">{reviewAppealTarget.details}</p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAppealDecision('APPROVED')}
                className={`rounded-xl border py-2 text-xs font-bold ${
                  appealDecision === 'APPROVED'
                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400'
                    : 'border-[#232733] bg-[#181B22] text-gray-400'
                }`}
              >
                Approve &amp; Reverse
              </button>
              <button
                type="button"
                onClick={() => setAppealDecision('REJECTED')}
                className={`rounded-xl border py-2 text-xs font-bold ${
                  appealDecision === 'REJECTED'
                    ? 'border-rose-500 bg-rose-500/10 text-rose-400'
                    : 'border-[#232733] bg-[#181B22] text-gray-400'
                }`}
              >
                Reject Appeal
              </button>
            </div>
            <textarea
              rows={2}
              value={appealDecisionReason}
              onChange={(e) => setAppealDecisionReason(e.target.value)}
              placeholder="User-facing decision reason (min 5 chars)..."
              className="w-full rounded-xl border border-[#232733] bg-[#181B22] p-3 text-xs text-white"
            />
            <textarea
              rows={2}
              value={appealInternalNotes}
              onChange={(e) => setAppealInternalNotes(e.target.value)}
              placeholder="Internal staff notes (never exposed to user)..."
              className="w-full rounded-xl border border-[#232733] bg-[#181B22] p-3 text-xs text-white"
            />
            {appealDecision === 'REJECTED' && (
              <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={appealResubmitAllowed}
                  onChange={(e) => setAppealResubmitAllowed(e.target.checked)}
                />
                <span>Allow user to resubmit this appeal later</span>
              </label>
            )}
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setReviewAppealTarget(null)}
                className="rounded-xl border border-[#232733] px-4 py-2 text-xs text-gray-300"
              >
                Cancel
              </button>
              <button
                onClick={handleReviewAppealSubmit}
                className="rounded-xl bg-[#00F2FE] px-4 py-2 text-xs font-bold text-black hover:bg-[#25F4EE]"
              >
                Submit Decision
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
