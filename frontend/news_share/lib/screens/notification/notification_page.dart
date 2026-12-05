/* NotificationPage displays the user's notifications with pull-to-refresh,
   immediate read/unread state updates, and type-driven navigation to warnings,
   account status, reports, posts, comments/mentions, profiles, and direct chats. */
import 'package:flutter/material.dart';

import '../home/top_app_bar.dart';
import '../home/bottom_nav.dart';
import '../home/home_page.dart';
import '../post/post_page.dart';
import '../post/post_detail_screen.dart';
import '../profile/profile_page.dart';
import '../moderation/account_status_screen.dart';
import '../moderation/warning_details_screen.dart';
import '../activity/activity_page.dart';
import '../messages/chat_screen.dart';
import '../messages/conversations_list_screen.dart';
import 'notification.dart';
import '../users/user_list.dart';
import '../auth/login.dart';
import '../../services/api_client.dart';

class NotificationPage extends StatefulWidget {
  const NotificationPage({super.key});

  @override
  State<NotificationPage> createState() => _NotificationPageState();
}

class _NotificationPageState extends State<NotificationPage> {
  final int _currentIndex = 3; // notifications tab
  List<NotificationData> _items = [];
  bool _isLoading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadNotifications();
  }

  Future<void> _loadNotifications({bool silent = false}) async {
    if (!ApiClient.instance.isAuthenticated) {
      if (mounted) {
        setState(() {
          _items = [];
          _isLoading = false;
          _error = null;
        });
      }
      return;
    }

    if (!silent && mounted) {
      setState(() {
        _isLoading = true;
        _error = null;
      });
    }

    try {
      final list = await NotificationData.readNotifications();
      if (mounted) {
        setState(() {
          _items = list;
          _isLoading = false;
          _error = null;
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

  void _onNavTap(int i) {
    if (i == _currentIndex) return;
    switch (i) {
      case 0:
        Navigator.pushReplacement(
          context,
          MaterialPageRoute(builder: (_) => const HomePage()),
        );
        break;
      case 1:
        Navigator.pushReplacement(
          context,
          MaterialPageRoute(builder: (_) => const UserListPage()),
        );
        break;
      case 2:
        Navigator.pushReplacement(
          context,
          MaterialPageRoute(builder: (_) => const PostPage()),
        );
        break;
      case 3:
        return;
      case 4:
        Navigator.pushReplacement(
          context,
          MaterialPageRoute(builder: (_) => const ProfilePage()),
        );
        break;
    }
  }

  void _showUnavailableNotice(String text) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(text),
        backgroundColor: const Color(0xFF1E2433),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  Future<void> _markItemRead(NotificationData item) async {
    if (item.isRead) return;

    final idx = _items.indexWhere((e) => e.id == item.id);
    if (idx != -1 && mounted) {
      setState(() {
        _items[idx] = _items[idx].copyWith(isRead: true);
      });
    }

    try {
      await ApiClient.instance.markNotificationRead(item.id);
    } catch (_) {
      // Revert only if needed; silent keeps UX smooth if server already synced
    }
  }

  Future<void> _openDirectMessage(NotificationData n) async {
    final actorId = n.actorId;
    if (actorId == null || actorId.isEmpty) {
      if (!mounted) return;
      Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => const ConversationsListScreen()),
      );
      return;
    }

    try {
      final conv = await ApiClient.instance.getOrCreateConversation(actorId);
      final convId = conv['id']?.toString();
      if (!mounted) return;

      if (convId != null && convId.isNotEmpty) {
        final recipientProfile = <String, dynamic>{
          'id': actorId,
          'username': n.actorUsername ?? 'user',
          'fullName': n.actorFullName ?? n.actorUsername ?? 'User',
          'avatarUrl': n.avatar.isNotEmpty ? n.avatar : null,
        };
        Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => ChatScreen(
              conversationId: convId,
              recipientProfile: recipientProfile,
            ),
          ),
        );
      } else {
        Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => const ConversationsListScreen()),
        );
      }
    } catch (_) {
      if (!mounted) return;
      Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => const ConversationsListScreen()),
      );
    }
  }

  Future<void> _handleNotificationTap(NotificationData n) async {
    await _markItemRead(n);
    if (!mounted) return;

    final normalizedType = (n.type ?? '').trim().toLowerCase();

    // 1. Direct warnings -> Dedicated Warning Details Page (preserved working behavior)
    if (normalizedType == 'admin_warning' || normalizedType == 'warning') {
      final changed = await Navigator.push<bool>(
        context,
        MaterialPageRoute(
          builder: (_) => WarningDetailsScreen(
            postId: n.postId,
            notificationMessage: n.message,
          ),
        ),
      );
      if (changed == true && mounted) {
        _loadNotifications(silent: true);
      }
      return;
    }

    // 2. Account / Enforcement status notifications
    if (normalizedType == 'strike_issued' ||
        normalizedType == 'feature_restricted' ||
        normalizedType == 'appeal_submitted' ||
        normalizedType == 'appeal_approved' ||
        normalizedType == 'appeal_rejected' ||
        normalizedType == 'violation_reversed' ||
        normalizedType == 'post_removed' ||
        normalizedType.startsWith('account_')) {
      await Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => const AccountStatusScreen()),
      );
      return;
    }

    // 3. Report status updates -> Personal Activity -> Reports tab
    if (normalizedType == 'report_update') {
      await Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => const ActivityPage(initialTabIndex: 1)),
      );
      return;
    }

    // 4. Follow notifications -> Follower profile
    if (normalizedType == 'follow') {
      if (n.actorId != null && n.actorId!.isNotEmpty) {
        await Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => ProfilePage(userId: n.actorId)),
        );
      } else {
        _showUnavailableNotice('This user profile is no longer available.');
      }
      return;
    }

    // 5. Comments, replies, and mentions -> Target post with comments opened
    if (normalizedType == 'comment' ||
        normalizedType == 'reply' ||
        normalizedType == 'mention' ||
        normalizedType == 'post_comment' ||
        normalizedType == 'comment_reply') {
      if (n.postId != null && n.postId!.isNotEmpty) {
        await Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => PostDetailScreen(
              postId: n.postId!,
              openComments: true,
            ),
          ),
        );
      } else if (n.actorId != null && n.actorId!.isNotEmpty) {
        await Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => ProfilePage(userId: n.actorId)),
        );
      } else {
        _showUnavailableNotice('This post or comment is no longer available.');
      }
      return;
    }

    // 6. Likes, new posts, and restored posts -> Target post detail screen
    if (normalizedType == 'like' ||
        normalizedType == 'post_like' ||
        normalizedType == 'new_post' ||
        normalizedType == 'post_restored') {
      if (n.postId != null && n.postId!.isNotEmpty) {
        await Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => PostDetailScreen(postId: n.postId!),
          ),
        );
      } else if (n.actorId != null && n.actorId!.isNotEmpty) {
        await Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => ProfilePage(userId: n.actorId)),
        );
      } else {
        _showUnavailableNotice('This post is no longer available.');
      }
      return;
    }

    // 7. Direct message notifications -> Conversation chat screen
    if (normalizedType == 'direct_message' ||
        normalizedType == 'message' ||
        normalizedType == 'new_message') {
      await _openDirectMessage(n);
      return;
    }

    // 8. Generic fallback driven by available notification targets
    if (n.postId != null && n.postId!.isNotEmpty) {
      await Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => PostDetailScreen(postId: n.postId!)),
      );
    } else if (n.actorId != null && n.actorId!.isNotEmpty) {
      await Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => ProfilePage(userId: n.actorId)),
      );
    } else {
      await Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => const ActivityPage()),
      );
    }
  }

  ({Color color, IconData icon}) _badgeMeta(String normalizedType) {
    if (normalizedType == 'admin_warning' ||
        normalizedType == 'warning' ||
        normalizedType == 'strike_issued') {
      return (color: const Color(0xFFFE2C55), icon: Icons.priority_high);
    }
    if (normalizedType == 'follow') {
      return (color: const Color(0xFF3797EF), icon: Icons.person_add);
    }
    if (normalizedType == 'like' || normalizedType == 'post_like') {
      return (color: const Color(0xFFEC4899), icon: Icons.favorite);
    }
    if (normalizedType == 'comment' ||
        normalizedType == 'reply' ||
        normalizedType == 'post_comment' ||
        normalizedType == 'comment_reply') {
      return (color: const Color(0xFF06B6D4), icon: Icons.chat_bubble);
    }
    if (normalizedType == 'mention') {
      return (color: const Color(0xFF8B5CF6), icon: Icons.alternate_email);
    }
    if (normalizedType == 'direct_message' ||
        normalizedType == 'message' ||
        normalizedType == 'new_message') {
      return (color: const Color(0xFF3B82F6), icon: Icons.mail_outline);
    }
    if (normalizedType == 'feature_restricted' ||
        normalizedType == 'appeal_submitted' ||
        normalizedType == 'appeal_approved' ||
        normalizedType == 'appeal_rejected' ||
        normalizedType == 'violation_reversed' ||
        normalizedType == 'post_removed' ||
        normalizedType == 'post_restored' ||
        normalizedType == 'report_update' ||
        normalizedType.startsWith('account_')) {
      return (color: const Color(0xFFF59E0B), icon: Icons.shield);
    }
    return (color: const Color(0xFF10B981), icon: Icons.article);
  }

  String _actionSuffix(NotificationData n, String normalizedType) {
    if (normalizedType == 'follow') return 'started following you';
    if (normalizedType == 'new_post') return 'published a new post';
    if (normalizedType == 'like' || normalizedType == 'post_like') {
      return 'liked your post';
    }
    final displayName = (n.actorFullName != null && n.actorFullName!.trim().isNotEmpty)
        ? '${n.actorFullName!.trim()} (@${n.actorUsername!.trim()})'
        : '@${n.actorUsername!.trim()}';
    var msg = n.message.trim();
    if (msg.startsWith(displayName)) {
      msg = msg.substring(displayName.length).trim();
    } else if (n.actorUsername != null && msg.startsWith('@${n.actorUsername!.trim()}')) {
      msg = msg.substring('@${n.actorUsername!.trim()}'.length).trim();
    }
    return msg.isNotEmpty ? msg : 'interacted with your content';
  }

  @override
  Widget build(BuildContext context) {
    final isAuthenticated = ApiClient.instance.isAuthenticated;

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: const InstagramTopNavBar(
        pageType: TopNavBarType.notifications,
        title: 'Notifications',
      ),
      body: Container(
        color: Colors.black,
        child: !isAuthenticated
            ? Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Icon(
                        Icons.notifications_off_outlined,
                        size: 72,
                        color: Colors.white38,
                      ),
                      const SizedBox(height: 16),
                      const Text(
                        'Sign in to view notifications',
                        style: TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.bold,
                          color: Colors.white,
                        ),
                        textAlign: TextAlign.center,
                      ),
                      const SizedBox(height: 8),
                      const Text(
                        'Notifications stay private to each account.',
                        style: TextStyle(color: Colors.white54),
                        textAlign: TextAlign.center,
                      ),
                      const SizedBox(height: 20),
                      ElevatedButton(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFF3797EF),
                        ),
                        onPressed: () {
                          Navigator.push(
                            context,
                            MaterialPageRoute(builder: (_) => const LoginPage()),
                          );
                        },
                        child: const Text('Log In', style: TextStyle(color: Colors.white)),
                      ),
                    ],
                  ),
                ),
              )
            : _isLoading
                ? const Center(
                    child: CircularProgressIndicator(color: Color(0xFF3797EF)),
                  )
                : _error != null && _items.isEmpty
                    ? Center(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              'Error: $_error',
                              style: const TextStyle(color: Colors.white70),
                            ),
                            const SizedBox(height: 12),
                            ElevatedButton(
                              onPressed: () => _loadNotifications(),
                              child: const Text('Retry'),
                            ),
                          ],
                        ),
                      )
                    : _items.isEmpty
                        ? RefreshIndicator(
                            color: const Color(0xFF3797EF),
                            backgroundColor: const Color(0xFF161920),
                            onRefresh: () => _loadNotifications(silent: true),
                            child: ListView(
                              children: const [
                                SizedBox(height: 220),
                                Center(
                                  child: Text(
                                    'No notifications yet',
                                    style: TextStyle(color: Colors.white54, fontSize: 14),
                                  ),
                                ),
                              ],
                            ),
                          )
                        : RefreshIndicator(
                            color: const Color(0xFF3797EF),
                            backgroundColor: const Color(0xFF161920),
                            onRefresh: () => _loadNotifications(silent: true),
                            child: ListView.builder(
                              itemCount: _items.length,
                              itemBuilder: (context, index) {
                                final n = _items[index];
                                final normalizedType = (n.type ?? '').trim().toLowerCase();
                                final isWarning = normalizedType == 'admin_warning' ||
                                    normalizedType == 'warning' ||
                                    normalizedType == 'strike_issued';
                                final badge = _badgeMeta(normalizedType);

                                return Padding(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 14,
                                    vertical: 5,
                                  ),
                                  child: Material(
                                    color: Colors.transparent,
                                    child: InkWell(
                                      borderRadius: BorderRadius.circular(12),
                                      onTap: () => _handleNotificationTap(n),
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 14,
                                          vertical: 12,
                                        ),
                                        decoration: BoxDecoration(
                                          color: n.isRead
                                              ? const Color(0xFF14171E)
                                              : const Color(0xFF1E2433),
                                          borderRadius: BorderRadius.circular(12),
                                          border: Border.all(
                                            color: isWarning && !n.isRead
                                                ? const Color(0xFFFE2C55).withOpacity(0.55)
                                                : n.isRead
                                                    ? const Color(0xFF262A34)
                                                    : const Color(0xFF3797EF).withOpacity(0.4),
                                            width: 1,
                                          ),
                                        ),
                                        child: Row(
                                          crossAxisAlignment: CrossAxisAlignment.center,
                                          children: [
                                            Stack(
                                              clipBehavior: Clip.none,
                                              children: [
                                                n.buildAvatar(context, size: 44),
                                                Positioned(
                                                  bottom: -2,
                                                  right: -2,
                                                  child: Container(
                                                    padding: const EdgeInsets.all(3),
                                                    decoration: BoxDecoration(
                                                      color: badge.color,
                                                      shape: BoxShape.circle,
                                                      border: Border.all(
                                                        color: Colors.black,
                                                        width: 1.5,
                                                      ),
                                                    ),
                                                    child: Icon(
                                                      badge.icon,
                                                      size: 11,
                                                      color: Colors.white,
                                                    ),
                                                  ),
                                                ),
                                              ],
                                            ),
                                            const SizedBox(width: 12),
                                            Expanded(
                                              child: Column(
                                                crossAxisAlignment: CrossAxisAlignment.start,
                                                children: [
                                                  RichText(
                                                    maxLines: 3,
                                                    overflow: TextOverflow.ellipsis,
                                                    text: TextSpan(
                                                      style: const TextStyle(
                                                        fontSize: 13,
                                                        color: Colors.white,
                                                      ),
                                                      children: [
                                                        if (isWarning) ...[
                                                          const TextSpan(
                                                            text: 'Account warning  ',
                                                            style: TextStyle(
                                                              fontWeight: FontWeight.bold,
                                                              color: Color(0xFFFE2C55),
                                                            ),
                                                          ),
                                                          TextSpan(
                                                            text: n.message.replaceFirst(
                                                              RegExp(r'^Account warning[^:]*:\s*'),
                                                              '',
                                                            ),
                                                            style: const TextStyle(
                                                              color: Colors.white70,
                                                            ),
                                                          ),
                                                        ] else if (normalizedType == 'direct_message' ||
                                                            normalizedType == 'message' ||
                                                            normalizedType == 'new_message') ...[
                                                          TextSpan(
                                                            text: n.message.isNotEmpty
                                                                ? n.message
                                                                : 'Sent you a message',
                                                            style: const TextStyle(
                                                              color: Colors.white,
                                                              fontWeight: FontWeight.w500,
                                                            ),
                                                          ),
                                                        ] else ...[
                                                          if (n.actorFullName != null &&
                                                              n.actorFullName!.trim().isNotEmpty)
                                                            TextSpan(
                                                              text: '${n.actorFullName!.trim()} ',
                                                              style: const TextStyle(
                                                                fontWeight: FontWeight.bold,
                                                                color: Colors.white,
                                                              ),
                                                            ),
                                                          if (n.actorUsername != null &&
                                                              n.actorUsername!.trim().isNotEmpty)
                                                            TextSpan(
                                                              text: '@${n.actorUsername!.trim()} ',
                                                              style: const TextStyle(
                                                                fontWeight: FontWeight.w600,
                                                                color: Color(0xFF38BDF8),
                                                              ),
                                                            ),
                                                          if (n.actorUsername != null &&
                                                              n.actorUsername!.trim().isNotEmpty)
                                                            TextSpan(
                                                              text: _actionSuffix(n, normalizedType),
                                                              style: const TextStyle(
                                                                color: Colors.white70,
                                                              ),
                                                            )
                                                          else
                                                            TextSpan(
                                                              text: n.message.isNotEmpty
                                                                  ? n.message
                                                                  : 'You have a new notification!',
                                                              style: const TextStyle(
                                                                fontWeight: FontWeight.w500,
                                                                color: Colors.white,
                                                              ),
                                                            ),
                                                        ],
                                                      ],
                                                    ),
                                                  ),
                                                  const SizedBox(height: 4),
                                                  Row(
                                                    children: [
                                                      const Icon(
                                                        Icons.access_time,
                                                        size: 12,
                                                        color: Colors.white38,
                                                      ),
                                                      const SizedBox(width: 4),
                                                      Text(
                                                        n.time,
                                                        style: const TextStyle(
                                                          fontSize: 11,
                                                          color: Colors.white38,
                                                          fontWeight: FontWeight.w500,
                                                        ),
                                                      ),
                                                      if (!n.isRead) ...[
                                                        const SizedBox(width: 8),
                                                        Container(
                                                          width: 6,
                                                          height: 6,
                                                          decoration: BoxDecoration(
                                                            color: isWarning
                                                                ? const Color(0xFFFE2C55)
                                                                : const Color(0xFF3797EF),
                                                            shape: BoxShape.circle,
                                                          ),
                                                        ),
                                                      ],
                                                    ],
                                                  ),
                                                ],
                                              ),
                                            ),
                                            const SizedBox(width: 8),
                                            const Icon(
                                              Icons.chevron_right,
                                              size: 18,
                                              color: Colors.white38,
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ),
                                );
                              },
                            ),
                          ),
      ),
      bottomNavigationBar: BottomNavBar(
        currentIndex: _currentIndex,
        onChanged: _onNavTap,
        isDark: true,
      ),
    );
  }
}
