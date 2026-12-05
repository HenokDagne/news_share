import 'package:flutter/material.dart';
import '../../services/api_client.dart';

class AccountStatusScreen extends StatefulWidget {
  /// When non-null, renders the full-screen blocked-login view
  /// ('ACCOUNT_BANNED', 'ACCOUNT_SUSPENDED', 'ACCOUNT_DEACTIVATED').
  /// When null, loads the authenticated user's Account Status & Community Guidelines page.
  final String? status;
  final Map<String, dynamic>? restriction;

  const AccountStatusScreen({
    super.key,
    this.status,
    this.restriction,
  });

  @override
  State<AccountStatusScreen> createState() => _AccountStatusScreenState();
}

class _AccountStatusScreenState extends State<AccountStatusScreen> {
  bool _isLoading = true;
  String? _error;
  Map<String, dynamic> _data = {};

  @override
  void initState() {
    super.initState();
    if (widget.status == null) {
      _loadAccountStatus();
    } else {
      _isLoading = false;
    }
  }

  Future<void> _loadAccountStatus() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });
    try {
      final res = await ApiClient.instance.getAccountStatus();
      if (mounted) {
        setState(() {
          _data = res;
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString();
          _isLoading = false;
        });
      }
    }
  }

  bool _hasExistingAppeal(String targetType, String targetId) {
    final appeals = (_data['appeals'] as List?) ?? [];
    for (final a in appeals) {
      if (a is! Map) continue;
      if (a['targetType'] != targetType) continue;
      final matchesTarget = (targetType == 'VIOLATION' && a['violationId'] == targetId) ||
          (targetType == 'STRIKE' && a['strikeId'] == targetId) ||
          (targetType == 'WARNING' && a['warningId'] == targetId) ||
          (targetType == 'RESTRICTION' && a['restrictionId'] == targetId);
      if (!matchesTarget) continue;

      final st = a['status']?.toString() ?? '';
      if (st == 'PENDING' || st == 'UNDER_REVIEW' || st == 'APPROVED') return true;
      if (st == 'REJECTED' && a['resubmissionAllowed'] != true) return true;
    }
    return false;
  }

  Future<void> _openAppealDialog({
    required String targetType,
    required String targetId,
    required String title,
  }) async {
    final reasonCtrl = TextEditingController();
    final detailsCtrl = TextEditingController();
    bool submitting = false;

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Container(
          decoration: const BoxDecoration(
            color: Color(0xFF161920),
            borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
          ),
          padding: EdgeInsets.only(
            left: 20,
            right: 20,
            top: 16,
            bottom: MediaQuery.of(ctx).viewInsets.bottom + 24,
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: Colors.white24,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  'Submit Appeal: $title',
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 17,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Explain why you believe this Community Guidelines decision should be reconsidered.',
                  style: TextStyle(color: Colors.white60, fontSize: 12.5),
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: reasonCtrl,
                  maxLines: 3,
                  style: const TextStyle(color: Colors.white, fontSize: 13.5),
                  decoration: InputDecoration(
                    labelText: 'Appeal Reason (min 10 characters) *',
                    labelStyle: const TextStyle(color: Colors.white70),
                    filled: true,
                    fillColor: const Color(0xFF222631),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10),
                      borderSide: BorderSide.none,
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: detailsCtrl,
                  maxLines: 2,
                  style: const TextStyle(color: Colors.white, fontSize: 13.5),
                  decoration: InputDecoration(
                    labelText: 'Additional Context (optional)',
                    labelStyle: const TextStyle(color: Colors.white70),
                    filled: true,
                    fillColor: const Color(0xFF222631),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10),
                      borderSide: BorderSide.none,
                    ),
                  ),
                ),
                const SizedBox(height: 18),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFFFE2C55),
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 13),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  onPressed: submitting
                      ? null
                      : () async {
                          if (reasonCtrl.text.trim().length < 10) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(content: Text('Appeal reason must be at least 10 characters.')),
                            );
                            return;
                          }
                          setModalState(() => submitting = true);
                          try {
                            await ApiClient.instance.submitAppeal(
                              targetType: targetType,
                              targetId: targetId,
                              reason: reasonCtrl.text.trim(),
                              details: detailsCtrl.text.trim(),
                            );
                            if (ctx.mounted) Navigator.pop(ctx);
                            await _loadAccountStatus();
                            if (mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(
                                  content: Text('Appeal submitted for review.'),
                                  backgroundColor: Color(0xFF10B981),
                                ),
                              );
                            }
                          } catch (e) {
                            setModalState(() => submitting = false);
                            if (mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text('Appeal failed: $e'),
                                  backgroundColor: const Color(0xFFFE2C55),
                                ),
                              );
                            }
                          }
                        },
                  child: submitting
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                        )
                      : const Text('Submit Appeal', style: TextStyle(fontWeight: FontWeight.bold)),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (widget.status != null) {
      return _buildBlockedView(context);
    }
    return _buildAuthenticatedOverview(context);
  }

  Widget _buildAuthenticatedOverview(BuildContext context) {
    final standing = _data['standing']?.toString() ?? 'GOOD';
    final activeStrikesCount = (_data['activeStrikesCount'] ?? 0) as int;
    final strikeThreshold = (_data['strikeThreshold'] ?? 5) as int;
    final strikeExpDays = (_data['strikeExpirationDays'] ?? 90) as int;
    final warningCount = (_data['warningCount'] ?? 0) as int;
    final activeRestrictions = (_data['activeRestrictions'] as List?) ?? [];
    final violations = (_data['violations'] as List?) ?? [];
    final activeStrikes = (_data['activeStrikes'] as List?) ?? [];
    final warnings = (_data['warnings'] as List?) ?? [];
    final appeals = (_data['appeals'] as List?) ?? [];

    final Color standingColor = standing == 'GOOD'
        ? const Color(0xFF10B981)
        : standing == 'WARNED'
            ? const Color(0xFFF59E0B)
            : const Color(0xFFFE2C55);

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        elevation: 0,
        iconTheme: const IconThemeData(color: Colors.white),
        title: const Text(
          'Account Status & Guidelines',
          style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 17),
        ),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFFFE2C55)))
          : _error != null
              ? Center(
                  child: Text('Failed to load status: $_error', style: const TextStyle(color: Colors.white70)),
                )
              : RefreshIndicator(
                  color: const Color(0xFFFE2C55),
                  backgroundColor: const Color(0xFF161920),
                  onRefresh: _loadAccountStatus,
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      // Standing Summary Card
                      Container(
                        padding: const EdgeInsets.all(18),
                        decoration: BoxDecoration(
                          color: const Color(0xFF14171E),
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: standingColor.withOpacity(0.45)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Container(
                                  width: 34,
                                  height: 34,
                                  decoration: BoxDecoration(
                                    color: standingColor.withOpacity(0.18),
                                    shape: BoxShape.circle,
                                  ),
                                  child: Icon(
                                    standing == 'GOOD' ? Icons.verified_user : Icons.warning_amber_rounded,
                                    color: standingColor,
                                    size: 20,
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        standing == 'GOOD'
                                            ? 'Your account is in good standing'
                                            : standing == 'WARNED'
                                                ? 'Account Warning Active'
                                                : 'Account Enforcement Active ($standing)',
                                        style: const TextStyle(
                                          color: Colors.white,
                                          fontWeight: FontWeight.bold,
                                          fontSize: 15,
                                        ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        '$activeStrikesCount / $strikeThreshold active strikes • $warningCount warning(s)',
                                        style: TextStyle(color: standingColor, fontSize: 12.5, fontWeight: FontWeight.w600),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 12),
                            ClipRRect(
                              borderRadius: BorderRadius.circular(6),
                              child: LinearProgressIndicator(
                                value: (activeStrikesCount / (strikeThreshold > 0 ? strikeThreshold : 5)).clamp(0.0, 1.0),
                                minHeight: 7,
                                backgroundColor: const Color(0xFF232733),
                                color: standingColor,
                              ),
                            ),
                            const SizedBox(height: 8),
                            Text(
                              'Strikes automatically expire after $strikeExpDays days under Community Guidelines policy.',
                              style: const TextStyle(color: Colors.white54, fontSize: 11.5),
                            ),
                          ],
                        ),
                      ),

                      // Active Restrictions
                      if (activeRestrictions.isNotEmpty) ...[
                        const SizedBox(height: 20),
                        _sectionTitle('Active Feature Restrictions (${activeRestrictions.length})'),
                        const SizedBox(height: 8),
                        ...activeRestrictions.map((r) {
                          final id = r['id']?.toString() ?? '';
                          final type = r['type']?.toString() ?? 'RESTRICTION';
                          final reason = r['publicReason']?.toString() ?? 'Temporary feature restriction';
                          final exp = r['expiresAt']?.toString().split('T').first;
                          final appealed = _hasExistingAppeal('RESTRICTION', id);
                          return _infoCard(
                            accent: const Color(0xFFFE2C55),
                            title: type.replaceAll('_', ' '),
                            subtitle: reason,
                            meta: exp != null ? 'Expires: $exp' : 'Active',
                            trailing: appealed
                                ? _appealedPill()
                                : TextButton(
                                    onPressed: () => _openAppealDialog(
                                      targetType: 'RESTRICTION',
                                      targetId: id,
                                      title: type.replaceAll('_', ' '),
                                    ),
                                    child: const Text('Appeal', style: TextStyle(color: Color(0xFF38BDF8), fontWeight: FontWeight.bold)),
                                  ),
                          );
                        }),
                      ],

                      // Active Strikes
                      if (activeStrikes.isNotEmpty) ...[
                        const SizedBox(height: 20),
                        _sectionTitle('Active Strikes (${activeStrikes.length})'),
                        const SizedBox(height: 8),
                        ...activeStrikes.map((s) {
                          final id = s['id']?.toString() ?? '';
                          final cat = s['category']?.toString() ?? 'POLICY';
                          final sev = s['severity']?.toString() ?? 'MEDIUM';
                          final reason = s['reason']?.toString() ?? '';
                          final exp = s['expiresAt']?.toString().split('T').first ?? '';
                          final appealed = _hasExistingAppeal('STRIKE', id);
                          return _infoCard(
                            accent: const Color(0xFFF59E0B),
                            title: '$cat Strike ($sev)',
                            subtitle: reason,
                            meta: 'Expires: $exp',
                            trailing: appealed
                                ? _appealedPill()
                                : TextButton(
                                    onPressed: () => _openAppealDialog(
                                      targetType: 'STRIKE',
                                      targetId: id,
                                      title: '$cat Strike',
                                    ),
                                    child: const Text('Appeal', style: TextStyle(color: Color(0xFF38BDF8), fontWeight: FontWeight.bold)),
                                  ),
                          );
                        }),
                      ],

                      // Confirmed Violations
                      if (violations.isNotEmpty) ...[
                        const SizedBox(height: 20),
                        _sectionTitle('Community Guidelines Violations (${violations.length})'),
                        const SizedBox(height: 8),
                        ...violations.map((v) {
                          final id = v['id']?.toString() ?? '';
                          final cat = v['category']?.toString() ?? 'POLICY';
                          final sev = v['severity']?.toString() ?? 'MEDIUM';
                          final status = v['status']?.toString() ?? 'CONFIRMED';
                          final actionTaken = v['actionTaken']?.toString() ?? '';
                          final reason = v['reason']?.toString() ?? '';
                          final date = v['confirmedAt']?.toString().split('T').first ?? '';
                          final canAppeal = status == 'CONFIRMED' && !_hasExistingAppeal('VIOLATION', id);

                          return _infoCard(
                            accent: status == 'REVERSED' ? const Color(0xFF10B981) : const Color(0xFFFE2C55),
                            title: '$cat • $sev ($status)',
                            subtitle: reason,
                            meta: 'Action: $actionTaken • $date',
                            trailing: status == 'REVERSED'
                                ? const Text('Reversed', style: TextStyle(color: Color(0xFF10B981), fontSize: 11, fontWeight: FontWeight.bold))
                                : canAppeal
                                    ? TextButton(
                                        onPressed: () => _openAppealDialog(
                                          targetType: 'VIOLATION',
                                          targetId: id,
                                          title: '$cat Violation',
                                        ),
                                        child: const Text('Appeal', style: TextStyle(color: Color(0xFF38BDF8), fontWeight: FontWeight.bold)),
                                      )
                                    : _appealedPill(),
                          );
                        }),
                      ],

                      // Warnings
                      if (warnings.isNotEmpty) ...[
                        const SizedBox(height: 20),
                        _sectionTitle('Account Warnings (${warnings.length})'),
                        const SizedBox(height: 8),
                        ...warnings.map((w) {
                          final id = w['id']?.toString() ?? '';
                          final msg = w['message']?.toString() ?? '';
                          final ref = w['policyRef']?.toString() ?? 'Community Guidelines';
                          final date = w['createdAt']?.toString().split('T').first ?? '';
                          final appealed = _hasExistingAppeal('WARNING', id);
                          return _infoCard(
                            accent: const Color(0xFFE5484D),
                            title: 'Warning ($ref)',
                            subtitle: msg,
                            meta: 'Issued: $date',
                            trailing: appealed
                                ? _appealedPill()
                                : TextButton(
                                    onPressed: () => _openAppealDialog(
                                      targetType: 'WARNING',
                                      targetId: id,
                                      title: 'Warning',
                                    ),
                                    child: const Text('Appeal', style: TextStyle(color: Color(0xFF38BDF8), fontWeight: FontWeight.bold)),
                                  ),
                          );
                        }),
                      ],

                      // Appeals History
                      if (appeals.isNotEmpty) ...[
                        const SizedBox(height: 20),
                        _sectionTitle('Your Appeals (${appeals.length})'),
                        const SizedBox(height: 8),
                        ...appeals.map((a) {
                          final st = a['status']?.toString() ?? 'PENDING';
                          final targetType = a['targetType']?.toString() ?? '';
                          final reason = a['reason']?.toString() ?? '';
                          final dec = a['decisionReason']?.toString();
                          final color = st == 'APPROVED'
                              ? const Color(0xFF10B981)
                              : st == 'REJECTED'
                                  ? const Color(0xFFFE2C55)
                                  : const Color(0xFFF59E0B);
                          return _infoCard(
                            accent: color,
                            title: '$targetType Appeal • $st',
                            subtitle: dec != null && dec.isNotEmpty ? 'Decision: $dec' : reason,
                            meta: 'Submitted: ${a['createdAt']?.toString().split('T').first ?? ''}',
                          );
                        }),
                      ],
                    ],
                  ),
                ),
    );
  }

  Widget _sectionTitle(String title) {
    return Text(
      title,
      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 14),
    );
  }

  Widget _appealedPill() {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: Colors.white10,
        borderRadius: BorderRadius.circular(12),
      ),
      child: const Text('Appealed', style: TextStyle(color: Colors.white60, fontSize: 11)),
    );
  }

  Widget _infoCard({
    required Color accent,
    required String title,
    required String subtitle,
    required String meta,
    Widget? trailing,
  }) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0xFF14171E),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: accent.withOpacity(0.35)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: TextStyle(color: accent, fontWeight: FontWeight.bold, fontSize: 13),
                ),
                const SizedBox(height: 4),
                Text(
                  subtitle,
                  style: const TextStyle(color: Colors.white, fontSize: 13),
                ),
                const SizedBox(height: 6),
                Text(
                  meta,
                  style: const TextStyle(color: Colors.white54, fontSize: 11),
                ),
              ],
            ),
          ),
          if (trailing != null) trailing,
        ],
      ),
    );
  }

  Widget _buildBlockedView(BuildContext context) {
    final status = widget.status!;
    final restriction = widget.restriction;
    final isPermanent = restriction?['permanent'] == true || status == 'ACCOUNT_BANNED';
    final isSuspended = status == 'ACCOUNT_SUSPENDED';
    final publicReason = restriction?['publicReason']?.toString() ?? 'Violation of Community Guidelines';
    final expiresAtStr = restriction?['expiresAt']?.toString();
    final appealContact = restriction?['appealContact']?.toString() ?? 'support@newsshare.com';

    String title = 'Account Restricted';
    String message = 'Your account has been restricted by platform moderation.';
    Color accentColor = const Color(0xFFFE2C55);

    if (status == 'ACCOUNT_BANNED') {
      title = 'Your Account is Banned';
      message = 'This permanent ban was enacted due to severe or repeated violations.';
      accentColor = const Color(0xFFE53935);
    } else if (isSuspended) {
      title = 'Your Account is Suspended';
      message = 'Your access is temporarily suspended.';
      accentColor = const Color(0xFFFB8C00);
    } else if (status == 'ACCOUNT_DEACTIVATED') {
      title = 'Account Deactivated';
      message = 'Your account has been placed on hold.';
      accentColor = Colors.grey.shade700;
    }

    return Scaffold(
      backgroundColor: Colors.white,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              const Spacer(),
              Container(
                height: 80,
                width: 80,
                decoration: BoxDecoration(
                  color: accentColor.withOpacity(0.12),
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  isPermanent ? Icons.block_rounded : Icons.lock_clock_rounded,
                  size: 42,
                  color: accentColor,
                ),
              ),
              const SizedBox(height: 24),
              Text(
                title,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.bold,
                  color: Colors.black87,
                ),
              ),
              const SizedBox(height: 10),
              Text(
                message,
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 14, color: Colors.grey.shade600),
              ),
              const SizedBox(height: 24),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: const Color(0xFFF9FAFB),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: Colors.grey.shade200),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Reason for sanction:',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: Colors.grey.shade500,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      publicReason,
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w500,
                        color: Colors.black87,
                      ),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      'Sanction duration:',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: Colors.grey.shade500,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      isPermanent
                          ? 'Permanent (Does not expire)'
                          : expiresAtStr != null
                              ? 'Access returns on: ${DateTime.tryParse(expiresAtStr)?.toLocal().toString().split(".")[0] ?? expiresAtStr}'
                              : 'Temporary suspension',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.bold,
                        color: accentColor,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 20),
              Text(
                'If you believe this was an error, contact our appeals desk at:\n$appealContact',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 12, color: Colors.grey.shade500),
              ),
              const Spacer(),
              SizedBox(
                width: double.infinity,
                height: 48,
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(10),
                    ),
                    side: BorderSide(color: Colors.grey.shade400),
                  ),
                  onPressed: () async {
                    await ApiClient.instance.logout();
                    if (context.mounted) {
                      Navigator.pushNamedAndRemoveUntil(context, '/login', (route) => false);
                    }
                  },
                  child: const Text(
                    'Back to Sign In',
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.bold,
                      color: Colors.black87,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
