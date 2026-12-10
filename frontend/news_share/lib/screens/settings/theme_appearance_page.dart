import 'package:flutter/material.dart';
import '../../services/theme_controller.dart';

class ThemeAppearancePage extends StatelessWidget {
  const ThemeAppearancePage({super.key});

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: ThemeController.instance,
      builder: (context, _) {
        final controller = ThemeController.instance;
        final isDark = Theme.of(context).brightness == Brightness.dark;
        final bgColor = isDark ? const Color(0xFF0A0D12) : const Color(0xFFF8F8FA);
        final cardColor = isDark ? const Color(0xFF141821) : Colors.white;
        final primaryText = isDark ? Colors.white : const Color(0xFF161823);
        final secondaryText = isDark ? const Color(0xFF9CA3AF) : const Color(0xFF737373);
        final dividerColor = isDark ? const Color(0xFF232936) : const Color(0xFFEBECEF);
        const accentColor = Color(0xFF2563EB);

        return Scaffold(
          backgroundColor: bgColor,
          appBar: AppBar(
            backgroundColor: cardColor,
            elevation: 0.5,
            leading: IconButton(
              icon: Icon(Icons.arrow_back, color: primaryText, size: 22),
              onPressed: () => Navigator.of(context).pop(),
            ),
            title: Text(
              'Theme & appearance',
              style: TextStyle(
                color: primaryText,
                fontSize: 18,
                fontWeight: FontWeight.bold,
              ),
            ),
            centerTitle: false,
          ),
          body: ListView(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
            children: [
              // 1. LIVE PREVIEW
              _buildSectionHeader('Live preview', secondaryText),
              _buildLivePreviewCard(
                isDark: isDark,
                cardColor: cardColor,
                primaryText: primaryText,
                secondaryText: secondaryText,
                dividerColor: dividerColor,
                accentColor: accentColor,
                controller: controller,
              ),
              const SizedBox(height: 24),

              // 2. THEME MODE
              _buildSectionHeader('Appearance', secondaryText),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: cardColor,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: dividerColor, width: 0.8),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: _ThemeModeOptionCard(
                        title: 'Light',
                        mode: ThemeMode.light,
                        selected: controller.themeMode == ThemeMode.light,
                        accentColor: accentColor,
                        primaryText: primaryText,
                        borderColor: dividerColor,
                        onTap: () => controller.setThemeMode(ThemeMode.light),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: _ThemeModeOptionCard(
                        title: 'Dark',
                        mode: ThemeMode.dark,
                        selected: controller.themeMode == ThemeMode.dark,
                        accentColor: accentColor,
                        primaryText: primaryText,
                        borderColor: dividerColor,
                        onTap: () => controller.setThemeMode(ThemeMode.dark),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: _ThemeModeOptionCard(
                        title: 'System',
                        mode: ThemeMode.system,
                        selected: controller.themeMode == ThemeMode.system,
                        accentColor: accentColor,
                        primaryText: primaryText,
                        borderColor: dividerColor,
                        onTap: () => controller.setThemeMode(ThemeMode.system),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 24),

              // 3. FONT FAMILY
              _buildSectionHeader('Font family', secondaryText),
              Container(
                decoration: BoxDecoration(
                  color: cardColor,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: dividerColor, width: 0.8),
                ),
                child: Column(
                  children: [
                    for (int i = 0; i < AppFontFamily.values.length; i++) ...[
                      _FontFamilyOptionTile(
                        family: AppFontFamily.values[i],
                        selected: controller.fontFamily == AppFontFamily.values[i],
                        primaryText: primaryText,
                        secondaryText: secondaryText,
                        accentColor: accentColor,
                        isDark: isDark,
                        onTap: () => controller.setFontFamily(AppFontFamily.values[i]),
                      ),
                      if (i < AppFontFamily.values.length - 1)
                        Divider(height: 1, color: dividerColor, indent: 64),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: 16),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: Text(
                  'Changes apply immediately across the app and are saved automatically for future sessions.',
                  style: TextStyle(color: secondaryText, fontSize: 12),
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildSectionHeader(String title, Color color) {
    return Padding(
      padding: const EdgeInsets.only(left: 4, bottom: 8),
      child: Text(
        title,
        style: TextStyle(
          color: color,
          fontSize: 13,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }

  Widget _buildLivePreviewCard({
    required bool isDark,
    required Color cardColor,
    required Color primaryText,
    required Color secondaryText,
    required Color dividerColor,
    required Color accentColor,
    required ThemeController controller,
  }) {
    final mediaBg = isDark ? const Color(0xFF1C2230) : const Color(0xFFEFF4FF);
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: dividerColor, width: 0.8),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              CircleAvatar(
                radius: 18,
                backgroundColor: accentColor.withValues(alpha: 0.15),
                child: Text(
                  'N',
                  style: TextStyle(
                    color: accentColor,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Text(
                          'NewsShare Daily',
                          style: TextStyle(
                            color: primaryText,
                            fontWeight: FontWeight.bold,
                            fontSize: 14,
                          ),
                        ),
                        const SizedBox(width: 4),
                        const Icon(Icons.verified, color: Color(0xFF00B4D8), size: 14),
                      ],
                    ),
                    Text(
                      '${controller.themeModeLabel} • ${controller.fontFamily.label}',
                      style: TextStyle(color: secondaryText, fontSize: 11.5),
                    ),
                  ],
                ),
              ),
              Icon(Icons.more_horiz, color: secondaryText, size: 20),
            ],
          ),
          const SizedBox(height: 12),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: mediaBg,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Global Tech & Media Briefing',
                  style: TextStyle(
                    color: primaryText,
                    fontWeight: FontWeight.bold,
                    fontSize: 15,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Preview how headlines, stories, and conversations look with your selected theme and font.',
                  style: TextStyle(
                    color: secondaryText,
                    fontSize: 12.5,
                    height: 1.35,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Icon(Icons.favorite_border, color: secondaryText, size: 18),
              const SizedBox(width: 4),
              Text('128', style: TextStyle(color: secondaryText, fontSize: 12)),
              const SizedBox(width: 18),
              Icon(Icons.chat_bubble_outline, color: secondaryText, size: 18),
              const SizedBox(width: 4),
              Text('24', style: TextStyle(color: secondaryText, fontSize: 12)),
              const SizedBox(width: 18),
              Icon(Icons.bookmark_border, color: secondaryText, size: 18),
              const Spacer(),
              Icon(Icons.share_outlined, color: secondaryText, size: 18),
            ],
          ),
        ],
      ),
    );
  }
}

class _ThemeModeOptionCard extends StatelessWidget {
  final String title;
  final ThemeMode mode;
  final bool selected;
  final Color accentColor;
  final Color primaryText;
  final Color borderColor;
  final VoidCallback onTap;

  const _ThemeModeOptionCard({
    required this.title,
    required this.mode,
    required this.selected,
    required this.accentColor,
    required this.primaryText,
    required this.borderColor,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: selected ? accentColor : borderColor,
            width: selected ? 2 : 1,
          ),
        ),
        child: Column(
          children: [
            _buildMiniPreview(),
            const SizedBox(height: 8),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(
                  selected ? Icons.check_circle : Icons.radio_button_unchecked,
                  size: 15,
                  color: selected ? accentColor : borderColor,
                ),
                const SizedBox(width: 4),
                Flexible(
                  child: Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: primaryText,
                      fontSize: 12.5,
                      fontWeight: selected ? FontWeight.bold : FontWeight.w500,
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildMiniPreview() {
    if (mode == ThemeMode.system) {
      return ClipRRect(
        borderRadius: BorderRadius.circular(8),
        child: SizedBox(
          height: 58,
          child: Row(
            children: [
              Expanded(child: _miniHalf(isDark: false)),
              Expanded(child: _miniHalf(isDark: true)),
            ],
          ),
        ),
      );
    }
    return ClipRRect(
      borderRadius: BorderRadius.circular(8),
      child: SizedBox(
        height: 58,
        width: double.infinity,
        child: _miniHalf(isDark: mode == ThemeMode.dark),
      ),
    );
  }

  Widget _miniHalf({required bool isDark}) {
    final bg = isDark ? const Color(0xFF0F131A) : const Color(0xFFF3F4F6);
    final card = isDark ? const Color(0xFF1C2230) : Colors.white;
    final line = isDark ? const Color(0xFF374151) : const Color(0xFFD1D5DB);
    return Container(
      color: bg,
      padding: const EdgeInsets.all(6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            height: 22,
            decoration: BoxDecoration(
              color: card,
              borderRadius: BorderRadius.circular(4),
            ),
          ),
          const SizedBox(height: 5),
          Container(
            height: 6,
            width: 34,
            decoration: BoxDecoration(
              color: line,
              borderRadius: BorderRadius.circular(3),
            ),
          ),
          const SizedBox(height: 4),
          Container(
            height: 5,
            width: 22,
            decoration: BoxDecoration(
              color: accentColor.withValues(alpha: 0.7),
              borderRadius: BorderRadius.circular(3),
            ),
          ),
        ],
      ),
    );
  }
}

class _FontFamilyOptionTile extends StatelessWidget {
  final AppFontFamily family;
  final bool selected;
  final Color primaryText;
  final Color secondaryText;
  final Color accentColor;
  final bool isDark;
  final VoidCallback onTap;

  const _FontFamilyOptionTile({
    required this.family,
    required this.selected,
    required this.primaryText,
    required this.secondaryText,
    required this.accentColor,
    required this.isDark,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final badgeBg = selected
        ? accentColor.withValues(alpha: 0.14)
        : (isDark ? const Color(0xFF1C2230) : const Color(0xFFF3F4F6));

    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        child: Row(
          children: [
            Container(
              width: 38,
              height: 38,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: badgeBg,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Text(
                'Aa',
                style: TextStyle(
                  fontFamily: family.fontFamilyName,
                  fontFamilyFallback: family.fontFamilyFallback,
                  color: selected ? accentColor : primaryText,
                  fontWeight: FontWeight.bold,
                  fontSize: 15,
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    family.label,
                    style: TextStyle(
                      fontFamily: family.fontFamilyName,
                      fontFamilyFallback: family.fontFamilyFallback,
                      color: primaryText,
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    family.subtitle,
                    style: TextStyle(
                      fontFamily: family.fontFamilyName,
                      fontFamilyFallback: family.fontFamilyFallback,
                      color: secondaryText,
                      fontSize: 12,
                    ),
                  ),
                ],
              ),
            ),
            Icon(
              selected ? Icons.check_circle : Icons.radio_button_unchecked,
              color: selected ? accentColor : secondaryText.withValues(alpha: 0.5),
              size: 20,
            ),
          ],
        ),
      ),
    );
  }
}
