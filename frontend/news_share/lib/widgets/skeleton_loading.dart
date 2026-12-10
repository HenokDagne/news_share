import 'package:flutter/material.dart';

/// Animated shimmer wrapper that applies a smooth sweeping highlight
/// across any skeleton placeholder subtree. Supports both dark and light themes.
class Shimmer extends StatefulWidget {
  final Widget child;
  final Color baseColor;
  final Color highlightColor;

  const Shimmer({
    super.key,
    required this.child,
    this.baseColor = const Color(0xFF1C2029),
    this.highlightColor = const Color(0xFF2E3545),
  });

  const Shimmer.light({
    super.key,
    required this.child,
    this.baseColor = const Color(0xFFE2E8F0),
    this.highlightColor = const Color(0xFFF8FAFC),
  });

  @override
  State<Shimmer> createState() => _ShimmerState();
}

class _ShimmerState extends State<Shimmer> with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1400),
    )..repeat();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _controller,
      child: widget.child,
      builder: (context, child) {
        final slide = (_controller.value * 2.0) - 1.0;
        return ShaderMask(
          blendMode: BlendMode.srcATop,
          shaderCallback: (bounds) {
            return LinearGradient(
              begin: Alignment(-1.0 + slide, -0.3),
              end: Alignment(1.0 + slide, 0.3),
              colors: [
                widget.baseColor,
                widget.highlightColor,
                widget.baseColor,
              ],
              stops: const [0.1, 0.5, 0.9],
            ).createShader(bounds);
          },
          child: child,
        );
      },
    );
  }
}

class SkeletonBox extends StatelessWidget {
  final double? width;
  final double height;
  final double borderRadius;
  final Color color;

  const SkeletonBox({
    super.key,
    this.width,
    required this.height,
    this.borderRadius = 8,
    this.color = const Color(0xFF1C2029),
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: width,
      height: height,
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(borderRadius),
      ),
    );
  }
}

class SkeletonCircle extends StatelessWidget {
  final double size;
  final Color color;

  const SkeletonCircle({
    super.key,
    required this.size,
    this.color = const Color(0xFF1C2029),
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: color,
        shape: BoxShape.circle,
      ),
    );
  }
}

/// 1. Home Page & PostDetailScreen: Matches full-screen vertical NewsCard layout
///    including media background, top-right search button, right-side interaction
///    rail (avatar + badge, like, comment, save, share, more), and bottom-left overlay.
class HomeFeedSkeleton extends StatelessWidget {
  const HomeFeedSkeleton({super.key});

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [
            Color(0xFF0E121A),
            Color(0xFF121824),
            Color(0xFF090B10),
          ],
        ),
      ),
      child: Shimmer(
        baseColor: const Color(0xFF232936),
        highlightColor: const Color(0xFF3A4358),
        child: Stack(
          fit: StackFit.expand,
          children: [
            // Subtle centered media placeholder icon
            Center(
              child: Icon(
                Icons.image_outlined,
                size: 56,
                color: Colors.white.withValues(alpha: 0.08),
              ),
            ),

            // Top-right circular search button (matches NewsCard top: 18, right: 18)
            const Positioned(
              top: 18,
              right: 18,
              child: SafeArea(
                bottom: false,
                child: SkeletonCircle(size: 40, color: Color(0xFF232936)),
              ),
            ),

            // Right-side vertical interaction rail (avatar + like + comment + save + share + more)
            Positioned(
              right: 12,
              bottom: 30,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Stack(
                    clipBehavior: Clip.none,
                    alignment: Alignment.bottomCenter,
                    children: const [
                      SkeletonCircle(size: 48, color: Color(0xFF232936)),
                      Positioned(
                        bottom: -6,
                        child: SkeletonCircle(size: 18, color: Color(0xFF333B4D)),
                      ),
                    ],
                  ),
                  const SizedBox(height: 18),
                  const SkeletonCircle(size: 30, color: Color(0xFF232936)),
                  const SizedBox(height: 5),
                  const SkeletonBox(width: 24, height: 10, borderRadius: 4, color: Color(0xFF232936)),
                  const SizedBox(height: 16),
                  const SkeletonCircle(size: 30, color: Color(0xFF232936)),
                  const SizedBox(height: 5),
                  const SkeletonBox(width: 24, height: 10, borderRadius: 4, color: Color(0xFF232936)),
                  const SizedBox(height: 16),
                  const SkeletonCircle(size: 30, color: Color(0xFF232936)),
                  const SizedBox(height: 5),
                  const SkeletonBox(width: 28, height: 10, borderRadius: 4, color: Color(0xFF232936)),
                  const SizedBox(height: 16),
                  const SkeletonCircle(size: 30, color: Color(0xFF232936)),
                  const SizedBox(height: 5),
                  const SkeletonBox(width: 24, height: 10, borderRadius: 4, color: Color(0xFF232936)),
                  const SizedBox(height: 16),
                  const SkeletonCircle(size: 26, color: Color(0xFF232936)),
                ],
              ),
            ),

            // Bottom-left overlay: publisher pill + time, headline, subtitle + "See more", category tag
            Positioned(
              left: 16,
              right: 88,
              bottom: 24,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    children: const [
                      SkeletonBox(width: 112, height: 26, borderRadius: 20, color: Color(0xFF232936)),
                      SizedBox(width: 8),
                      SkeletonBox(width: 58, height: 12, borderRadius: 4, color: Color(0xFF232936)),
                    ],
                  ),
                  const SizedBox(height: 10),
                  const SkeletonBox(width: double.infinity, height: 20, borderRadius: 6, color: Color(0xFF232936)),
                  const SizedBox(height: 7),
                  const SkeletonBox(width: 210, height: 20, borderRadius: 6, color: Color(0xFF232936)),
                  const SizedBox(height: 8),
                  const SkeletonBox(width: double.infinity, height: 13, borderRadius: 4, color: Color(0xFF232936)),
                  const SizedBox(height: 5),
                  const SkeletonBox(width: 180, height: 13, borderRadius: 4, color: Color(0xFF232936)),
                  const SizedBox(height: 5),
                  const SkeletonBox(width: 56, height: 11, borderRadius: 4, color: Color(0xFF232936)),
                  const SizedBox(height: 12),
                  const SkeletonBox(width: 88, height: 24, borderRadius: 12, color: Color(0xFF232936)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 2. Explore Page: Horizontal scrollable user stories tray skeleton matching _buildStoriesTray().
class StoriesTraySkeleton extends StatelessWidget {
  final int itemCount;
  final bool isLight;

  const StoriesTraySkeleton({
    super.key,
    this.itemCount = 10,
    this.isLight = false,
  });

  @override
  Widget build(BuildContext context) {
    final borderColor = isLight ? const Color(0xFFE2E8F0) : const Color(0xFF1E222B);
    final ringColor = isLight ? const Color(0xFFCBD5E1) : const Color(0xFF2B313F);
    final fillColor = isLight ? const Color(0xFFE2E8F0) : const Color(0xFF1C2029);
    final badgeBorderColor = isLight ? Colors.white : Colors.black;

    final list = ListView.builder(
      scrollDirection: Axis.horizontal,
      physics: const BouncingScrollPhysics(),
      padding: const EdgeInsets.symmetric(horizontal: 10),
      itemCount: itemCount,
      itemBuilder: (context, index) {
        final isYourStory = index == 0;
        return Padding(
          padding: const EdgeInsets.symmetric(horizontal: 6),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Stack(
                children: [
                  Container(
                    width: 62,
                    height: 62,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      border: Border.all(
                        color: ringColor,
                        width: isYourStory ? 1.5 : 2.5,
                      ),
                    ),
                    padding: const EdgeInsets.all(2.5),
                    child: SkeletonCircle(size: 52, color: fillColor),
                  ),
                  if (isYourStory)
                    Positioned(
                      bottom: 0,
                      right: 0,
                      child: Container(
                        padding: const EdgeInsets.all(2),
                        decoration: BoxDecoration(
                          color: badgeBorderColor,
                          shape: BoxShape.circle,
                        ),
                        child: SkeletonCircle(size: 18, color: ringColor),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 5),
              SkeletonBox(
                width: isYourStory ? 54 : 58,
                height: 11,
                borderRadius: 4,
                color: fillColor,
              ),
            ],
          ),
        );
      },
    );

    return Container(
      height: 104,
      padding: const EdgeInsets.symmetric(vertical: 6),
      decoration: BoxDecoration(
        border: Border(
          bottom: BorderSide(color: borderColor, width: 0.8),
        ),
      ),
      child: isLight ? Shimmer.light(child: list) : Shimmer(child: list),
    );
  }
}

/// 2a. Explore / Search Page: 3-column 1:1 media grid sliver with view-count badge placeholders.
class ExploreGridSkeleton extends StatelessWidget {
  final int itemCount;

  const ExploreGridSkeleton({super.key, this.itemCount = 15});

  @override
  Widget build(BuildContext context) {
    return SliverGrid(
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 3,
        crossAxisSpacing: 2,
        mainAxisSpacing: 2,
        childAspectRatio: 1.0,
      ),
      delegate: SliverChildBuilderDelegate(
        (context, index) => Container(
          color: const Color(0xFF141820),
          child: Shimmer(
            baseColor: const Color(0xFF232936),
            highlightColor: const Color(0xFF3A4358),
            child: Stack(
              fit: StackFit.expand,
              children: const [
                Positioned(
                  bottom: 6,
                  left: 6,
                  child: SkeletonBox(
                    width: 38,
                    height: 11,
                    borderRadius: 4,
                    color: Color(0xFF232936),
                  ),
                ),
              ],
            ),
          ),
        ),
        childCount: itemCount,
      ),
    );
  }
}

/// 2b. User search & Followers/Following list skeleton (matches horizontal: 16, vertical: 9, 48px avatar).
class UserListSkeleton extends StatelessWidget {
  final int itemCount;

  const UserListSkeleton({super.key, this.itemCount = 8});

  @override
  Widget build(BuildContext context) {
    return Shimmer(
      child: ListView.builder(
        physics: const NeverScrollableScrollPhysics(),
        padding: const EdgeInsets.symmetric(vertical: 8),
        itemCount: itemCount,
        itemBuilder: (context, index) {
          return Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 9),
            child: Row(
              children: [
                const SkeletonCircle(size: 48),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: const [
                      SkeletonBox(width: 135, height: 14, borderRadius: 4),
                      SizedBox(height: 5),
                      SkeletonBox(width: 96, height: 12, borderRadius: 4),
                    ],
                  ),
                ),
                const SizedBox(width: 12),
                const SkeletonBox(width: 82, height: 32, borderRadius: 8),
              ],
            ),
          );
        },
      ),
    );
  }
}

/// 8. Privacy & Safety Page: Light-mode grouped settings cards matching PrivacyAndSafetyScreen.
class PrivacySettingsSkeleton extends StatelessWidget {
  final bool isLight;

  const PrivacySettingsSkeleton({super.key, this.isLight = true});

  @override
  Widget build(BuildContext context) {
    final base = isLight ? const Color(0xFFE2E8F0) : const Color(0xFF1C2029);
    final cardBg = isLight ? Colors.white : const Color(0xFF141821);
    final border = isLight ? const Color(0xFFEBECEF) : const Color(0xFF232936);

    final list = ListView(
      physics: const NeverScrollableScrollPhysics(),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      children: [
        // Section 1: Discoverability
        Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 8),
          child: SkeletonBox(width: 100, height: 12, borderRadius: 4, color: base),
        ),
        _buildCard(cardBg, border, [
          _buildSwitchRow(base, border, withDescription: true),
          _buildSwitchRow(base, border, withDescription: true),
          _buildNavRow(base, border, withIcon: false),
          _buildNavRow(base, border, withIcon: false, isLast: true),
        ]),
        const SizedBox(height: 24),

        // Section 2: Audience Controls & Blocked
        Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 8),
          child: SkeletonBox(width: 130, height: 12, borderRadius: 4, color: base),
        ),
        _buildCard(cardBg, border, [
          _buildNavRow(base, border, withIcon: true),
          _buildNavRow(base, border, withIcon: true),
          _buildNavRow(base, border, withIcon: true, isLast: true),
        ]),
        const SizedBox(height: 24),

        // Section 3: Account Security
        Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 8),
          child: SkeletonBox(width: 116, height: 12, borderRadius: 4, color: base),
        ),
        _buildCard(cardBg, border, [
          _buildNavRow(base, border, withIcon: true),
          _buildSwitchRow(base, border, withDescription: true, isLast: true),
        ]),
      ],
    );

    return isLight ? Shimmer.light(child: list) : Shimmer(child: list);
  }

  Widget _buildCard(Color cardBg, Color border, List<Widget> children) {
    return Container(
      decoration: BoxDecoration(
        color: cardBg,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: border, width: 1),
      ),
      child: Column(children: children),
    );
  }

  Widget _buildSwitchRow(
    Color color,
    Color border, {
    bool withDescription = false,
    bool isLast = false,
  }) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    SkeletonBox(width: 145, height: 14, borderRadius: 4, color: color),
                    if (withDescription) ...[
                      const SizedBox(height: 8),
                      SkeletonBox(width: double.infinity, height: 11, borderRadius: 4, color: color),
                      const SizedBox(height: 5),
                      SkeletonBox(width: 190, height: 11, borderRadius: 4, color: color),
                    ],
                  ],
                ),
              ),
              const SizedBox(width: 14),
              SkeletonBox(width: 44, height: 24, borderRadius: 12, color: color),
            ],
          ),
        ),
        if (!isLast) Divider(height: 1, color: border),
      ],
    );
  }

  Widget _buildNavRow(
    Color color,
    Color border, {
    bool withIcon = false,
    bool isLast = false,
  }) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
          child: Row(
            children: [
              if (withIcon) ...[
                SkeletonCircle(size: 22, color: color),
                const SizedBox(width: 12),
              ],
              Expanded(
                child: SkeletonBox(width: 165, height: 14, borderRadius: 4, color: color),
              ),
              const SizedBox(width: 12),
              SkeletonCircle(size: 16, color: color),
            ],
          ),
        ),
        if (!isLast) Divider(height: 1, color: border),
      ],
    );
  }
}

/// 9. Security Checkup Sheet Skeleton: Matches _showSecurityCheckupSheet().
class SecurityCheckupSkeleton extends StatelessWidget {
  const SecurityCheckupSkeleton({super.key});

  @override
  Widget build(BuildContext context) {
    const lightBase = Color(0xFFE2E8F0);
    return Shimmer.light(
      child: ListView(
        physics: const NeverScrollableScrollPhysics(),
        padding: const EdgeInsets.all(20),
        children: [
          Center(
            child: SkeletonBox(width: 40, height: 4, borderRadius: 2, color: lightBase),
          ),
          const SizedBox(height: 20),
          Row(
            children: [
              SkeletonCircle(size: 48, color: lightBase),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: const [
                    SkeletonBox(width: 145, height: 18, borderRadius: 4, color: lightBase),
                    SizedBox(height: 6),
                    SkeletonBox(width: 210, height: 12, borderRadius: 4, color: lightBase),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 24),
          ...List.generate(
            4,
            (_) => Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: const Color(0xFFEBECEF)),
              ),
              child: Row(
                children: [
                  SkeletonCircle(size: 24, color: lightBase),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: const [
                        SkeletonBox(width: 150, height: 14, borderRadius: 4, color: lightBase),
                        SizedBox(height: 6),
                        SkeletonBox(width: 200, height: 11, borderRadius: 4, color: lightBase),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// 10. Blocked Account Search Dialog Skeleton: Matches _showBlockSearchDialog().
class BlockedUserSearchSkeleton extends StatelessWidget {
  const BlockedUserSearchSkeleton({super.key});

  @override
  Widget build(BuildContext context) {
    const lightBase = Color(0xFFE2E8F0);
    return SizedBox(
      height: 180,
      child: Shimmer.light(
        child: ListView.builder(
          physics: const NeverScrollableScrollPhysics(),
          itemCount: 3,
          itemBuilder: (context, index) {
            return Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              child: Row(
                children: [
                  const Expanded(
                    child: SkeletonBox(width: 120, height: 14, borderRadius: 4, color: lightBase),
                  ),
                  const SizedBox(width: 12),
                  SkeletonBox(width: 60, height: 30, borderRadius: 8, color: lightBase),
                ],
              ),
            );
          },
        ),
      ),
    );
  }
}

/// 3a. Create Post Page: Top media preview area skeleton.
class GalleryPreviewSkeleton extends StatelessWidget {
  const GalleryPreviewSkeleton({super.key});

  @override
  Widget build(BuildContext context) {
    return const Shimmer(
      child: SizedBox.expand(
        child: SkeletonBox(height: double.infinity, borderRadius: 0),
      ),
    );
  }
}

/// 3b. Create Post Page: 4-column device gallery grid skeleton (matches crossAxisCount: 4, spacing: 1.5).
class GalleryGridSkeleton extends StatelessWidget {
  final int itemCount;

  const GalleryGridSkeleton({super.key, this.itemCount = 24});

  @override
  Widget build(BuildContext context) {
    return Container(
      color: Colors.black,
      child: Shimmer(
        child: GridView.builder(
          physics: const NeverScrollableScrollPhysics(),
          padding: const EdgeInsets.only(bottom: 12),
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 4,
            crossAxisSpacing: 1.5,
            mainAxisSpacing: 1.5,
          ),
          itemCount: itemCount,
          itemBuilder: (context, index) => const SkeletonBox(
            height: double.infinity,
            borderRadius: 0,
          ),
        ),
      ),
    );
  }
}

/// 4. Notification & Activity Page: Rounded notification card rows matching NotificationPage.
class NotificationListSkeleton extends StatelessWidget {
  final int itemCount;
  final bool isLight;

  const NotificationListSkeleton({
    super.key,
    this.itemCount = 8,
    this.isLight = false,
  });

  @override
  Widget build(BuildContext context) {
    final cardColor = isLight ? const Color(0xFFF8FAFC) : const Color(0xFF14171E);
    final borderColor = isLight ? const Color(0xFFE2E8F0) : const Color(0xFF262A34);
    final boxColor = isLight ? const Color(0xFFE2E8F0) : const Color(0xFF1C2029);

    final list = ListView.builder(
      physics: const NeverScrollableScrollPhysics(),
      padding: const EdgeInsets.symmetric(vertical: 6),
      itemCount: itemCount,
      itemBuilder: (context, index) {
        return Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 5),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: borderColor, width: 1),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                SkeletonCircle(size: 44, color: boxColor),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      SkeletonBox(width: double.infinity, height: 13, borderRadius: 4, color: boxColor),
                      const SizedBox(height: 6),
                      SkeletonBox(width: 180, height: 13, borderRadius: 4, color: boxColor),
                      const SizedBox(height: 6),
                      SkeletonBox(width: 64, height: 10, borderRadius: 4, color: boxColor),
                    ],
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );

    return isLight ? Shimmer.light(child: list) : Shimmer(child: list);
  }
}

/// 5. Profile Page: Matches AppBar + Avatar + 3 stats + bio + buttons + highlights + 3-column grid.
class ProfilePageSkeleton extends StatelessWidget {
  final Widget? bottomNavigationBar;

  const ProfilePageSkeleton({super.key, this.bottomNavigationBar});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: PreferredSize(
        preferredSize: const Size.fromHeight(52),
        child: AppBar(
          backgroundColor: Colors.black,
          elevation: 0,
          title: const Shimmer(
            child: SkeletonBox(width: 130, height: 20, borderRadius: 6),
          ),
          actions: const [
            Padding(
              padding: EdgeInsets.only(right: 16),
              child: Shimmer(
                child: Row(
                  children: [
                    SkeletonCircle(size: 24),
                    SizedBox(width: 14),
                    SkeletonCircle(size: 24),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: bottomNavigationBar,
      body: Shimmer(
        child: SingleChildScrollView(
          physics: const NeverScrollableScrollPhysics(),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const SizedBox(height: 8),

              // 1. Avatar + 3 Stats Row
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Row(
                  children: [
                    const SkeletonCircle(size: 86),
                    const SizedBox(width: 24),
                    Expanded(
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceAround,
                        children: List.generate(
                          3,
                          (_) => Column(
                            children: const [
                              SkeletonBox(width: 34, height: 18, borderRadius: 4),
                              SizedBox(height: 6),
                              SkeletonBox(width: 52, height: 11, borderRadius: 4),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),

              // 2. Name & Bio
              Padding(
                padding: const EdgeInsets.only(left: 16, right: 16, top: 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: const [
                    SkeletonBox(width: 135, height: 14, borderRadius: 4),
                    SizedBox(height: 6),
                    SkeletonBox(width: 230, height: 13, borderRadius: 4),
                    SizedBox(height: 5),
                    SkeletonBox(width: 160, height: 13, borderRadius: 4),
                  ],
                ),
              ),
              const SizedBox(height: 16),

              // 3. Action Buttons Row
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Row(
                  children: const [
                    Expanded(child: SkeletonBox(height: 36, borderRadius: 8)),
                    SizedBox(width: 8),
                    Expanded(child: SkeletonBox(height: 36, borderRadius: 8)),
                    SizedBox(width: 8),
                    SkeletonBox(width: 36, height: 36, borderRadius: 8),
                  ],
                ),
              ),
              const SizedBox(height: 18),

              // 4. Highlights Row
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Row(
                  children: List.generate(
                    4,
                    (_) => const Padding(
                      padding: EdgeInsets.only(right: 16),
                      child: Column(
                        children: [
                          SkeletonCircle(size: 62),
                          SizedBox(height: 6),
                          SkeletonBox(width: 48, height: 10, borderRadius: 4),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 18),

              // 5. Tab bar placeholder
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceAround,
                  children: const [
                    SkeletonBox(width: 28, height: 24, borderRadius: 4),
                    SkeletonBox(width: 28, height: 24, borderRadius: 4),
                    SkeletonBox(width: 28, height: 24, borderRadius: 4),
                  ],
                ),
              ),
              const SizedBox(height: 10),

              // 6. 3-Column Posts Grid
              GridView.builder(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 3,
                  crossAxisSpacing: 2,
                  mainAxisSpacing: 2,
                ),
                itemCount: 9,
                itemBuilder: (_, _) => const SkeletonBox(
                  height: double.infinity,
                  borderRadius: 0,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// 6. Conversations / Messages list skeleton.
class ConversationsListSkeleton extends StatelessWidget {
  final int itemCount;

  const ConversationsListSkeleton({super.key, this.itemCount = 8});

  @override
  Widget build(BuildContext context) {
    return Shimmer(
      child: ListView.separated(
        physics: const NeverScrollableScrollPhysics(),
        padding: const EdgeInsets.symmetric(vertical: 4),
        itemCount: itemCount,
        separatorBuilder: (_, _) => const Divider(
          height: 1,
          color: Color(0xFF1F2430),
          indent: 76,
        ),
        itemBuilder: (context, index) {
          return Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Row(
              children: [
                const SkeletonCircle(size: 52),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: const [
                      SkeletonBox(width: 130, height: 14, borderRadius: 4),
                      SizedBox(height: 7),
                      SkeletonBox(width: 210, height: 12, borderRadius: 4),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                const SkeletonBox(width: 36, height: 10, borderRadius: 4),
              ],
            ),
          );
        },
      ),
    );
  }
}

/// 7. Comments bottom sheet skeleton (light surface).
class CommentsListSkeleton extends StatelessWidget {
  final int itemCount;

  const CommentsListSkeleton({super.key, this.itemCount = 6});

  @override
  Widget build(BuildContext context) {
    const lightBase = Color(0xFFE2E8F0);
    return Shimmer.light(
      child: ListView.builder(
        physics: const NeverScrollableScrollPhysics(),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        itemCount: itemCount,
        itemBuilder: (context, index) {
          return Padding(
            padding: const EdgeInsets.only(bottom: 16),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const SkeletonCircle(size: 36, color: lightBase),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: const [
                      SkeletonBox(width: 100, height: 12, borderRadius: 4, color: lightBase),
                      SizedBox(height: 6),
                      SkeletonBox(width: double.infinity, height: 12, borderRadius: 4, color: lightBase),
                      SizedBox(height: 4),
                      SkeletonBox(width: 160, height: 12, borderRadius: 4, color: lightBase),
                    ],
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
