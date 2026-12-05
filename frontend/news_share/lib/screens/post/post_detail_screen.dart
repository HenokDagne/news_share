import 'package:flutter/material.dart';
import '../../models/news_item.dart';
import '../../services/api_client.dart';
import '../home/news_card.dart';
import 'comments_sheet.dart';

class PostDetailScreen extends StatefulWidget {
  final String postId;
  final bool openComments;

  const PostDetailScreen({
    super.key,
    required this.postId,
    this.openComments = false,
  });

  @override
  State<PostDetailScreen> createState() => _PostDetailScreenState();
}

class _PostDetailScreenState extends State<PostDetailScreen> {
  bool _isLoading = true;
  String? _error;
  NewsItem? _item;
  bool _didAutoOpenComments = false;

  @override
  void initState() {
    super.initState();
    _loadPost();
  }

  Future<void> _loadPost() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });

    try {
      final json = await ApiClient.instance.getPostById(widget.postId);
      if (json.isEmpty || json['id'] == null) {
        if (mounted) {
          setState(() {
            _item = null;
            _error = 'This post may have been deleted or removed.';
            _isLoading = false;
          });
        }
        return;
      }

      final parsed = NewsItem.fromPostJson(json);
      if (mounted) {
        setState(() {
          _item = parsed;
          _isLoading = false;
        });

        if (widget.openComments && !_didAutoOpenComments) {
          _didAutoOpenComments = true;
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (!mounted) return;
            CommentsSheet.show(
              context,
              postId: widget.postId,
              initialCount: parsed.commentsCount,
            );
          });
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _item = null;
          _error = 'This post is no longer available.';
          _isLoading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      extendBodyBehindAppBar: true,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        leading: Padding(
          padding: const EdgeInsets.only(left: 8),
          child: CircleAvatar(
            backgroundColor: Colors.black.withOpacity(0.55),
            child: IconButton(
              icon: const Icon(Icons.arrow_back, color: Colors.white),
              onPressed: () => Navigator.pop(context),
            ),
          ),
        ),
      ),
      body: _isLoading
          ? const Center(
              child: CircularProgressIndicator(color: Color(0xFF3797EF)),
            )
          : _item != null
              ? NewsCard(
                  item: _item,
                  onDelete: () {
                    if (mounted) {
                      Navigator.pop(context, true);
                    }
                  },
                )
              : Center(
                  child: Padding(
                    padding: const EdgeInsets.all(28),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(
                          Icons.article_outlined,
                          size: 64,
                          color: Colors.white38,
                        ),
                        const SizedBox(height: 16),
                        const Text(
                          'Post Unavailable',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 19,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          _error ?? 'This post may have been deleted or removed.',
                          textAlign: TextAlign.center,
                          style: const TextStyle(color: Colors.white60, fontSize: 13.5),
                        ),
                        const SizedBox(height: 22),
                        ElevatedButton(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: const Color(0xFF3797EF),
                            foregroundColor: Colors.white,
                          ),
                          onPressed: () => Navigator.pop(context),
                          child: const Text('Go Back'),
                        ),
                      ],
                    ),
                  ),
                ),
    );
  }
}
