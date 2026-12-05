import 'package:flutter/material.dart';
import '../../services/api_client.dart';
import 'account_status_screen.dart';

class WarningDetailsScreen extends StatefulWidget {
  final Map<String, dynamic>? initialWarning;
  final String? warningId;
  final String? postId;
  final String? notificationMessage;

  const WarningDetailsScreen({
    super.key,
    this.initialWarning,
    this.warningId,
    this.postId,
    this.notificationMessage,
  });

  @override
  State<WarningDetailsScreen> createState() => _WarningDetailsScreenState();
}

class _WarningDetailsScreenState extends State<WarningDetailsScreen> {
  bool _isLoading = true;
  bool _isRemoving = false;
  bool _hasMutated = false;
  String? _error;
  Map<String, dynamic>? _warning;

  @override
  void initState() {
    super.initState();
    if (widget.initialWarning != null) {
      _warning = Map<String, dynamic>.from(widget.initialWarning!);
      _isLoading = false;
      if (_warning!['post'] == null && _warning!['id'] != null) {
        _loadWarningDetail();
      }
    } else {
      _loadWarningDetail();
    }
  }

  Future<void> _loadWarningDetail() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });

    try {
      Map<String, dynamic>? resolved;
      final explicitId = widget.warningId ?? widget.initialWarning?['id']?.toString();

      if (explicitId != null && explicitId.isNotEmpty) {
        try {
          resolved = await ApiClient.instance.getMyWarningById(explicitId);
        } catch (_) {}
      }

      if (resolved == null) {
        final warnings = await ApiClient.instance.getMyWarnings();
        if (warnings.isNotEmpty) {
          if (widget.postId != null && widget.postId!.isNotEmpty) {
            for (final w in warnings) {
              if (w['postId']?.toString() == widget.postId) {
                resolved = w;
                break;
              }
            }
          }

          if (resolved == null &&
              widget.notificationMessage != null &&
              widget.notificationMessage!.isNotEmpty) {
            final cleaned = widget.notificationMessage!
                .replaceFirst(RegExp(r'^Account warning[^:]*:\s*'), '')
                .trim()
                .toLowerCase();
            for (final w in warnings) {
              final msg = (w['message'] ?? '').toString().trim().toLowerCase();
              final reason = (w['reason'] ?? '').toString().trim().toLowerCase();
              if (cleaned.isNotEmpty && (msg == cleaned || reason == cleaned || cleaned.contains(msg))) {
                resolved = w;
                break;
              }
            }
          }

          resolved ??= warnings.first;
        }
      }

      if (resolved != null &&
          resolved['post'] == null &&
          widget.postId != null &&
          widget.postId!.isNotEmpty) {
        try {
          final livePost = await ApiClient.instance.getPostById(widget.postId!);
          if (livePost.isNotEmpty) {
            resolved = {
              ...resolved,
              'postId': widget.postId,
              'postStatus': livePost['status'] ?? 'ACTIVE',
              'postCanDelete': (livePost['status'] ?? 'ACTIVE') == 'ACTIVE',
              'post': livePost,
            };
          }
        } catch (_) {}
      }

      if (mounted) {
        setState(() {
          _warning = resolved;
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

  String _formatCategory(String? raw) {
    if (raw == null || raw.trim().isEmpty) return 'Community Guidelines';
    const map = {
      'HARASSMENT': 'Harassment & Bullying',
      'HARASSMENT_BULLYING': 'Harassment & Bullying',
      'HATE_SPEECH': 'Hate Speech',
      'SPAM': 'Spam & Deception',
      'SPAM_SCAM': 'Spam or Scam',
      'MISINFORMATION': 'Misinformation',
      'VIOLENCE': 'Violence & Threats',
      'NUDITY': 'Adult Content',
      'SEXUAL_CONTENT': 'Sexual Content',
      'INAPPROPRIATE_CONTENT': 'Inappropriate Content',
      'OTHER': 'Community Guidelines',
    };
    final upper = raw.trim().toUpperCase();
    if (map.containsKey(upper)) return map[upper]!;
    return upper
        .split('_')
        .map((w) => w.isEmpty ? '' : '${w[0]}${w.substring(1).toLowerCase()}')
        .join(' ');
  }

  String _formatDate(dynamic raw) {
    if (raw == null) return '—';
    final dt = DateTime.tryParse(raw.toString())?.toLocal();
    if (dt == null) return raw.toString().split('T').first;
    const months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
    ];
    final hour = dt.hour % 12 == 0 ? 12 : dt.hour % 12;
    final min = dt.minute.toString().padLeft(2, '0');
    final ampm = dt.hour >= 12 ? 'PM' : 'AM';
    return '${months[dt.month - 1]} ${dt.day}, ${dt.year} at $hour:$min $ampm';
  }

  String? _resolveMediaUrl(String? url) {
    if (url == null || url.trim().isEmpty) return null;
    final trimmed = url.trim();
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return trimmed;
    }
    if (trimmed.startsWith('/')) {
      return '${ApiClient.instance.baseUrl}$trimmed';
    }
    return '${ApiClient.instance.baseUrl}/$trimmed';
  }

  bool _isVideoPost(Map<String, dynamic> post, String? mediaUrl) {
    final resourceType = post['imageResourceType']?.toString().toLowerCase() ?? '';
    if (resourceType == 'video') return true;
    final lower = (mediaUrl ?? '').toLowerCase();
    return lower.endsWith('.mp4') ||
        lower.endsWith('.mov') ||
        lower.endsWith('.webm') ||
        lower.contains('/video/upload/');
  }

  Future<void> _confirmAndDeletePost(String postId) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF161920),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: const Text(
          'Remove Reported Post?',
          style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
        ),
        content: const Text(
          'Removing this post permanently deletes it from News Share and automatically resolves this warning from your account. Your moderation history will be kept for record-keeping.',
          style: TextStyle(color: Colors.white70, fontSize: 13.5, height: 1.4),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel', style: TextStyle(color: Colors.white60)),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFFFE2C55),
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Remove Post', style: TextStyle(fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );

    if (confirmed != true) return;

    setState(() => _isRemoving = true);
    try {
      final warningId = (_warning?['id'] ?? widget.warningId)?.toString();
      Map<String, dynamic>? response;
      if (warningId != null && warningId.isNotEmpty) {
        response = await ApiClient.instance.removeWarnedPost(warningId);
      } else {
        await ApiClient.instance.deletePost(postId);
      }

      if (mounted) {
        setState(() {
          _hasMutated = true;
          _isRemoving = false;
          if (response != null && response['warning'] is Map) {
            _warning = Map<String, dynamic>.from(response['warning'] as Map);
          } else if (_warning != null) {
            final currentPost = _warning!['post'] is Map
                ? Map<String, dynamic>.from(_warning!['post'] as Map)
                : <String, dynamic>{};
            currentPost['status'] = 'DELETED';
            _warning = {
              ..._warning!,
              'status': 'RESOLVED',
              'resolutionReason': 'USER_REMOVED_POST',
              'resolvedAt': DateTime.now().toIso8601String(),
              'postStatus': 'DELETED',
              'postCanDelete': false,
              'canAppeal': false,
              'post': currentPost,
            };
          }
        });
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Post removed and warning resolved.'),
            backgroundColor: Color(0xFF10B981),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        setState(() => _isRemoving = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Could not remove post: $e'),
            backgroundColor: const Color(0xFFEF4444),
          ),
        );
      }
    }
  }

  void _openFullPostViewer(Map<String, dynamic> post, bool canDelete, String? postId) {
    final mediaUrl = _resolveMediaUrl(
      post['imageUrl']?.toString() ?? post['image_url']?.toString(),
    );
    final isVideo = _isVideoPost(post, mediaUrl);
    final title = post['title']?.toString() ?? '';
    final content = post['content']?.toString() ?? '';
    final createdAt = _formatDate(post['createdAt']);

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: const Color(0xFF14171E),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.78,
        minChildSize: 0.5,
        maxChildSize: 0.94,
        builder: (_, controller) => ListView(
          controller: controller,
          padding: const EdgeInsets.all(20),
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
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text(
                  'Reported Post',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.close, color: Colors.white60),
                  onPressed: () => Navigator.pop(ctx),
                ),
              ],
            ),
            const SizedBox(height: 10),
            if (mediaUrl != null)
              ClipRRect(
                borderRadius: BorderRadius.circular(14),
                child: isVideo
                    ? Container(
                        height: 220,
                        color: const Color(0xFF0A0B0E),
                        child: Stack(
                          alignment: Alignment.center,
                          children: [
                            Image.network(
                              mediaUrl,
                              width: double.infinity,
                              height: 220,
                              fit: BoxFit.cover,
                              errorBuilder: (_, __, ___) => const SizedBox.shrink(),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                              decoration: BoxDecoration(
                                color: Colors.black.withOpacity(0.7),
                                borderRadius: BorderRadius.circular(24),
                              ),
                              child: const Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(Icons.play_circle_fill, color: Colors.white, size: 22),
                                  SizedBox(width: 6),
                                  Text(
                                    'Video Post',
                                    style: TextStyle(color: Colors.white, fontWeight: FontWeight.w600),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      )
                    : Image.network(
                        mediaUrl,
                        width: double.infinity,
                        fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) => Container(
                          height: 140,
                          color: const Color(0xFF1E222B),
                          alignment: Alignment.center,
                          child: const Icon(Icons.broken_image_outlined, color: Colors.white38, size: 36),
                        ),
                      ),
              ),
            if (title.isNotEmpty) ...[
              const SizedBox(height: 14),
              Text(
                title,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 17,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ],
            if (content.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(
                content,
                style: const TextStyle(
                  color: Colors.white70,
                  fontSize: 14,
                  height: 1.45,
                ),
              ),
            ],
            const SizedBox(height: 12),
            Text(
              'Posted $createdAt',
              style: const TextStyle(color: Colors.white38, fontSize: 12),
            ),
            if (canDelete && postId != null && postId.isNotEmpty) ...[
              const SizedBox(height: 20),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFFFE2C55),
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 13),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  onPressed: _isRemoving
                      ? null
                      : () {
                          Navigator.pop(ctx);
                          _confirmAndDeletePost(postId);
                        },
                  icon: const Icon(Icons.delete_outline, size: 18),
                  label: const Text('Remove Violating Post', style: TextStyle(fontWeight: FontWeight.bold)),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final w = _warning;
    final categoryLabel = _formatCategory(
      w?['category']?.toString() ?? w?['policyRef']?.toString(),
    );
    final severity = w?['severity']?.toString();
    final reason = (w?['reason'] ?? w?['message'] ?? widget.notificationMessage ?? '')
        .toString()
        .replaceFirst(RegExp(r'^Account warning[^:]*:\s*'), '');
    final reviewDate = _formatDate(w?['reviewDate'] ?? w?['createdAt']);
    final postMap = w?['post'] is Map
        ? Map<String, dynamic>.from(w!['post'] as Map)
        : null;
    final postId = (w?['postId'] ?? postMap?['id'] ?? widget.postId)?.toString();
    final postStatus = (w?['postStatus'] ?? postMap?['status'] ?? '').toString().toUpperCase();
    final warningStatus = (w?['status']?.toString().toUpperCase() ?? 'ACTIVE');
    final isResolved = warningStatus == 'RESOLVED';
    final resolutionReason = w?['resolutionReason']?.toString();
    final postCanDelete =
        !isResolved && w?['postCanDelete'] == true && postId != null && postId.isNotEmpty;
    final isPostAlreadyRemoved = postStatus == 'REMOVED' || postStatus == 'DELETED';
    final warningId = w?['id']?.toString();
    final appealMap = w?['appeal'] is Map
        ? Map<String, dynamic>.from(w!['appeal'] as Map)
        : null;
    final canAppeal = !isResolved &&
        (w?['canAppeal'] == true || appealMap == null) &&
        warningId != null &&
        warningId.isNotEmpty;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) {
          Navigator.pop(context, _hasMutated);
        }
      },
      child: Scaffold(
        backgroundColor: Colors.black,
        appBar: AppBar(
          backgroundColor: Colors.black,
          elevation: 0,
          leading: IconButton(
            icon: const Icon(Icons.arrow_back, color: Colors.white),
            onPressed: () => Navigator.pop(context, _hasMutated),
          ),
          title: const Text(
            'Warning Details',
            style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 18),
          ),
        ),
        body: _isLoading
            ? const Center(
                child: CircularProgressIndicator(color: Color(0xFFFE2C55)),
              )
            : _error != null && w == null
                ? Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(Icons.error_outline, color: Color(0xFFEF4444), size: 40),
                          const SizedBox(height: 12),
                          Text(
                            'Unable to load warning details.',
                            style: const TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w600),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            _error!,
                            textAlign: TextAlign.center,
                            style: const TextStyle(color: Colors.white54, fontSize: 12.5),
                          ),
                          const SizedBox(height: 16),
                          ElevatedButton(
                            onPressed: _loadWarningDetail,
                            child: const Text('Retry'),
                          ),
                        ],
                      ),
                    ),
                  )
                : RefreshIndicator(
                    color: const Color(0xFFFE2C55),
                    backgroundColor: const Color(0xFF161920),
                    onRefresh: _loadWarningDetail,
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
                      children: [
                        // 1. Account Warning Header Card
                        Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: const Color(0xFF14171E),
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(
                              color: (isResolved
                                      ? const Color(0xFF10B981)
                                      : const Color(0xFFFE2C55))
                                  .withOpacity(0.45),
                            ),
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
                                      color: isResolved
                                          ? const Color(0xFF10B981)
                                          : const Color(0xFFE5484D),
                                      shape: BoxShape.circle,
                                    ),
                                    alignment: Alignment.center,
                                    child: isResolved
                                        ? const Icon(Icons.check, color: Colors.white, size: 20)
                                        : const Text(
                                            '!',
                                            style: TextStyle(
                                              color: Colors.white,
                                              fontSize: 18,
                                              fontWeight: FontWeight.w900,
                                            ),
                                          ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          isResolved ? 'Warning Resolved' : 'Account Warning',
                                          style: const TextStyle(
                                            color: Colors.white,
                                            fontSize: 16.5,
                                            fontWeight: FontWeight.bold,
                                          ),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          isResolved
                                              ? (resolutionReason == 'APPEAL_APPROVED'
                                                  ? 'Resolved after appeal approval'
                                                  : 'Resolved automatically after you removed the post')
                                              : 'Reviewed $reviewDate',
                                          style: TextStyle(
                                            color: isResolved
                                                ? const Color(0xFF6EE7B7)
                                                : Colors.white54,
                                            fontSize: 12,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 14),
                              Wrap(
                                spacing: 8,
                                runSpacing: 8,
                                children: [
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFFE2C55).withOpacity(0.14),
                                      borderRadius: BorderRadius.circular(20),
                                      border: Border.all(
                                        color: const Color(0xFFFE2C55).withOpacity(0.35),
                                      ),
                                    ),
                                    child: Text(
                                      categoryLabel,
                                      style: const TextStyle(
                                        color: Color(0xFFFF6B81),
                                        fontSize: 12,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ),
                                  if (severity != null && severity.isNotEmpty)
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF1E222B),
                                        borderRadius: BorderRadius.circular(20),
                                        border: Border.all(color: Colors.white12),
                                      ),
                                      child: Text(
                                        'Severity: ${severity[0]}${severity.substring(1).toLowerCase()}',
                                        style: const TextStyle(
                                          color: Colors.white70,
                                          fontSize: 12,
                                          fontWeight: FontWeight.w500,
                                        ),
                                      ),
                                    ),
                                ],
                              ),
                            ],
                          ),
                        ),

                        const SizedBox(height: 14),

                        // 2. Reason for Warning Card
                        Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: const Color(0xFF14171E),
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: const Color(0xFF262A34)),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text(
                                'Reason for Warning',
                                style: TextStyle(
                                  color: Colors.white,
                                  fontSize: 14,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                              const SizedBox(height: 8),
                              Text(
                                reason.isNotEmpty
                                    ? reason
                                    : 'This activity violated News Share Community Guidelines.',
                                style: const TextStyle(
                                  color: Colors.white70,
                                  fontSize: 13.5,
                                  height: 1.45,
                                ),
                              ),
                            ],
                          ),
                        ),

                        const SizedBox(height: 14),

                        // 3. Recommendation Card
                        if (postMap != null)
                          Container(
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: isPostAlreadyRemoved
                                  ? const Color(0xFF10B981).withOpacity(0.10)
                                  : const Color(0xFFF59E0B).withOpacity(0.12),
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(
                                color: isPostAlreadyRemoved
                                    ? const Color(0xFF10B981).withOpacity(0.35)
                                    : const Color(0xFFF59E0B).withOpacity(0.35),
                              ),
                            ),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Icon(
                                  isPostAlreadyRemoved
                                      ? Icons.check_circle_outline
                                      : Icons.info_outline,
                                  color: isPostAlreadyRemoved
                                      ? const Color(0xFF10B981)
                                      : const Color(0xFFFBBF24),
                                  size: 20,
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        isPostAlreadyRemoved
                                            ? 'Post Removed'
                                            : 'Recommended Action',
                                        style: TextStyle(
                                          color: isPostAlreadyRemoved
                                              ? const Color(0xFF34D399)
                                              : const Color(0xFFFBBF24),
                                          fontSize: 13.5,
                                          fontWeight: FontWeight.bold,
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        isPostAlreadyRemoved
                                            ? 'This reported post has been removed and is no longer visible to other users.'
                                            : 'We recommend removing the violating post below to keep your account in good standing and prevent future strikes or restrictions.',
                                        style: const TextStyle(
                                          color: Colors.white70,
                                          fontSize: 12.5,
                                          height: 1.4,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),

                        if (postMap != null) const SizedBox(height: 14),

                        // 4. Reported Post Card
                        if (postMap != null)
                          Container(
                            padding: const EdgeInsets.all(16),
                            decoration: BoxDecoration(
                              color: const Color(0xFF14171E),
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(color: const Color(0xFF262A34)),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    const Text(
                                      'Reported Post',
                                      style: TextStyle(
                                        color: Colors.white,
                                        fontSize: 14,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                      decoration: BoxDecoration(
                                        color: isPostAlreadyRemoved
                                            ? const Color(0xFFEF4444).withOpacity(0.15)
                                            : const Color(0xFF10B981).withOpacity(0.15),
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                      child: Text(
                                        isPostAlreadyRemoved ? 'Removed' : 'Active',
                                        style: TextStyle(
                                          color: isPostAlreadyRemoved
                                              ? const Color(0xFFF87171)
                                              : const Color(0xFF34D399),
                                          fontSize: 11,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 12),
                                Builder(
                                  builder: (_) {
                                    final mediaUrl = _resolveMediaUrl(
                                      postMap['imageUrl']?.toString() ??
                                          postMap['image_url']?.toString(),
                                    );
                                    final isVideo = _isVideoPost(postMap, mediaUrl);
                                    if (mediaUrl == null) {
                                      return const SizedBox.shrink();
                                    }
                                    return Padding(
                                      padding: const EdgeInsets.only(bottom: 12),
                                      child: ClipRRect(
                                        borderRadius: BorderRadius.circular(12),
                                        child: isVideo
                                            ? Container(
                                                height: 180,
                                                width: double.infinity,
                                                color: const Color(0xFF0A0B0E),
                                                child: Stack(
                                                  alignment: Alignment.center,
                                                  children: [
                                                    Image.network(
                                                      mediaUrl,
                                                      width: double.infinity,
                                                      height: 180,
                                                      fit: BoxFit.cover,
                                                      errorBuilder: (_, __, ___) =>
                                                          const SizedBox.shrink(),
                                                    ),
                                                    Container(
                                                      padding: const EdgeInsets.symmetric(
                                                        horizontal: 12,
                                                        vertical: 6,
                                                      ),
                                                      decoration: BoxDecoration(
                                                        color: Colors.black.withOpacity(0.72),
                                                        borderRadius: BorderRadius.circular(20),
                                                      ),
                                                      child: const Row(
                                                        mainAxisSize: MainAxisSize.min,
                                                        children: [
                                                          Icon(
                                                            Icons.play_circle_outline,
                                                            color: Colors.white,
                                                            size: 18,
                                                          ),
                                                          SizedBox(width: 6),
                                                          Text(
                                                            'Video',
                                                            style: TextStyle(
                                                              color: Colors.white,
                                                              fontSize: 12,
                                                              fontWeight: FontWeight.w600,
                                                            ),
                                                          ),
                                                        ],
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                              )
                                            : Image.network(
                                                mediaUrl,
                                                width: double.infinity,
                                                height: 200,
                                                fit: BoxFit.cover,
                                                errorBuilder: (_, __, ___) => Container(
                                                  height: 120,
                                                  color: const Color(0xFF1E222B),
                                                  alignment: Alignment.center,
                                                  child: const Icon(
                                                    Icons.image_not_supported_outlined,
                                                    color: Colors.white38,
                                                  ),
                                                ),
                                              ),
                                      ),
                                    );
                                  },
                                ),
                                if ((postMap['title'] ?? '').toString().trim().isNotEmpty)
                                  Text(
                                    postMap['title'].toString(),
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 15,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                if ((postMap['content'] ?? '').toString().trim().isNotEmpty) ...[
                                  const SizedBox(height: 6),
                                  Text(
                                    postMap['content'].toString(),
                                    maxLines: 4,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      color: Colors.white70,
                                      fontSize: 13.5,
                                      height: 1.4,
                                    ),
                                  ),
                                ],
                                if (postMap['createdAt'] != null) ...[
                                  const SizedBox(height: 8),
                                  Text(
                                    'Posted ${_formatDate(postMap['createdAt'])}',
                                    style: const TextStyle(color: Colors.white38, fontSize: 11.5),
                                  ),
                                ],
                                const SizedBox(height: 14),
                                Row(
                                  children: [
                                    Expanded(
                                      child: OutlinedButton.icon(
                                        style: OutlinedButton.styleFrom(
                                          foregroundColor: Colors.white,
                                          side: const BorderSide(color: Color(0xFF343A48)),
                                          padding: const EdgeInsets.symmetric(vertical: 11),
                                          shape: RoundedRectangleBorder(
                                            borderRadius: BorderRadius.circular(10),
                                          ),
                                        ),
                                        onPressed: () =>
                                            _openFullPostViewer(postMap, postCanDelete, postId),
                                        icon: const Icon(Icons.visibility_outlined, size: 17),
                                        label: const Text('View Post', style: TextStyle(fontSize: 13)),
                                      ),
                                    ),
                                    if (postCanDelete) ...[
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: ElevatedButton.icon(
                                          style: ElevatedButton.styleFrom(
                                            backgroundColor: const Color(0xFFFE2C55),
                                            foregroundColor: Colors.white,
                                            padding: const EdgeInsets.symmetric(vertical: 11),
                                            shape: RoundedRectangleBorder(
                                              borderRadius: BorderRadius.circular(10),
                                            ),
                                          ),
                                          onPressed: _isRemoving
                                              ? null
                                              : () => _confirmAndDeletePost(postId),
                                          icon: _isRemoving
                                              ? const SizedBox(
                                                  width: 15,
                                                  height: 15,
                                                  child: CircularProgressIndicator(
                                                    strokeWidth: 2,
                                                    color: Colors.white,
                                                  ),
                                                )
                                              : const Icon(Icons.delete_outline, size: 17),
                                          label: Text(
                                            _isRemoving ? 'Removing...' : 'Remove Post',
                                            style: const TextStyle(
                                              fontSize: 13,
                                              fontWeight: FontWeight.bold,
                                            ),
                                          ),
                                        ),
                                      ),
                                    ],
                                  ],
                                ),
                              ],
                            ),
                          ),

                        const SizedBox(height: 14),

                        // 5. Appeal Status Card (when an appeal has already been submitted)
                        if (appealMap != null) ...[
                          _buildAppealStatusCard(appealMap),
                          const SizedBox(height: 14),
                        ],

                        // 6. Two-Action Warning Workflow (Remove Post vs Submit an Appeal)
                        if (postCanDelete || canAppeal)
                          Container(
                            padding: const EdgeInsets.all(16),
                            decoration: BoxDecoration(
                              color: const Color(0xFF14171E),
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(color: const Color(0xFF262A34)),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Text(
                                  'Take Action',
                                  style: TextStyle(
                                    color: Colors.white,
                                    fontSize: 14,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                const Text(
                                  'Choose whether to remove the reported post or submit an appeal if you believe this warning was a mistake.',
                                  style: TextStyle(
                                    color: Colors.white60,
                                    fontSize: 12.5,
                                    height: 1.35,
                                  ),
                                ),
                                const SizedBox(height: 14),
                                if (postCanDelete)
                                  SizedBox(
                                    width: double.infinity,
                                    child: ElevatedButton.icon(
                                      style: ElevatedButton.styleFrom(
                                        backgroundColor: const Color(0xFFFE2C55),
                                        foregroundColor: Colors.white,
                                        padding: const EdgeInsets.symmetric(vertical: 12.5),
                                        shape: RoundedRectangleBorder(
                                          borderRadius: BorderRadius.circular(11),
                                        ),
                                      ),
                                      onPressed: _isRemoving
                                          ? null
                                          : () => _confirmAndDeletePost(postId),
                                      icon: const Icon(Icons.delete_outline, size: 18),
                                      label: Text(
                                        _isRemoving ? 'Removing Post...' : 'Remove Post',
                                        style: const TextStyle(
                                          fontSize: 13.5,
                                          fontWeight: FontWeight.bold,
                                        ),
                                      ),
                                    ),
                                  ),
                                if (postCanDelete && canAppeal) const SizedBox(height: 10),
                                if (canAppeal)
                                  SizedBox(
                                    width: double.infinity,
                                    child: OutlinedButton.icon(
                                      style: OutlinedButton.styleFrom(
                                        foregroundColor: const Color(0xFF818CF8),
                                        side: const BorderSide(color: Color(0xFF4F46E5)),
                                        padding: const EdgeInsets.symmetric(vertical: 12.5),
                                        shape: RoundedRectangleBorder(
                                          borderRadius: BorderRadius.circular(11),
                                        ),
                                      ),
                                      onPressed: () => _openSubmitAppealModal(
                                        warningId: warningId,
                                        categoryLabel: categoryLabel,
                                        warningReason: reason,
                                        reviewDate: reviewDate,
                                        postMap: postMap,
                                      ),
                                      icon: const Icon(Icons.gavel_outlined, size: 18),
                                      label: Text(
                                        appealMap != null ? 'Resubmit Appeal' : 'Submit an Appeal',
                                        style: const TextStyle(
                                          fontSize: 13.5,
                                          fontWeight: FontWeight.bold,
                                        ),
                                      ),
                                    ),
                                  ),
                              ],
                            ),
                          ),

                        const SizedBox(height: 16),

                        // 7. Link to Account Status & Appeals
                        SizedBox(
                          width: double.infinity,
                          child: OutlinedButton(
                            style: OutlinedButton.styleFrom(
                              foregroundColor: Colors.white70,
                              side: const BorderSide(color: Color(0xFF262A34)),
                              padding: const EdgeInsets.symmetric(vertical: 13),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12),
                              ),
                            ),
                            onPressed: () {
                              Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (_) => const AccountStatusScreen(),
                                ),
                              ).then((_) => _loadWarningDetail());
                            },
                            child: const Text(
                              'View Account Status & Community Guidelines',
                              style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
      ),
    );
  }

  Widget _buildAppealStatusCard(Map<String, dynamic> appeal) {
    final status = (appeal['status'] ?? 'PENDING').toString().toUpperCase();
    final reason = appeal['reason']?.toString() ?? '';
    final decisionReason = appeal['decisionReason']?.toString() ?? '';
    final submittedAt = _formatDate(appeal['createdAt']);

    final Color badgeColor;
    final String statusLabel;
    if (status == 'APPROVED') {
      badgeColor = const Color(0xFF10B981);
      statusLabel = 'Approved — Warning Removed';
    } else if (status == 'REJECTED') {
      badgeColor = const Color(0xFFEF4444);
      statusLabel = 'Warning Upheld';
    } else {
      badgeColor = const Color(0xFFF59E0B);
      statusLabel = 'Appeal Pending Review';
    }

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFF14171E),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: badgeColor.withOpacity(0.4)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text(
                'Your Appeal',
                style: TextStyle(
                  color: Colors.white,
                  fontSize: 14,
                  fontWeight: FontWeight.bold,
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: badgeColor.withOpacity(0.14),
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Text(
                  statusLabel,
                  style: TextStyle(
                    color: badgeColor,
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            reason,
            style: const TextStyle(color: Colors.white70, fontSize: 13, height: 1.4),
          ),
          const SizedBox(height: 6),
          Text(
            'Submitted $submittedAt',
            style: const TextStyle(color: Colors.white38, fontSize: 11),
          ),
          if (decisionReason.isNotEmpty) ...[
            const SizedBox(height: 10),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: const Color(0xFF1E222B),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Moderator Decision',
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 11.5,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    decisionReason,
                    style: const TextStyle(color: Colors.white70, fontSize: 12.5, height: 1.35),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  Future<void> _openSubmitAppealModal({
    required String warningId,
    required String categoryLabel,
    required String warningReason,
    required String reviewDate,
    Map<String, dynamic>? postMap,
  }) async {
    final reasonCtrl = TextEditingController();
    final detailsCtrl = TextEditingController();
    bool submitting = false;

    final postTitle = postMap?['title']?.toString().trim() ?? '';
    final postContent = postMap?['content']?.toString().trim() ?? '';
    final postSummary = postTitle.isNotEmpty
        ? postTitle
        : (postContent.isNotEmpty ? postContent : 'Reported post');

    await showModalBottomSheet<void>(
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
            top: 14,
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
                const Text(
                  'Submit an Appeal',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(height: 4),
                const Text(
                  'Explain why you believe this Community Guidelines warning was incorrect.',
                  style: TextStyle(color: Colors.white60, fontSize: 12.5),
                ),
                const SizedBox(height: 12),

                // Reference to original post & moderation decision
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: const Color(0xFF1E222B),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: const Color(0xFF2B303D)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Referenced Warning: $categoryLabel',
                        style: const TextStyle(
                          color: Color(0xFFFF6B81),
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      if (warningReason.isNotEmpty) ...[
                        const SizedBox(height: 4),
                        Text(
                          warningReason,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(color: Colors.white70, fontSize: 12),
                        ),
                      ],
                      if (postMap != null) ...[
                        const SizedBox(height: 6),
                        Text(
                          'Post: $postSummary',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(color: Colors.white54, fontSize: 11.5),
                        ),
                      ],
                      const SizedBox(height: 4),
                      Text(
                        'Reviewed $reviewDate',
                        style: const TextStyle(color: Colors.white38, fontSize: 11),
                      ),
                    ],
                  ),
                ),

                const SizedBox(height: 14),
                TextField(
                  controller: reasonCtrl,
                  maxLines: 3,
                  style: const TextStyle(color: Colors.white, fontSize: 13.5),
                  decoration: InputDecoration(
                    labelText: 'Appeal Explanation (min 10 characters) *',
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
                const SizedBox(height: 16),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF4F46E5),
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 13),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11)),
                  ),
                  onPressed: submitting
                      ? null
                      : () async {
                          if (reasonCtrl.text.trim().length < 10) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(
                                content: Text('Please enter at least 10 characters explaining your appeal.'),
                              ),
                            );
                            return;
                          }
                          setModalState(() => submitting = true);
                          try {
                            await ApiClient.instance.submitAppeal(
                              targetType: 'WARNING',
                              targetId: warningId,
                              reason: reasonCtrl.text.trim(),
                              details: detailsCtrl.text.trim().isNotEmpty
                                  ? detailsCtrl.text.trim()
                                  : (postMap != null
                                      ? 'Referenced post: $postSummary'
                                      : null),
                            );
                            if (ctx.mounted) Navigator.pop(ctx);
                            if (mounted) {
                              setState(() => _hasMutated = true);
                              await _loadWarningDetail();
                              if (mounted) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    content: Text('Appeal submitted for moderation review.'),
                                    backgroundColor: Color(0xFF10B981),
                                  ),
                                );
                              }
                            }
                          } catch (e) {
                            setModalState(() => submitting = false);
                            if (mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text('Failed to submit appeal: $e'),
                                  backgroundColor: const Color(0xFFEF4444),
                                ),
                              );
                            }
                          }
                        },
                  child: Text(
                    submitting ? 'Submitting...' : 'Submit Appeal',
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
