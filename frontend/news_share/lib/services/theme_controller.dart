import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

enum AppFontFamily {
  system,
  inter,
  roboto,
  poppins,
}

extension AppFontFamilyX on AppFontFamily {
  String get key {
    switch (this) {
      case AppFontFamily.system:
        return 'system';
      case AppFontFamily.inter:
        return 'inter';
      case AppFontFamily.roboto:
        return 'roboto';
      case AppFontFamily.poppins:
        return 'poppins';
    }
  }

  String get label {
    switch (this) {
      case AppFontFamily.system:
        return 'System Default';
      case AppFontFamily.inter:
        return 'Inter';
      case AppFontFamily.roboto:
        return 'Roboto';
      case AppFontFamily.poppins:
        return 'Poppins';
    }
  }

  String get subtitle {
    switch (this) {
      case AppFontFamily.system:
        return 'Matches your device font';
      case AppFontFamily.inter:
        return 'Clean, modern UI sans-serif';
      case AppFontFamily.roboto:
        return 'Crisp, balanced geometric sans';
      case AppFontFamily.poppins:
        return 'Friendly, rounded geometric';
    }
  }

  String? get fontFamilyName {
    switch (this) {
      case AppFontFamily.system:
        return null;
      case AppFontFamily.inter:
        return 'Inter';
      case AppFontFamily.roboto:
        return 'Roboto';
      case AppFontFamily.poppins:
        return 'Poppins';
    }
  }

  List<String> get fontFamilyFallback {
    switch (this) {
      case AppFontFamily.system:
        return const ['Segoe UI', 'Roboto', 'sans-serif'];
      case AppFontFamily.inter:
        return const ['Inter', 'Segoe UI', 'Roboto', 'sans-serif'];
      case AppFontFamily.roboto:
        return const ['Roboto', 'Segoe UI', 'sans-serif'];
      case AppFontFamily.poppins:
        return const ['Poppins', 'Segoe UI', 'Roboto', 'sans-serif'];
    }
  }

  static AppFontFamily fromKey(String? raw) {
    switch (raw) {
      case 'inter':
        return AppFontFamily.inter;
      case 'roboto':
        return AppFontFamily.roboto;
      case 'poppins':
        return AppFontFamily.poppins;
      default:
        return AppFontFamily.system;
    }
  }
}

/// Global theme & typography controller persisted via SharedPreferences.
class ThemeController extends ChangeNotifier {
  ThemeController._();
  static final ThemeController instance = ThemeController._();

  static const String _themeModeKey = 'news_share_theme_mode';
  static const String _fontFamilyKey = 'news_share_font_family';

  ThemeMode _themeMode = ThemeMode.system;
  AppFontFamily _fontFamily = AppFontFamily.system;

  ThemeMode get themeMode => _themeMode;
  AppFontFamily get fontFamily => _fontFamily;

  String get themeModeLabel {
    switch (_themeMode) {
      case ThemeMode.light:
        return 'Light';
      case ThemeMode.dark:
        return 'Dark';
      case ThemeMode.system:
        return 'System';
    }
  }

  Future<void> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final savedMode = prefs.getString(_themeModeKey);
      final savedFont = prefs.getString(_fontFamilyKey);

      _themeMode = _parseThemeMode(savedMode);
      _fontFamily = AppFontFamilyX.fromKey(savedFont);
    } catch (_) {
      // Keep defaults if preferences cannot be read.
    }
  }

  Future<void> setThemeMode(ThemeMode mode) async {
    if (_themeMode == mode) return;
    _themeMode = mode;
    notifyListeners();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_themeModeKey, _serializeThemeMode(mode));
    } catch (_) {}
  }

  Future<void> setFontFamily(AppFontFamily family) async {
    if (_fontFamily == family) return;
    _fontFamily = family;
    notifyListeners();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_fontFamilyKey, family.key);
    } catch (_) {}
  }

  ThemeData get lightTheme {
    final colorScheme = ColorScheme.fromSeed(
      seedColor: const Color(0xFF2563EB),
      brightness: Brightness.light,
    );
    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      primaryColor: const Color(0xFF2563EB),
      colorScheme: colorScheme,
      scaffoldBackgroundColor: const Color(0xFFF8F8FA),
      fontFamily: _fontFamily.fontFamilyName,
      fontFamilyFallback: _fontFamily.fontFamilyFallback,
      appBarTheme: const AppBarTheme(
        backgroundColor: Colors.white,
        foregroundColor: Color(0xFF161823),
        elevation: 0.5,
      ),
      cardColor: Colors.white,
      dividerColor: const Color(0xFFEBECEF),
      dialogTheme: DialogThemeData(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: Colors.white,
      ),
    );
  }

  ThemeData get darkTheme {
    final colorScheme = ColorScheme.fromSeed(
      seedColor: const Color(0xFF2563EB),
      brightness: Brightness.dark,
    );
    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      primaryColor: const Color(0xFF2563EB),
      colorScheme: colorScheme,
      scaffoldBackgroundColor: const Color(0xFF0A0D12),
      fontFamily: _fontFamily.fontFamilyName,
      fontFamilyFallback: _fontFamily.fontFamilyFallback,
      appBarTheme: const AppBarTheme(
        backgroundColor: Color(0xFF0F131A),
        foregroundColor: Colors.white,
        elevation: 0.5,
      ),
      cardColor: const Color(0xFF141821),
      dividerColor: const Color(0xFF232936),
      dialogTheme: DialogThemeData(
        backgroundColor: const Color(0xFF141821),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: Color(0xFF141821),
      ),
    );
  }

  static ThemeMode _parseThemeMode(String? raw) {
    switch (raw) {
      case 'light':
        return ThemeMode.light;
      case 'dark':
        return ThemeMode.dark;
      default:
        return ThemeMode.system;
    }
  }

  static String _serializeThemeMode(ThemeMode mode) {
    switch (mode) {
      case ThemeMode.light:
        return 'light';
      case ThemeMode.dark:
        return 'dark';
      case ThemeMode.system:
        return 'system';
    }
  }
}
