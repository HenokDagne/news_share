'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AdminShell } from '@/components/layout/admin-shell';
import { ConfirmModal } from '@/components/ui/confirm-modal';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  ArrowLeft,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Lock,
  Scale,
  ShieldBan,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';

type AppealDecisionChoice = 'APPROVED' | 'REJECTED' | null;
type ExtraAccountAction =
  | 'NONE'
  | 'REMOVE_POST'
  | 'FEATURE_RESTRICTION'
  | 'SUSPENSION'
  | 'PERMANENT_BAN';

const FEATURE_OPTIONS = [
  { key: 'POST_RESTRICTION', label: 'Creating posts' },
  { key: 'COMMENT_RESTRICTION', label: 'Commenting' },
  { key: 'MESSAGE_RESTRICTION', label: 'Direct messaging' },
  { key: 'INTERACTION_RESTRICTION', label: 'Likes & follows' },
] as const;

function formatLabel(value?: string | null): string {
  if (!value) return 'N/A';
  return value
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function formatDate(date?: string | null): string {
  if (!date) return '—';
  return new Date(date).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function AppealDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const { hasPermission } = useAuth();

  const canModerate = hasPermission('REPORTS_MODERATE');
  const canRemovePost = hasPermission('POSTS_REMOVE');
  const canManageUsers = hasPermission('USERS_MANAGE');
  const canBanUsers = hasPermission('USERS_BAN');

  const [appeal, setAppeal] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [decisionChoice, setDecisionChoice] = useState<AppealDecisionChoice>(null);
  const [decisionReason, setDecisionReason] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [resubmissionAllowed, setResubmissionAllowed] = useState(false);

  const [accountAction, setAccountAction] = useState<ExtraAccountAction>('NONE');
  const [removePostToo, setRemovePostToo] = useState(false);
  const [restrictionTypes, setRestrictionTypes] = useState<string[]>([
    'POST_RESTRICTION',
    'COMMENT_RESTRICTION',
  ]);
  const [durationDays, setDurationDays] = useState<number>(7);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadAppeal = useCallback(async () => {
    if (!id) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const data = await apiRequest(`/admin/enforcement/appeals/${id}`);
      setAppeal(data);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load appeal details.');
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadAppeal();
  }, [loadAppeal]);

  const isPending =
    appeal?.status === 'PENDING' || appeal?.status === 'UNDER_REVIEW';

  const trimmedReason = decisionReason.trim();
  const isFormValid = Boolean(decisionChoice && trimmedReason.length >= 5);

  const handleToggleFeature = (key: string) => {
    setRestrictionTypes((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const handleOpenConfirm = () => {
    setErrorMsg(null);
    if (!decisionChoice) {
      setErrorMsg('Please select whether to Remove Warning or Uphold Warning.');
      return;
    }
    if (trimmedReason.length < 5) {
      setErrorMsg('Decision explanation must be at least 5 characters.');
      return;
    }
    if (
      decisionChoice === 'REJECTED' &&
      accountAction === 'FEATURE_RESTRICTION' &&
      restrictionTypes.length === 0
    ) {
      setErrorMsg('Select at least one feature restriction.');
      return;
    }
    setConfirmOpen(true);
  };

  const handleSubmitReview = async () => {
    if (!id || !decisionChoice || isSubmitting) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const body: Record<string, any> = {
        decision: decisionChoice,
        decisionReason: trimmedReason,
      };
      if (internalNotes.trim()) {
        body.internalNotes = internalNotes.trim();
      }
      if (decisionChoice === 'REJECTED') {
        body.resubmissionAllowed = resubmissionAllowed;
        body.accountAction = accountAction;
        if (removePostToo && canRemovePost) {
          body.removePost = true;
        }
        if (accountAction === 'FEATURE_RESTRICTION') {
          body.restrictionTypes = restrictionTypes;
          body.durationDays = durationDays;
        } else if (accountAction === 'SUSPENSION') {
          body.durationDays = durationDays;
        }
      }

      await apiRequest(`/admin/enforcement/appeals/${id}/review`, {
        method: 'POST',
        body: JSON.stringify(body),
      });

      setConfirmOpen(false);
      setDecisionChoice(null);
      setDecisionReason('');
      setInternalNotes('');
      setAccountAction('NONE');
      setRemovePostToo(false);
      setSuccessMsg(
        decisionChoice === 'APPROVED'
          ? 'Appeal approved. The warning and associated enforcement were reversed and the user has been notified.'
          : 'Appeal rejected. The warning was upheld and the user has been notified.',
      );
      await loadAppeal();
    } catch (err: any) {
      setConfirmOpen(false);
      setErrorMsg(err?.message || 'Failed to submit appeal review.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderStatusBadge = (status?: string) => {
    if (status === 'APPROVED') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          Warning Removed
        </span>
      );
    }
    if (status === 'REJECTED') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/15 px-3 py-1 text-xs font-semibold text-rose-300">
          <AlertTriangle className="h-3.5 w-3.5" />
          Warning Upheld
        </span>
      );
    }
    if (status === 'UNDER_REVIEW') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-300">
          <Clock className="h-3.5 w-3.5" />
          In Review
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300">
        <Clock className="h-3.5 w-3.5" />
        Pending Review
      </span>
    );
  };

  const user = appeal?.user;
  const username = user?.profile?.username || 'user';
  const fullName = user?.profile?.fullName || '';
  const avatarUrl = user?.profile?.avatarUrl;
  const reportedPost = appeal?.reportedPost;
  const warning = appeal?.originalWarning;
  const violation = appeal?.violation;
  const userSummary = appeal?.userSummary;

  const confirmTitle =
    decisionChoice === 'APPROVED'
      ? 'Remove Warning & Approve Appeal?'
      : 'Uphold Warning & Reject Appeal?';

  const confirmDescription =
    decisionChoice === 'APPROVED'
      ? `This will remove the warning for @${username}, reverse any associated strike or restriction, and notify the user with your explanation.`
      : `This will uphold the warning for @${username}${
          accountAction !== 'NONE'
            ? ` and apply "${formatLabel(accountAction)}"`
            : ''
        }, and notify the user with your explanation.`;

  return (
    <AdminShell title="Appeal Review">
      <div className="space-y-6">
        {/* Top Back Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/reports?view=appeals"
            className="inline-flex items-center gap-2 rounded-xl border border-[#232733] bg-[#12141A] px-3.5 py-2 text-xs font-medium text-gray-300 hover:bg-[#181B22] hover:text-white transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to User Appeals
          </Link>

          <div className="flex items-center gap-2">
            {appeal?.caseId && (
              <Link
                href={`/reports/${appeal.caseId}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#232733] bg-[#12141A] px-3.5 py-2 text-xs font-medium text-gray-300 hover:border-[#FE2C55]/50 hover:text-white transition-colors"
              >
                Open Report Case
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            )}
            {appeal && renderStatusBadge(appeal.status)}
          </div>
        </div>

        {successMsg && (
          <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-5 py-4 text-sm text-emerald-200">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-5 py-3.5 text-sm text-rose-300">
            {errorMsg}
          </div>
        )}

        {isLoading ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-6">
              <div className="h-64 animate-pulse rounded-2xl border border-[#232733] bg-[#12141A]" />
              <div className="h-48 animate-pulse rounded-2xl border border-[#232733] bg-[#12141A]" />
            </div>
            <div className="lg:col-span-5 space-y-6">
              <div className="h-44 animate-pulse rounded-2xl border border-[#232733] bg-[#12141A]" />
              <div className="h-72 animate-pulse rounded-2xl border border-[#232733] bg-[#12141A]" />
            </div>
          </div>
        ) : !appeal ? (
          <div className="rounded-2xl border border-[#232733] bg-[#12141A] p-12 text-center">
            <Scale className="mx-auto h-8 w-8 text-gray-600 mb-3" />
            <p className="text-sm font-semibold text-white">Appeal not found</p>
            <p className="text-xs text-gray-500 mt-1">
              This appeal may have been removed or the ID is invalid.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left Column: Appeal Explanation, Original Post, Original Warning */}
            <div className="lg:col-span-7 space-y-6">
              {/* User's Appeal Explanation */}
              <div className="rounded-2xl border border-[#232733] bg-[#12141A] p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FE2C55]/15 text-[#FE2C55]">
                      <Scale className="h-4 w-4" />
                    </span>
                    <div>
                      <h2 className="text-base font-semibold text-white">
                        User&apos;s Appeal Explanation
                      </h2>
                      <p className="text-xs text-gray-400">
                        Submitted {formatDate(appeal.createdAt)} ·{' '}
                        {formatLabel(appeal.targetType)} Appeal
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-[#232733] bg-[#181B22] p-4 space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                    Reason for Appeal
                  </p>
                  <p className="text-sm text-white whitespace-pre-wrap leading-relaxed">
                    {appeal.reason}
                  </p>
                  {appeal.details && (
                    <div className="pt-2 border-t border-[#232733] mt-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-1">
                        Additional Context
                      </p>
                      <p className="text-xs text-gray-300 whitespace-pre-wrap leading-relaxed">
                        {appeal.details}
                      </p>
                    </div>
                  )}
                </div>

                {!isPending && appeal.decisionReason && (
                  <div className="rounded-xl border border-[#232733] bg-[#181B22]/70 p-4 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-gray-300">
                        Reviewer Decision Explanation
                      </span>
                      <span className="text-gray-500">
                        {formatDate(appeal.reviewedAt)}
                      </span>
                    </div>
                    <p className="text-sm text-gray-200 whitespace-pre-wrap">
                      {appeal.decisionReason}
                    </p>
                  </div>
                )}
              </div>

              {/* Original Warning & Violation */}
              <div className="rounded-2xl border border-[#232733] bg-[#12141A] p-6 space-y-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
                    <AlertTriangle className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="text-base font-semibold text-white">
                      Original Warning &amp; Moderation Decision
                    </h2>
                    <p className="text-xs text-gray-400">
                      Issued {formatDate(warning?.createdAt || violation?.confirmedAt)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-[#232733] bg-[#181B22] p-3.5">
                    <p className="text-[11px] uppercase tracking-wider text-gray-500">
                      Rule Violated
                    </p>
                    <p className="mt-1 text-sm font-semibold text-white">
                      {violation?.title ||
                        formatLabel(violation?.category) ||
                        'Community Guidelines'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#232733] bg-[#181B22] p-3.5">
                    <p className="text-[11px] uppercase tracking-wider text-gray-500">
                      Severity &amp; Warning Level
                    </p>
                    <p className="mt-1 text-sm font-semibold text-amber-300">
                      {violation?.severity ? formatLabel(violation.severity) : 'Standard'}
                      {warning?.level ? ` · Level ${warning.level}` : ''}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-[#232733] bg-[#181B22] p-4 space-y-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                    Warning Reason Shown to User
                  </p>
                  <p className="text-sm text-gray-200 whitespace-pre-wrap">
                    {warning?.message ||
                      violation?.reason ||
                      'Content violated Community Guidelines.'}
                  </p>
                  {(warning?.policyRef || violation?.policyRef) && (
                    <p className="text-xs text-gray-500 pt-1">
                      Policy Ref: {warning?.policyRef || violation?.policyRef}
                    </p>
                  )}
                </div>

                {(appeal.strike || appeal.restriction) && (
                  <div className="flex flex-wrap gap-2">
                    {appeal.strike && (
                      <span className="rounded-lg border border-[#232733] bg-[#181B22] px-3 py-1.5 text-xs text-gray-300">
                        Associated Strike: {appeal.strike.points} pt(s) ·{' '}
                        {formatLabel(appeal.strike.status)}
                      </span>
                    )}
                    {appeal.restriction && (
                      <span className="rounded-lg border border-[#232733] bg-[#181B22] px-3 py-1.5 text-xs text-gray-300">
                        Associated Restriction: {formatLabel(appeal.restriction.type)} ·{' '}
                        {formatLabel(appeal.restriction.status)}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Original Reported Post */}
              <div className="rounded-2xl border border-[#232733] bg-[#12141A] p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
                      <FileText className="h-4 w-4" />
                    </span>
                    <div>
                      <h2 className="text-base font-semibold text-white">
                        Original Reported Post
                      </h2>
                      <p className="text-xs text-gray-400">
                        Content referenced by this warning
                      </p>
                    </div>
                  </div>
                  {reportedPost?.status && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        reportedPost.status === 'REMOVED'
                          ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                          : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      }`}
                    >
                      {formatLabel(reportedPost.status)}
                    </span>
                  )}
                </div>

                {!reportedPost ? (
                  <div className="rounded-xl border border-[#232733] bg-[#181B22] p-5 text-xs text-gray-400">
                    No post record is attached to this warning, or the post was already permanently deleted.
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#232733] bg-[#181B22] overflow-hidden">
                    {reportedPost.imageUrl && (
                      <div className="bg-black flex items-center justify-center max-h-80 overflow-hidden">
                        {reportedPost.imageResourceType === 'video' ? (
                          <video
                            src={reportedPost.imageUrl}
                            controls
                            className="max-h-80 w-full object-contain"
                          />
                        ) : (
                          <img
                            src={reportedPost.imageUrl}
                            alt={reportedPost.title || 'Reported post'}
                            className="max-h-80 w-full object-contain"
                          />
                        )}
                      </div>
                    )}
                    <div className="p-4 space-y-2">
                      {reportedPost.title && (
                        <h3 className="text-sm font-semibold text-white">
                          {reportedPost.title}
                        </h3>
                      )}
                      {reportedPost.content && (
                        <p className="text-sm text-gray-300 whitespace-pre-wrap">
                          {reportedPost.content}
                        </p>
                      )}
                      <p className="text-xs text-gray-500 pt-1">
                        Published {formatDate(reportedPost.createdAt)} · Post ID: {reportedPost.id}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: User Standing + Appeal Decision Controls */}
            <div className="lg:col-span-5 space-y-6">
              {/* Reported User Summary */}
              <div className="rounded-2xl border border-[#232733] bg-[#12141A] p-6 space-y-4">
                <div className="flex items-center gap-3">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={username}
                      className="h-11 w-11 rounded-full object-cover border border-[#232733]"
                    />
                  ) : (
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#181B22] border border-[#232733] text-gray-400">
                      <UserIcon className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-white truncate">@{username}</p>
                    {fullName && (
                      <p className="text-xs text-gray-400 truncate">{fullName}</p>
                    )}
                    {user?.email && (
                      <p className="text-[11px] text-gray-500 truncate">{user.email}</p>
                    )}
                  </div>
                </div>

                {userSummary && (
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-xl border border-[#232733] bg-[#181B22] p-3">
                      <p className="text-[11px] text-gray-500">Account</p>
                      <p className="mt-0.5 text-xs font-semibold text-white">
                        {formatLabel(userSummary.accountStatus || user?.status)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#232733] bg-[#181B22] p-3">
                      <p className="text-[11px] text-gray-500">Warnings</p>
                      <p className="mt-0.5 text-xs font-semibold text-amber-300">
                        {userSummary.warningCount ?? 0}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#232733] bg-[#181B22] p-3">
                      <p className="text-[11px] text-gray-500">Strikes</p>
                      <p className="mt-0.5 text-xs font-semibold text-rose-300">
                        {userSummary.activeStrikesCount ?? 0} / {userSummary.strikeThreshold ?? 5}
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
                  <Link
                    href={`/users`}
                    className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300"
                  >
                    Manage Users <ExternalLink className="h-3 w-3" />
                  </Link>
                  <Link
                    href={`/moderation`}
                    className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300"
                  >
                    Moderation Policy &amp; History <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </div>

              {/* Appeal Decision Card */}
              <div className="rounded-2xl border border-[#232733] bg-[#12141A] p-6 space-y-5">
                <div>
                  <h2 className="text-base font-semibold text-white">Appeal Decision</h2>
                  <p className="text-xs text-gray-400 mt-0.5">
                    Decide whether to remove this warning or uphold the original decision.
                  </p>
                </div>

                {!isPending ? (
                  <div className="rounded-xl border border-[#232733] bg-[#181B22] p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-gray-300">
                        Review Completed
                      </span>
                      {renderStatusBadge(appeal.status)}
                    </div>
                    <p className="text-xs text-gray-400">
                      Reviewed on {formatDate(appeal.reviewedAt)}. The user was notified with the decision explanation.
                    </p>
                  </div>
                ) : !canModerate ? (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
                    <Lock className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                    <span>
                      You have view-only access. The <code className="text-white">REPORTS_MODERATE</code> permission is required to decide appeals.
                    </span>
                  </div>
                ) : (
                  <>
                    {/* Two Primary Appeal Choices */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDecisionChoice('APPROVED');
                          setAccountAction('NONE');
                          setRemovePostToo(false);
                        }}
                        className={`rounded-xl border p-3.5 text-left transition-colors ${
                          decisionChoice === 'APPROVED'
                            ? 'border-emerald-500 bg-emerald-500/15'
                            : 'border-[#232733] bg-[#181B22] hover:border-emerald-500/50'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-emerald-300 font-semibold text-sm">
                          <ShieldCheck className="h-4 w-4" />
                          Remove Warning
                        </div>
                        <p className="mt-1 text-xs text-gray-400">
                          Reverse decision and clear warning, strike, or restriction.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDecisionChoice('REJECTED')}
                        className={`rounded-xl border p-3.5 text-left transition-colors ${
                          decisionChoice === 'REJECTED'
                            ? 'border-[#FE2C55] bg-[#FE2C55]/15'
                            : 'border-[#232733] bg-[#181B22] hover:border-[#FE2C55]/50'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-rose-300 font-semibold text-sm">
                          <ShieldBan className="h-4 w-4" />
                          Uphold Warning
                        </div>
                        <p className="mt-1 text-xs text-gray-400">
                          Keep the warning and optionally take further account action.
                        </p>
                      </button>
                    </div>

                    {/* Additional options when upholding */}
                    {decisionChoice === 'REJECTED' && (
                      <div className="space-y-4 rounded-xl border border-[#232733] bg-[#181B22]/70 p-4">
                        <label className="flex items-center gap-2.5 text-xs text-gray-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={resubmissionAllowed}
                            onChange={(e) => setResubmissionAllowed(e.target.checked)}
                            className="h-4 w-4 rounded border-[#232733] bg-[#12141A] accent-[#FE2C55]"
                          />
                          Allow user to resubmit this appeal later
                        </label>

                        <div className="space-y-1.5">
                          <label className="block text-xs font-medium text-gray-300">
                            Additional Account Action (Optional)
                          </label>
                          <select
                            value={accountAction}
                            onChange={(e) =>
                              setAccountAction(e.target.value as ExtraAccountAction)
                            }
                            className="w-full rounded-xl border border-[#232733] bg-[#12141A] px-3 py-2 text-xs text-white focus:border-[#FE2C55] focus:outline-none"
                          >
                            <option value="NONE">None — keep warning only</option>
                            {canRemovePost &&
                              reportedPost &&
                              reportedPost.status !== 'REMOVED' && (
                                <option value="REMOVE_POST">Remove Reported Post</option>
                              )}
                            {canManageUsers && (
                              <option value="FEATURE_RESTRICTION">
                                Restrict Account Features
                              </option>
                            )}
                            {canBanUsers && (
                              <option value="SUSPENSION">Suspend Account</option>
                            )}
                            {canBanUsers && (
                              <option value="PERMANENT_BAN">Permanent Ban</option>
                            )}
                          </select>
                        </div>

                        {canRemovePost &&
                          reportedPost &&
                          reportedPost.status !== 'REMOVED' &&
                          accountAction !== 'REMOVE_POST' &&
                          accountAction !== 'NONE' && (
                            <label className="flex items-center gap-2.5 text-xs text-gray-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={removePostToo}
                                onChange={(e) => setRemovePostToo(e.target.checked)}
                                className="h-4 w-4 rounded border-[#232733] bg-[#12141A] accent-[#FE2C55]"
                              />
                              Also remove the reported post
                            </label>
                          )}

                        {accountAction === 'FEATURE_RESTRICTION' && (
                          <div className="space-y-2.5 pt-1">
                            <p className="text-xs font-medium text-gray-300">
                              Features to Restrict
                            </p>
                            <div className="grid grid-cols-2 gap-2">
                              {FEATURE_OPTIONS.map((opt) => (
                                <label
                                  key={opt.key}
                                  className="flex items-center gap-2 rounded-lg border border-[#232733] bg-[#12141A] px-2.5 py-2 text-xs text-gray-300 cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={restrictionTypes.includes(opt.key)}
                                    onChange={() => handleToggleFeature(opt.key)}
                                    className="h-3.5 w-3.5 accent-[#FE2C55]"
                                  />
                                  {opt.label}
                                </label>
                              ))}
                            </div>
                          </div>
                        )}

                        {(accountAction === 'FEATURE_RESTRICTION' ||
                          accountAction === 'SUSPENSION') && (
                          <div className="space-y-1.5">
                            <label className="block text-xs font-medium text-gray-300">
                              Duration
                            </label>
                            <select
                              value={durationDays}
                              onChange={(e) => setDurationDays(Number(e.target.value))}
                              className="w-full rounded-xl border border-[#232733] bg-[#12141A] px-3 py-2 text-xs text-white focus:border-[#FE2C55] focus:outline-none"
                            >
                              <option value={1}>24 Hours</option>
                              <option value={3}>3 Days</option>
                              <option value={7}>7 Days</option>
                              <option value={14}>14 Days</option>
                              <option value={30}>30 Days</option>
                            </select>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Required Explanation Sent to User */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-gray-300">
                        Decision Explanation (Sent to User) *
                      </label>
                      <textarea
                        rows={4}
                        value={decisionReason}
                        onChange={(e) => setDecisionReason(e.target.value)}
                        placeholder={
                          decisionChoice === 'APPROVED'
                            ? 'Explain why the warning is being removed...'
                            : 'Explain why the warning is being upheld...'
                        }
                        className="w-full rounded-xl border border-[#232733] bg-[#181B22] p-3 text-sm text-white placeholder-gray-500 focus:border-[#FE2C55] focus:outline-none"
                      />
                      <p className="text-[11px] text-gray-500">
                        {trimmedReason.length}/5 minimum characters
                      </p>
                    </div>

                    {/* Optional Internal Notes */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-gray-400">
                        Internal Notes (Optional, admins only)
                      </label>
                      <textarea
                        rows={2}
                        value={internalNotes}
                        onChange={(e) => setInternalNotes(e.target.value)}
                        placeholder="Internal audit notes..."
                        className="w-full rounded-xl border border-[#232733] bg-[#181B22] p-3 text-xs text-white placeholder-gray-500 focus:border-[#FE2C55] focus:outline-none"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={!isFormValid || isSubmitting}
                      onClick={handleOpenConfirm}
                      className={`w-full rounded-xl py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-40 ${
                        decisionChoice === 'APPROVED'
                          ? 'bg-emerald-600 hover:bg-emerald-500'
                          : 'bg-[#FE2C55] hover:bg-[#FE2C55]/90'
                      }`}
                    >
                      {decisionChoice === 'APPROVED'
                        ? 'Confirm & Remove Warning'
                        : decisionChoice === 'REJECTED'
                          ? 'Confirm & Uphold Warning'
                          : 'Select a Decision Above'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleSubmitReview}
        title={confirmTitle}
        description={confirmDescription}
        confirmLabel={
          decisionChoice === 'APPROVED' ? 'Remove Warning' : 'Uphold Warning'
        }
        isDestructive={decisionChoice === 'REJECTED'}
        isLoading={isSubmitting}
      />
    </AdminShell>
  );
}
