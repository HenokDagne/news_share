'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AdminShell } from '@/components/layout/admin-shell';
import { ConfirmModal } from '@/components/ui/confirm-modal';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Trash2,
  AlertTriangle,
  ShieldBan,
  CheckCircle2,
  Clock,
  FileText,
  User as UserIcon,
  ExternalLink,
  History,
  Flag,
  RotateCcw,
  Lock,
} from 'lucide-react';

type SelectedAction = 'REMOVE' | 'WARN' | 'RESTRICT' | 'DISMISS' | null;
type RestrictScope = 'FEATURE_RESTRICTION' | 'SUSPENSION' | 'DEACTIVATE' | 'PERMANENT_BAN';
type SeverityLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

interface CategoryOption {
  code: string;
  label: string;
  description?: string;
  defaultSeverity?: SeverityLevel;
  enabled?: boolean;
}

const FALLBACK_CATEGORIES: CategoryOption[] = [
  { code: 'HARASSMENT', label: 'Harassment & Bullying', defaultSeverity: 'MEDIUM' },
  { code: 'HATE_SPEECH', label: 'Hate Speech', defaultSeverity: 'HIGH' },
  { code: 'SPAM', label: 'Spam & Deception', defaultSeverity: 'LOW' },
  { code: 'MISINFORMATION', label: 'Misinformation', defaultSeverity: 'MEDIUM' },
  { code: 'INAPPROPRIATE_CONTENT', label: 'Inappropriate Content', defaultSeverity: 'MEDIUM' },
  { code: 'VIOLENCE', label: 'Violence & Threats', defaultSeverity: 'HIGH' },
  { code: 'OTHER', label: 'Other Community Guidelines', defaultSeverity: 'LOW' },
];

const FEATURE_OPTIONS = [
  { key: 'POST_RESTRICTION', label: 'Creating posts' },
  { key: 'COMMENT_RESTRICTION', label: 'Commenting' },
  { key: 'MESSAGE_RESTRICTION', label: 'Direct messaging' },
  { key: 'INTERACTION_RESTRICTION', label: 'Likes & follows' },
] as const;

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

function formatActionLabel(type?: string | null): string {
  const map: Record<string, string> = {
    REMOVE_POST: 'Removed Content',
    WARN_USER: 'Issued Warning',
    CONFIRM_VIOLATION: 'Confirmed Rule Violation',
    RESTRICT_FEATURES: 'Applied Feature Restriction',
    DEACTIVATE_USER: 'Deactivated Account',
    SUSPEND_USER: 'Suspended Account',
    BAN_USER: 'Permanently Banned Account',
    DISMISS_REPORT: 'Dismissed Report',
    CLAIM_CASE: 'Started Review',
    REOPEN_CASE: 'Reopened Report',
    RESTORE_POST: 'Restored Content',
  };
  if (!type) return 'Moderation Action';
  return map[type] || formatReasonLabel(type);
}

function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getSimplePriority(score?: number): 'High' | 'Medium' | 'Low' {
  const s = Number(score || 0);
  if (s >= 10) return 'High';
  if (s >= 5) return 'Medium';
  return 'Low';
}

function SimpleStatusPill({ status }: { status?: string }) {
  const normalized = (status || 'PENDING').toUpperCase();
  const styles: Record<string, { label: string; cls: string }> = {
    PENDING: { label: 'Pending', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
    UNDER_REVIEW: { label: 'In Review', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
    ACTION_TAKEN: { label: 'Action Taken', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
    RESOLVED: { label: 'Resolved', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
    REJECTED: { label: 'Dismissed', cls: 'bg-gray-500/15 text-gray-300 border-gray-500/30' },
    ACTIVE: { label: 'Active', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
    PUBLISHED: { label: 'Published', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
    REMOVED: { label: 'Removed', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
    DELETED: { label: 'Removed', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
    RESTRICTED: { label: 'Restricted', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
    SUSPENDED: { label: 'Suspended', cls: 'bg-orange-500/15 text-orange-300 border-orange-500/30' },
    DEACTIVATED: { label: 'Deactivated', cls: 'bg-gray-500/15 text-gray-300 border-gray-500/30' },
    BANNED: { label: 'Banned', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
  };
  const cfg = styles[normalized] || {
    label: normalized,
    cls: 'bg-gray-500/15 text-gray-300 border-gray-500/30',
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export default function ReportDetailPage() {
  const params = useParams();
  const caseId = String(params?.id || '');
  const { hasPermission } = useAuth();

  const canModerate = hasPermission('REPORTS_MODERATE');
  const canRemovePosts = hasPermission('POSTS_REMOVE');
  const canManageUsers = hasPermission('USERS_MANAGE');
  const canBanUsers = hasPermission('USERS_BAN');

  const [data, setData] = useState<any | null>(null);
  const [userSummary, setUserSummary] = useState<any | null>(null);
  const [categories, setCategories] = useState<CategoryOption[]>(FALLBACK_CATEGORIES);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Collapsible sections
  const [showIndividualReports, setShowIndividualReports] = useState(false);
  const [reportsPage, setReportsPage] = useState(1);
  const [showReviewHistory, setShowReviewHistory] = useState(false);

  // Claim / Reopen state
  const [isClaiming, setIsClaiming] = useState(false);
  const [showReopenBox, setShowReopenBox] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [isReopening, setIsReopening] = useState(false);

  // Section D: Progressive Review Action State
  const [selectedAction, setSelectedAction] = useState<SelectedAction>(null);
  const [communityRule, setCommunityRule] = useState<string>('HARASSMENT');
  const [severity, setSeverity] = useState<SeverityLevel>('MEDIUM');
  const [messageToUser, setMessageToUser] = useState('');
  const [reviewerNotes, setReviewerNotes] = useState('');

  // Action-specific options
  const [alsoWarnOnRemove, setAlsoWarnOnRemove] = useState(false);
  const [removeEnforcement, setRemoveEnforcement] = useState<'WARNING' | 'STRIKE' | 'AUTO'>('WARNING');
  const [restrictScope, setRestrictScope] = useState<RestrictScope>('FEATURE_RESTRICTION');
  const [restrictDays, setRestrictDays] = useState<number>(7);
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([
    'POST_RESTRICTION',
    'COMMENT_RESTRICTION',
  ]);

  // Confirmation modal
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchCaseDetail = useCallback(async () => {
    if (!caseId) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const detail = await apiRequest(`/admin/report-cases/${caseId}`);
      setData(detail);

      const reportsCount = detail?.reports?.length ?? 0;
      setShowIndividualReports(reportsCount <= 1);

      const defaultRule = detail?.topReason || detail?.reasonsBreakdown?.[0]?.reason;
      if (defaultRule) {
        setCommunityRule(defaultRule);
      }

      const targetUserId = detail?.targetUserId || detail?.targetUser?.id;
      if (targetUserId) {
        try {
          const summary = await apiRequest(`/admin/enforcement/users/${targetUserId}/summary`);
          setUserSummary(summary);
        } catch {
          setUserSummary(null);
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load report details.');
    } finally {
      setIsLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    fetchCaseDetail();
  }, [fetchCaseDetail]);

  useEffect(() => {
    apiRequest('/admin/enforcement/categories')
      .then((res) => {
        if (Array.isArray(res) && res.length > 0) {
          const enabled = res.filter((c: CategoryOption) => c.enabled !== false);
          if (enabled.length > 0) setCategories(enabled);
        }
      })
      .catch(() => {
        // Use fallback categories cleanly
      });
  }, []);

  const handleSelectAction = (action: SelectedAction) => {
    setFeedback(null);
    setSelectedAction((prev) => (prev === action ? null : action));
  };

  const handleRuleChange = (code: string) => {
    setCommunityRule(code);
    const match = categories.find((c) => c.code === code);
    if (match?.defaultSeverity) {
      setSeverity(match.defaultSeverity);
    }
  };

  const toggleFeature = (key: string) => {
    setSelectedFeatures((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  const handleClaimCase = async () => {
    setIsClaiming(true);
    setFeedback(null);
    try {
      await apiRequest(`/admin/report-cases/${caseId}/claim`, { method: 'POST' });
      setFeedback({ type: 'success', text: 'Report marked as In Review.' });
      await fetchCaseDetail();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to claim report.' });
    } finally {
      setIsClaiming(false);
    }
  };

  const handleReopenCase = async () => {
    if (reopenReason.trim().length < 5) {
      setFeedback({ type: 'error', text: 'Please enter a brief reason to reopen this report.' });
      return;
    }
    setIsReopening(true);
    setFeedback(null);
    try {
      await apiRequest(`/admin/report-cases/${caseId}/reopen`, {
        method: 'POST',
        body: JSON.stringify({ reason: reopenReason.trim() }),
      });
      setReopenReason('');
      setShowReopenBox(false);
      setFeedback({ type: 'success', text: 'Report reopened for further review.' });
      await fetchCaseDetail();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to reopen report.' });
    } finally {
      setIsReopening(false);
    }
  };

  const validateBeforeConfirm = () => {
    setFeedback(null);
    if (!selectedAction) return;

    const note = reviewerNotes.trim();
    if (note.length < 10) {
      setFeedback({
        type: 'error',
        text: "Please enter at least 10 characters in Reviewer's Notes explaining your decision.",
      });
      return;
    }

    if (selectedAction === 'WARN' && messageToUser.trim().length < 5) {
      setFeedback({
        type: 'error',
        text: 'Please provide a clear Message to User explaining why the content or behavior broke the rules.',
      });
      return;
    }

    if (
      selectedAction === 'RESTRICT' &&
      restrictScope === 'FEATURE_RESTRICTION' &&
      selectedFeatures.length === 0
    ) {
      setFeedback({
        type: 'error',
        text: 'Select at least one feature to restrict (such as creating posts or commenting).',
      });
      return;
    }

    setIsConfirmOpen(true);
  };

  const buildConfirmationText = (): {
    title: string;
    description: string;
    confirmLabel: string;
    isDestructive: boolean;
  } => {
    const username =
      data?.targetUser?.profile?.username ||
      data?.targetPost?.author?.profile?.username ||
      'this user';

    if (selectedAction === 'REMOVE') {
      const extra = alsoWarnOnRemove
        ? removeEnforcement === 'WARNING'
          ? ' and send an official warning to the user'
          : removeEnforcement === 'STRIKE'
            ? ' and record a strike against the user'
            : ' and apply policy escalation'
        : '';
      return {
        title: 'Confirm Content Removal',
        description: `This will remove the reported post${extra}. Users will no longer be able to view this post, and @${username} will be notified.`,
        confirmLabel: 'Remove Content',
        isDestructive: true,
      };
    }

    if (selectedAction === 'WARN') {
      return {
        title: 'Send Official Warning',
        description: `This will issue an official Community Guidelines warning to @${username} for "${formatReasonLabel(communityRule)}" and notify them in their Notification Center and Account Status.`,
        confirmLabel: 'Warn User',
        isDestructive: false,
      };
    }

    if (selectedAction === 'RESTRICT') {
      const actionMap: Record<RestrictScope, string> = {
        FEATURE_RESTRICTION: `apply a ${restrictDays}-day feature restriction to @${username}`,
        SUSPENSION: `temporarily suspend @${username} for ${restrictDays} days`,
        DEACTIVATE: `deactivate @${username}'s account`,
        PERMANENT_BAN: `permanently ban @${username}'s account`,
      };
      return {
        title: 'Confirm Account Restriction',
        description: `This will ${actionMap[restrictScope]}. The user will be notified of the decision and any active restrictions.`,
        confirmLabel: 'Apply Restriction',
        isDestructive: true,
      };
    }

    return {
      title: 'Dismiss Report',
      description:
        'This will close the report with no action taken against the content or user account.',
      confirmLabel: 'Dismiss Report',
      isDestructive: false,
    };
  };

  const executeDecision = async () => {
    if (!selectedAction) return;
    setIsSubmitting(true);
    setFeedback(null);

    try {
      const trimmedNote = reviewerNotes.trim();
      const trimmedMessage = messageToUser.trim();
      let payload: any;

      if (selectedAction === 'DISMISS') {
        payload = {
          outcome: 'DISMISS',
          note: trimmedNote,
        };
      } else if (selectedAction === 'REMOVE') {
        const actions: any[] = [{ type: 'REMOVE_POST' }];
        if (alsoWarnOnRemove) {
          actions.push({
            type: 'CONFIRM_VIOLATION',
            category: communityRule,
            severity,
            enforcementAction: removeEnforcement,
            ...(trimmedMessage ? { publicReason: trimmedMessage } : {}),
          });
        }
        payload = {
          outcome: 'ACTION',
          note: trimmedNote,
          policyRef: communityRule,
          ...(alsoWarnOnRemove
            ? { violationCategory: communityRule, violationSeverity: severity }
            : {}),
          actions,
        };
      } else if (selectedAction === 'WARN') {
        payload = {
          outcome: 'ACTION',
          note: trimmedNote,
          policyRef: communityRule,
          violationCategory: communityRule,
          violationSeverity: severity,
          actions: [
            {
              type: 'CONFIRM_VIOLATION',
              category: communityRule,
              severity,
              enforcementAction: 'WARNING',
              ...(trimmedMessage ? { publicReason: trimmedMessage } : {}),
            },
          ],
        };
      } else if (selectedAction === 'RESTRICT') {
        const actions: any[] = [];
        if (restrictScope === 'DEACTIVATE') {
          actions.push({
            type: 'DEACTIVATE_USER',
            ...(trimmedMessage ? { publicReason: trimmedMessage } : {}),
          });
        } else if (restrictScope === 'FEATURE_RESTRICTION') {
          actions.push({
            type: 'CONFIRM_VIOLATION',
            category: communityRule,
            severity,
            enforcementAction: 'FEATURE_RESTRICTION',
            durationDays: restrictDays,
            restrictionTypes: selectedFeatures,
            ...(trimmedMessage ? { publicReason: trimmedMessage } : {}),
          });
        } else if (restrictScope === 'SUSPENSION') {
          actions.push({
            type: 'CONFIRM_VIOLATION',
            category: communityRule,
            severity,
            enforcementAction: 'SUSPENSION',
            durationDays: restrictDays,
            ...(trimmedMessage ? { publicReason: trimmedMessage } : {}),
          });
        } else {
          actions.push({
            type: 'CONFIRM_VIOLATION',
            category: communityRule,
            severity,
            enforcementAction: 'PERMANENT_BAN',
            ...(trimmedMessage ? { publicReason: trimmedMessage } : {}),
          });
        }

        payload = {
          outcome: 'ACTION',
          note: trimmedNote,
          policyRef: communityRule,
          ...(restrictScope !== 'DEACTIVATE'
            ? { violationCategory: communityRule, violationSeverity: severity }
            : {}),
          actions,
        };
      }

      await apiRequest(`/admin/report-cases/${caseId}/decision`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setIsConfirmOpen(false);
      setSelectedAction(null);
      setMessageToUser('');
      setReviewerNotes('');
      setFeedback({ type: 'success', text: 'Moderation decision applied successfully.' });
      await fetchCaseDetail();
    } catch (err: any) {
      setIsConfirmOpen(false);
      setFeedback({
        type: 'error',
        text: err?.message || 'Failed to apply moderation decision.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <AdminShell title="Report Details">
        <div className="space-y-6 animate-pulse">
          <div className="h-10 w-64 rounded-xl bg-[#12141A]" />
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-6">
              <div className="h-80 rounded-2xl border border-[#232733] bg-[#12141A]" />
              <div className="h-56 rounded-2xl border border-[#232733] bg-[#12141A]" />
            </div>
            <div className="lg:col-span-5 space-y-6">
              <div className="h-52 rounded-2xl border border-[#232733] bg-[#12141A]" />
              <div className="h-80 rounded-2xl border border-[#232733] bg-[#12141A]" />
            </div>
          </div>
        </div>
      </AdminShell>
    );
  }

  if (errorMsg || !data) {
    return (
      <AdminShell title="Report Details">
        <div className="rounded-2xl border border-rose-500/30 bg-[#12141A] p-8 text-center">
          <AlertTriangle className="mx-auto h-10 w-10 text-rose-400 mb-3" />
          <h2 className="text-lg font-semibold text-white">Unable to load report</h2>
          <p className="mt-1 text-sm text-gray-400">{errorMsg || 'Report not found.'}</p>
          <Link
            href="/reports"
            className="mt-5 inline-flex items-center gap-2 rounded-xl border border-[#232733] bg-[#181B22] px-4 py-2 text-xs font-semibold text-white hover:bg-[#232733]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Reports
          </Link>
        </div>
      </AdminShell>
    );
  }

  const targetUser = data.targetUser || data.targetPost?.author;
  const targetProfile = targetUser?.profile;
  const targetUsername =
    targetProfile?.username || targetUser?.email?.split('@')[0] || 'unknown';
  const targetAvatar = targetProfile?.avatarUrl || null;
  const targetPost = data.targetPost;
  const snapshot = data.snapshot || {};

  const postTitle = targetPost?.title || snapshot?.title || null;
  const postCaption = targetPost?.content || snapshot?.content || null;
  const postImage = targetPost?.imageUrl || snapshot?.imageUrl || null;
  const postVideo = targetPost?.videoUrl || snapshot?.videoUrl || null;
  const postStatus = targetPost?.status || 'PUBLISHED';
  const postCreatedAt = targetPost?.createdAt || snapshot?.createdAt;

  const isClosed = ['RESOLVED', 'ACTION_TAKEN', 'REJECTED'].includes(data.status);
  const priority = getSimplePriority(data.priorityScore);
  const reports: any[] = data.reports || [];
  const totalReports = data.totalReportsCount ?? data.reportCount ?? reports.length;
  const reasonsBreakdown: { reason: string; count: number }[] = data.reasonsBreakdown || [];
  const reviewActions: any[] = data.actions || [];
  const relatedCases: any[] = data.relatedCases || [];

  const reportsPerPage = 6;
  const totalReportPages = Math.max(1, Math.ceil(reports.length / reportsPerPage));
  const paginatedReports = reports.slice(
    (reportsPage - 1) * reportsPerPage,
    reportsPage * reportsPerPage,
  );

  const accountStatus = userSummary?.accountStatus || targetUser?.status || 'ACTIVE';
  const warningCount = userSummary?.warningCount ?? targetUser?.warningCount ?? 0;
  const activeStrikes = userSummary?.activeStrikesCount ?? targetUser?.strikesCount ?? 0;
  const strikeThreshold = userSummary?.strikeThreshold ?? 3;
  const activeRestrictions: any[] = userSummary?.activeRestrictions || [];

  const confirmModalCfg = buildConfirmationText();

  return (
    <AdminShell title="Report Details">
      <div className="space-y-6">
        {/* Top Bar */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/reports"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#232733] bg-[#12141A] px-3 py-2 text-xs font-medium text-gray-300 hover:text-white hover:bg-[#181B22] transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Reports
            </Link>

            <span className="rounded-lg bg-[#181B22] border border-[#232733] px-2.5 py-1 text-xs font-medium text-gray-300">
              {data.targetType === 'POST' ? 'Reported Post' : 'Reported Account'}
            </span>

            <SimpleStatusPill status={data.status} />

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                priority === 'High'
                  ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                  : priority === 'Medium'
                    ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                    : 'bg-slate-500/15 text-slate-300 border-slate-500/30'
              }`}
            >
              {priority} Priority
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {data.status === 'PENDING' && canModerate && (
              <button
                type="button"
                disabled={isClaiming}
                onClick={handleClaimCase}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/15 border border-sky-500/30 px-3.5 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/25 transition-colors disabled:opacity-50"
              >
                <Clock className="h-3.5 w-3.5" />
                {isClaiming ? 'Marking In Review...' : 'Mark In Review'}
              </button>
            )}

            {isClosed && canModerate && canManageUsers && (
              <button
                type="button"
                onClick={() => setShowReopenBox((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#232733] bg-[#12141A] px-3.5 py-2 text-xs font-semibold text-gray-200 hover:bg-[#181B22] transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reopen Report
              </button>
            )}
          </div>
        </div>

        {/* Inline Reopen Form */}
        {showReopenBox && isClosed && (
          <div className="rounded-2xl border border-amber-500/30 bg-[#12141A] p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <input
                type="text"
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="Reason for reopening this report..."
                className="flex-1 rounded-xl border border-[#232733] bg-[#181B22] px-3.5 py-2 text-sm text-white placeholder-gray-500 focus:border-[#FE2C55] focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isReopening}
                  onClick={handleReopenCase}
                  className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-black hover:bg-amber-400 disabled:opacity-50"
                >
                  {isReopening ? 'Reopening...' : 'Confirm Reopen'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowReopenBox(false)}
                  className="rounded-xl border border-[#232733] bg-[#181B22] px-3 py-2 text-xs text-gray-300 hover:text-white"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Responsive Two-Column Layout */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* LEFT COLUMN: Content, Report Info, Review History */}
          <div className="lg:col-span-7 space-y-6">
            {/* Section A: Reported Content */}
            <section className="rounded-2xl border border-[#232733] bg-[#12141A] p-6">
              <div className="flex items-center justify-between border-b border-[#232733] pb-4 mb-5">
                <div className="flex items-center gap-2.5">
                  <FileText className="h-4 w-4 text-gray-400" />
                  <h2 className="text-base font-semibold text-white">Reported Content</h2>
                </div>
                {data.targetType === 'POST' && <SimpleStatusPill status={postStatus} />}
              </div>

              {data.targetType === 'POST' ? (
                <div className="space-y-4">
                  {/* Compact Media Preview */}
                  {postVideo ? (
                    <div className="overflow-hidden rounded-xl border border-[#232733] bg-[#0A0B0E]">
                      <video
                        src={postVideo}
                        controls
                        className="mx-auto max-h-72 w-full object-contain"
                      />
                    </div>
                  ) : postImage ? (
                    <div className="overflow-hidden rounded-xl border border-[#232733] bg-[#0A0B0E]">
                      <img
                        src={postImage}
                        alt={postTitle || 'Reported post media'}
                        className="mx-auto max-h-72 w-full object-contain"
                      />
                    </div>
                  ) : null}

                  {/* Title & Caption */}
                  <div className="space-y-2">
                    {postTitle && (
                      <h3 className="text-base font-semibold text-white">{postTitle}</h3>
                    )}
                    {postCaption ? (
                      <p className="text-sm leading-relaxed text-gray-300 whitespace-pre-wrap">
                        {postCaption}
                      </p>
                    ) : (
                      !postTitle && (
                        <p className="text-sm italic text-gray-500">
                          No text caption provided on this post.
                        </p>
                      )
                    )}
                  </div>

                  {/* Author & Date Meta */}
                  <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#232733] bg-[#181B22]/60 p-3.5 sm:grid-cols-3 text-xs">
                    <div>
                      <span className="text-gray-500 block">Author</span>
                      <span className="mt-0.5 font-medium text-white block">
                        @{targetUsername}
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-500 block">Created Date</span>
                      <span className="mt-0.5 font-medium text-gray-200 block">
                        {formatDateTime(postCreatedAt)}
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-500 block">Content Status</span>
                      <span className="mt-0.5 font-medium text-gray-200 block">
                        {formatReasonLabel(postStatus)}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-[#232733] bg-[#181B22]/60 p-4 flex items-center gap-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sky-500/10 text-sky-400">
                    <UserIcon className="h-6 w-6" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">
                      Account report for @{targetUsername}
                    </p>
                    <p className="mt-0.5 text-xs text-gray-400">
                      Users reported this profile directly rather than a specific post.
                    </p>
                  </div>
                </div>
              )}
            </section>

            {/* Section B: Why Was This Reported? */}
            <section className="rounded-2xl border border-[#232733] bg-[#12141A] p-6">
              <div className="flex items-center justify-between border-b border-[#232733] pb-4 mb-5">
                <div className="flex items-center gap-2.5">
                  <Flag className="h-4 w-4 text-rose-400" />
                  <h2 className="text-base font-semibold text-white">Why Was This Reported?</h2>
                </div>
                <span className="rounded-full bg-[#181B22] border border-[#232733] px-3 py-1 text-xs font-semibold text-white">
                  {totalReports} {totalReports === 1 ? 'Report' : 'Reports'}
                </span>
              </div>

              {/* Report Reasons Summary */}
              <div className="space-y-3">
                <p className="text-xs font-medium text-gray-400">Main Report Reasons</p>
                {reasonsBreakdown.length > 0 ? (
                  <div className="space-y-2.5">
                    {reasonsBreakdown.map((item) => {
                      const pct =
                        totalReports > 0
                          ? Math.min(100, Math.round((item.count / totalReports) * 100))
                          : 0;
                      return (
                        <div key={item.reason} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-gray-200">
                              {formatReasonLabel(item.reason)}
                            </span>
                            <span className="text-gray-400">
                              {item.count} ({pct}%)
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#181B22]">
                            <div
                              className="h-full rounded-full bg-[#FE2C55]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-gray-400">
                    Primary reason: {formatReasonLabel(data.topReason)}
                  </p>
                )}
              </div>

              {/* Collapsible Individual Reports */}
              <div className="mt-6 border-t border-[#232733] pt-4">
                <button
                  type="button"
                  onClick={() => setShowIndividualReports((prev) => !prev)}
                  className="flex w-full items-center justify-between text-left text-xs font-semibold text-gray-200 hover:text-white transition-colors"
                >
                  <span>Individual Reports ({reports.length})</span>
                  {showIndividualReports ? (
                    <ChevronUp className="h-4 w-4 text-gray-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-gray-400" />
                  )}
                </button>

                {showIndividualReports && (
                  <div className="mt-4 space-y-3">
                    {paginatedReports.length === 0 ? (
                      <p className="text-xs text-gray-500">No individual report notes recorded.</p>
                    ) : (
                      paginatedReports.map((rep: any) => {
                        const reporterName =
                          rep.reporter?.profile?.username ||
                          rep.reporter?.email?.split('@')[0] ||
                          'user';
                        return (
                          <div
                            key={rep.id}
                            className="rounded-xl border border-[#232733] bg-[#181B22]/60 p-3.5 space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-white">
                                  @{reporterName}
                                </span>
                                <span className="rounded-md bg-[#12141A] border border-[#232733] px-2 py-0.5 text-[11px] text-gray-300">
                                  {formatReasonLabel(rep.reason)}
                                </span>
                              </div>
                              <span className="text-[11px] text-gray-500">
                                {formatDateTime(rep.createdAt)}
                              </span>
                            </div>
                            <p className="text-xs text-gray-300 leading-relaxed">
                              {rep.description?.trim() || 'No extra details provided by reporter.'}
                            </p>
                          </div>
                        );
                      })
                    )}

                    {totalReportPages > 1 && (
                      <div className="flex items-center justify-between pt-2 text-xs text-gray-400">
                        <span>
                          Page {reportsPage} of {totalReportPages}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={reportsPage <= 1}
                            onClick={() => setReportsPage((p) => Math.max(1, p - 1))}
                            className="rounded-lg border border-[#232733] bg-[#181B22] px-2.5 py-1 hover:text-white disabled:opacity-40"
                          >
                            Prev
                          </button>
                          <button
                            type="button"
                            disabled={reportsPage >= totalReportPages}
                            onClick={() => setReportsPage((p) => Math.min(totalReportPages, p + 1))}
                            className="rounded-lg border border-[#232733] bg-[#181B22] px-2.5 py-1 hover:text-white disabled:opacity-40"
                          >
                            Next
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Section E: Review History (Collapsible) */}
            <section className="rounded-2xl border border-[#232733] bg-[#12141A] p-6">
              <button
                type="button"
                onClick={() => setShowReviewHistory((prev) => !prev)}
                className="flex w-full items-center justify-between text-left"
              >
                <div className="flex items-center gap-2.5">
                  <History className="h-4 w-4 text-gray-400" />
                  <h2 className="text-base font-semibold text-white">Review History</h2>
                  <span className="rounded-full bg-[#181B22] border border-[#232733] px-2 py-0.5 text-[11px] text-gray-400">
                    {reviewActions.length}
                  </span>
                </div>
                {showReviewHistory ? (
                  <ChevronUp className="h-4 w-4 text-gray-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-gray-400" />
                )}
              </button>

              {showReviewHistory && (
                <div className="mt-4 border-t border-[#232733] pt-4 space-y-3">
                  {reviewActions.length === 0 ? (
                    <p className="text-xs text-gray-500">
                      No previous moderation actions have been recorded for this report.
                    </p>
                  ) : (
                    reviewActions.map((act: any) => (
                      <div
                        key={act.id}
                        className="rounded-xl border border-[#232733] bg-[#181B22]/60 p-3.5 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-white">
                            {formatActionLabel(act.type)}
                          </span>
                          <span className="text-[11px] text-gray-500">
                            {formatDateTime(act.createdAt)}
                          </span>
                        </div>
                        {act.reason && (
                          <p className="text-xs text-gray-300 leading-relaxed">{act.reason}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-500">
                          {act.performedById && (
                            <span>Reviewer ID: {String(act.performedById).slice(0, 8)}</span>
                          )}
                          {act.policyRef && <span>Rule: {act.policyRef}</span>}
                        </div>
                      </div>
                    ))
                  )}

                  {relatedCases.length > 0 && (
                    <div className="pt-2">
                      <p className="text-xs font-medium text-gray-400 mb-2">
                        Related Reports for @{targetUsername}
                      </p>
                      <div className="space-y-1.5">
                        {relatedCases.map((rel: any) => (
                          <Link
                            key={rel.id}
                            href={`/reports/${rel.id}`}
                            className="flex items-center justify-between rounded-xl border border-[#232733] bg-[#181B22] px-3 py-2 text-xs text-gray-300 hover:border-[#FE2C55]/50 hover:text-white"
                          >
                            <span>
                              {rel.targetType === 'POST' ? 'Post' : 'Account'} —{' '}
                              {formatReasonLabel(rel.topReason)} ({rel.totalReportsCount || 1} reports)
                            </span>
                            <SimpleStatusPill status={rel.status} />
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* RIGHT COLUMN: Reported User & Review Action */}
          <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-6">
            {/* Section C: Reported User */}
            <section className="rounded-2xl border border-[#232733] bg-[#12141A] p-6">
              <div className="flex items-center justify-between border-b border-[#232733] pb-4 mb-5">
                <div className="flex items-center gap-2.5">
                  <UserIcon className="h-4 w-4 text-gray-400" />
                  <h2 className="text-base font-semibold text-white">Reported User</h2>
                </div>
                <SimpleStatusPill status={accountStatus} />
              </div>

              <div className="flex items-center gap-3.5">
                {targetAvatar ? (
                  <img
                    src={targetAvatar}
                    alt={targetUsername}
                    className="h-12 w-12 rounded-full object-cover border border-[#232733]"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#232733] bg-[#181B22] text-base font-semibold text-white">
                    {targetUsername.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">@{targetUsername}</p>
                  {targetProfile?.fullName && (
                    <p className="truncate text-xs text-gray-400">{targetProfile.fullName}</p>
                  )}
                </div>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-[#232733] bg-[#181B22]/60 p-3">
                  <span className="text-[11px] text-gray-400 block">Account Status</span>
                  <span className="mt-1 text-sm font-semibold text-white block">
                    {formatReasonLabel(accountStatus)}
                  </span>
                </div>
                <div className="rounded-xl border border-[#232733] bg-[#181B22]/60 p-3">
                  <span className="text-[11px] text-gray-400 block">Previous Warnings</span>
                  <span className="mt-1 text-sm font-semibold text-amber-300 block">
                    {warningCount}
                  </span>
                </div>
                <div className="rounded-xl border border-[#232733] bg-[#181B22]/60 p-3">
                  <span className="text-[11px] text-gray-400 block">Active Strikes</span>
                  <span className="mt-1 text-sm font-semibold text-rose-300 block">
                    {activeStrikes} / {strikeThreshold}
                  </span>
                </div>
              </div>

              {activeRestrictions.length > 0 && (
                <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                  Active restriction:{' '}
                  {activeRestrictions.map((r: any) => formatReasonLabel(r.type)).join(', ')}
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/users"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:text-sky-300 transition-colors"
                >
                  View User Profile
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
                <Link
                  href="/moderation"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-400 hover:text-white transition-colors"
                >
                  View Moderation History
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            </section>

            {/* Section D: Review Action */}
            <section className="rounded-2xl border border-[#232733] bg-[#12141A] p-6">
              <div className="border-b border-[#232733] pb-4 mb-5">
                <h2 className="text-base font-semibold text-white">Review Action</h2>
                <p className="mt-0.5 text-xs text-gray-400">
                  Choose what action to take based on Community Guidelines.
                </p>
              </div>

              {feedback && (
                <div
                  className={`mb-4 rounded-xl border px-3.5 py-2.5 text-xs ${
                    feedback.type === 'success'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              {isClosed ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-[#232733] bg-[#181B22]/60 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-gray-300">Decision Recorded</span>
                      <SimpleStatusPill status={data.status} />
                    </div>
                    <p className="text-xs text-gray-300 leading-relaxed">
                      {data.outcomeNote || 'This report has been reviewed and closed.'}
                    </p>
                    <p className="text-[11px] text-gray-500 pt-1">
                      Duplicate moderation actions, warnings, and strikes are locked for already-reviewed items.
                    </p>
                  </div>
                  {canModerate && canManageUsers && (
                    <button
                      type="button"
                      onClick={() => setShowReopenBox(true)}
                      className="w-full rounded-xl border border-[#232733] bg-[#181B22] py-2.5 text-xs font-semibold text-white hover:bg-[#232733] transition-colors"
                    >
                      Review / Reopen Report
                    </button>
                  )}
                  <Link
                    href="/moderation"
                    className="block w-full rounded-xl border border-[#232733] bg-[#12141A] py-2.5 text-center text-xs font-medium text-gray-300 hover:text-white transition-colors"
                  >
                    Manage Violations &amp; Strikes in Moderation Hub
                  </Link>
                </div>
              ) : !canModerate ? (
                <div className="flex items-center gap-3 rounded-xl border border-[#232733] bg-[#181B22]/60 p-4 text-xs text-gray-400">
                  <Lock className="h-4 w-4 shrink-0 text-gray-500" />
                  <span>You have view-only access and cannot submit moderation decisions.</span>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Step 1: Choose an Action */}
                  <div>
                    <label className="block text-xs font-semibold text-gray-300 mb-2.5">
                      Choose an Action
                    </label>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {/* 1. Remove Content */}
                      <button
                        type="button"
                        disabled={
                          data.targetType !== 'POST' ||
                          !canRemovePosts ||
                          postStatus === 'REMOVED'
                        }
                        onClick={() => handleSelectAction('REMOVE')}
                        className={`flex flex-col items-start gap-1 rounded-xl border p-3.5 text-left transition-all ${
                          selectedAction === 'REMOVE'
                            ? 'border-rose-500 bg-rose-500/10 text-white'
                            : 'border-[#232733] bg-[#181B22]/60 text-gray-200 hover:border-gray-600'
                        } disabled:opacity-40 disabled:cursor-not-allowed`}
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold">
                          <Trash2 className="h-4 w-4 text-rose-400" />
                          Remove Content
                        </div>
                        <span className="text-[11px] text-gray-400">
                          {data.targetType !== 'POST'
                            ? 'Only for post reports'
                            : postStatus === 'REMOVED'
                              ? 'Post already removed'
                              : 'Delete reported post'}
                        </span>
                      </button>

                      {/* 2. Warn User */}
                      <button
                        type="button"
                        onClick={() => handleSelectAction('WARN')}
                        className={`flex flex-col items-start gap-1 rounded-xl border p-3.5 text-left transition-all ${
                          selectedAction === 'WARN'
                            ? 'border-amber-500 bg-amber-500/10 text-white'
                            : 'border-[#232733] bg-[#181B22]/60 text-gray-200 hover:border-gray-600'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold">
                          <AlertTriangle className="h-4 w-4 text-amber-400" />
                          Warn User
                        </div>
                        <span className="text-[11px] text-gray-400">
                          Send official warning
                        </span>
                      </button>

                      {/* 3. Restrict Account */}
                      <button
                        type="button"
                        onClick={() => handleSelectAction('RESTRICT')}
                        className={`flex flex-col items-start gap-1 rounded-xl border p-3.5 text-left transition-all ${
                          selectedAction === 'RESTRICT'
                            ? 'border-orange-500 bg-orange-500/10 text-white'
                            : 'border-[#232733] bg-[#181B22]/60 text-gray-200 hover:border-gray-600'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold">
                          <ShieldBan className="h-4 w-4 text-orange-400" />
                          Restrict Account
                        </div>
                        <span className="text-[11px] text-gray-400">
                          Limit, suspend, or ban
                        </span>
                      </button>

                      {/* 4. Dismiss Report */}
                      <button
                        type="button"
                        onClick={() => handleSelectAction('DISMISS')}
                        className={`flex flex-col items-start gap-1 rounded-xl border p-3.5 text-left transition-all ${
                          selectedAction === 'DISMISS'
                            ? 'border-emerald-500 bg-emerald-500/10 text-white'
                            : 'border-[#232733] bg-[#181B22]/60 text-gray-200 hover:border-gray-600'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold">
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                          Dismiss Report
                        </div>
                        <span className="text-[11px] text-gray-400">
                          No guideline violation
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Step 2: Progressive Disclosure Form for Selected Action */}
                  {selectedAction && (
                    <div className="rounded-xl border border-[#232733] bg-[#181B22]/50 p-4 space-y-4">
                      {/* REMOVE CONTENT FIELDS */}
                      {selectedAction === 'REMOVE' && (
                        <>
                          <div>
                            <label className="block text-xs font-medium text-gray-300 mb-1.5">
                              Community Rule
                            </label>
                            <select
                              value={communityRule}
                              onChange={(e) => handleRuleChange(e.target.value)}
                              className="w-full rounded-xl border border-[#232733] bg-[#12141A] px-3 py-2 text-xs text-white focus:border-[#FE2C55] focus:outline-none"
                            >
                              {categories.map((cat) => (
                                <option key={cat.code} value={cat.code}>
                                  {cat.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <label className="flex items-center gap-2.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={alsoWarnOnRemove}
                              onChange={(e) => setAlsoWarnOnRemove(e.target.checked)}
                              className="rounded border-[#232733] bg-[#12141A] text-[#FE2C55] focus:ring-0"
                            />
                            <span className="text-xs text-gray-200">
                              Also issue a warning or strike to @{targetUsername}
                            </span>
                          </label>

                          {alsoWarnOnRemove && (
                            <div className="space-y-3 rounded-xl border border-[#232733] bg-[#12141A]/80 p-3">
                              <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                  <label className="block text-[11px] text-gray-400 mb-1">
                                    Enforcement Level
                                  </label>
                                  <select
                                    value={removeEnforcement}
                                    onChange={(e) => setRemoveEnforcement(e.target.value as any)}
                                    className="w-full rounded-lg border border-[#232733] bg-[#181B22] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                                  >
                                    <option value="WARNING">Official Warning</option>
                                    <option value="STRIKE">Add Strike</option>
                                    <option value="AUTO">Auto Escalation</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-[11px] text-gray-400 mb-1">
                                    Severity
                                  </label>
                                  <select
                                    value={severity}
                                    onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
                                    className="w-full rounded-lg border border-[#232733] bg-[#181B22] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                                  >
                                    <option value="LOW">Low</option>
                                    <option value="MEDIUM">Medium</option>
                                    <option value="HIGH">High</option>
                                    <option value="CRITICAL">Critical</option>
                                  </select>
                                </div>
                              </div>

                              <div>
                                <label className="block text-[11px] text-gray-400 mb-1">
                                  Message to User
                                </label>
                                <input
                                  type="text"
                                  value={messageToUser}
                                  onChange={(e) => setMessageToUser(e.target.value)}
                                  placeholder="Explain why the post violated Community Guidelines..."
                                  className="w-full rounded-lg border border-[#232733] bg-[#181B22] px-3 py-1.5 text-xs text-white placeholder-gray-500 focus:outline-none"
                                />
                              </div>
                            </div>
                          )}
                        </>
                      )}

                      {/* WARN USER FIELDS */}
                      {selectedAction === 'WARN' && (
                        <>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label className="block text-xs font-medium text-gray-300 mb-1.5">
                                Community Rule *
                              </label>
                              <select
                                value={communityRule}
                                onChange={(e) => handleRuleChange(e.target.value)}
                                className="w-full rounded-xl border border-[#232733] bg-[#12141A] px-3 py-2 text-xs text-white focus:border-[#FE2C55] focus:outline-none"
                              >
                                {categories.map((cat) => (
                                  <option key={cat.code} value={cat.code}>
                                    {cat.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-gray-300 mb-1.5">
                                Severity
                              </label>
                              <select
                                value={severity}
                                onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
                                className="w-full rounded-xl border border-[#232733] bg-[#12141A] px-3 py-2 text-xs text-white focus:border-[#FE2C55] focus:outline-none"
                              >
                                <option value="LOW">Low</option>
                                <option value="MEDIUM">Medium</option>
                                <option value="HIGH">High</option>
                                <option value="CRITICAL">Critical</option>
                              </select>
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-gray-300 mb-1.5">
                              Message to User *
                            </label>
                            <textarea
                              rows={2}
                              value={messageToUser}
                              onChange={(e) => setMessageToUser(e.target.value)}
                              placeholder="Clear explanation shown to the user on their Account Status & Warning notification..."
                              className="w-full rounded-xl border border-[#232733] bg-[#12141A] p-3 text-xs text-white placeholder-gray-500 focus:border-[#FE2C55] focus:outline-none"
                            />
                          </div>
                        </>
                      )}

                      {/* RESTRICT ACCOUNT FIELDS */}
                      {selectedAction === 'RESTRICT' && (
                        <>
                          <div>
                            <label className="block text-xs font-medium text-gray-300 mb-1.5">
                              Restriction Type
                            </label>
                            <select
                              value={restrictScope}
                              onChange={(e) => setRestrictScope(e.target.value as RestrictScope)}
                              className="w-full rounded-xl border border-[#232733] bg-[#12141A] px-3 py-2 text-xs text-white focus:border-[#FE2C55] focus:outline-none"
                            >
                              <option value="FEATURE_RESTRICTION">
                                Temporary Feature Restriction
                              </option>
                              {canBanUsers && (
                                <option value="SUSPENSION">Temporary Account Suspension</option>
                              )}
                              {canManageUsers && (
                                <option value="DEACTIVATE">Deactivate Account</option>
                              )}
                              {canBanUsers && (
                                <option value="PERMANENT_BAN">Permanent Ban</option>
                              )}
                            </select>
                          </div>

                          {(restrictScope === 'FEATURE_RESTRICTION' ||
                            restrictScope === 'SUSPENSION') && (
                            <div>
                              <label className="block text-xs font-medium text-gray-300 mb-1.5">
                                Duration
                              </label>
                              <select
                                value={restrictDays}
                                onChange={(e) => setRestrictDays(Number(e.target.value))}
                                className="w-full rounded-xl border border-[#232733] bg-[#12141A] px-3 py-2 text-xs text-white focus:border-[#FE2C55] focus:outline-none"
                              >
                                <option value={1}>1 Day (24 Hours)</option>
                                <option value={3}>3 Days</option>
                                <option value={7}>7 Days</option>
                                <option value={14}>14 Days</option>
                                <option value={30}>30 Days</option>
                              </select>
                            </div>
                          )}

                          {restrictScope === 'FEATURE_RESTRICTION' && (
                            <div>
                              <label className="block text-xs font-medium text-gray-300 mb-1.5">
                                Restricted Features
                              </label>
                              <div className="grid grid-cols-2 gap-2">
                                {FEATURE_OPTIONS.map((feat) => (
                                  <label
                                    key={feat.key}
                                    className="flex items-center gap-2 rounded-lg border border-[#232733] bg-[#12141A] px-2.5 py-2 text-xs text-gray-200 cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={selectedFeatures.includes(feat.key)}
                                      onChange={() => toggleFeature(feat.key)}
                                      className="rounded border-[#232733] bg-[#181B22] text-[#FE2C55] focus:ring-0"
                                    />
                                    <span>{feat.label}</span>
                                  </label>
                                ))}
                              </div>
                            </div>
                          )}

                          {restrictScope !== 'DEACTIVATE' && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <div>
                                <label className="block text-xs font-medium text-gray-300 mb-1.5">
                                  Community Rule
                                </label>
                                <select
                                  value={communityRule}
                                  onChange={(e) => handleRuleChange(e.target.value)}
                                  className="w-full rounded-xl border border-[#232733] bg-[#12141A] px-3 py-2 text-xs text-white focus:border-[#FE2C55] focus:outline-none"
                                >
                                  {categories.map((cat) => (
                                    <option key={cat.code} value={cat.code}>
                                      {cat.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-gray-300 mb-1.5">
                                  Severity
                                </label>
                                <select
                                  value={severity}
                                  onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
                                  className="w-full rounded-xl border border-[#232733] bg-[#12141A] px-3 py-2 text-xs text-white focus:border-[#FE2C55] focus:outline-none"
                                >
                                  <option value="LOW">Low</option>
                                  <option value="MEDIUM">Medium</option>
                                  <option value="HIGH">High</option>
                                  <option value="CRITICAL">Critical</option>
                                </select>
                              </div>
                            </div>
                          )}

                          <div>
                            <label className="block text-xs font-medium text-gray-300 mb-1.5">
                              Message to User
                            </label>
                            <input
                              type="text"
                              value={messageToUser}
                              onChange={(e) => setMessageToUser(e.target.value)}
                              placeholder="Reason shown to the user..."
                              className="w-full rounded-xl border border-[#232733] bg-[#12141A] px-3 py-2 text-xs text-white placeholder-gray-500 focus:border-[#FE2C55] focus:outline-none"
                            />
                          </div>
                        </>
                      )}

                      {/* DISMISS REPORT helper */}
                      {selectedAction === 'DISMISS' && (
                        <p className="text-xs text-gray-400">
                          No warning, strike, or removal will be applied. Provide a brief internal
                          note explaining why the report is dismissed.
                        </p>
                      )}

                      {/* Shared Reviewer's Notes (required min 10 chars by backend) */}
                      <div>
                        <label className="block text-xs font-medium text-gray-300 mb-1.5">
                          Reviewer&apos;s Notes *
                        </label>
                        <textarea
                          rows={3}
                          value={reviewerNotes}
                          onChange={(e) => setReviewerNotes(e.target.value)}
                          placeholder={
                            selectedAction === 'DISMISS'
                              ? 'Briefly explain why no rule was violated (min 10 characters)...'
                              : 'Document the reason for this decision (min 10 characters)...'
                          }
                          className="w-full rounded-xl border border-[#232733] bg-[#12141A] p-3 text-xs text-white placeholder-gray-500 focus:border-[#FE2C55] focus:outline-none"
                        />
                        <span className="mt-1 block text-[11px] text-gray-500">
                          {reviewerNotes.trim().length}/10 minimum characters
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={validateBeforeConfirm}
                        className={`w-full rounded-xl py-2.5 text-sm font-semibold text-white transition-opacity disabled:opacity-50 ${
                          selectedAction === 'DISMISS'
                            ? 'bg-emerald-600 hover:bg-emerald-500'
                            : 'bg-gradient-to-r from-rose-500 to-[#FE2C55] hover:opacity-95'
                        }`}
                      >
                        {isSubmitting ? 'Applying...' : confirmModalCfg.confirmLabel}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>

      {/* Confirmation Dialog */}
      <ConfirmModal
        isOpen={isConfirmOpen}
        onClose={() => setIsConfirmOpen(false)}
        onConfirm={executeDecision}
        title={confirmModalCfg.title}
        description={confirmModalCfg.description}
        confirmLabel={confirmModalCfg.confirmLabel}
        isDestructive={confirmModalCfg.isDestructive}
        isLoading={isSubmitting}
      />
    </AdminShell>
  );
}
