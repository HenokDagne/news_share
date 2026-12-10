import 'package:flutter/material.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'screens/home/splash_screen.dart';
import 'services/api_client.dart';
import 'services/camera/camera_service_locator.dart';
import 'services/theme_controller.dart';

class NewsShareApp extends StatelessWidget {
  const NewsShareApp({super.key});

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: ThemeController.instance,
      builder: (context, _) {
        final controller = ThemeController.instance;
        return MaterialApp(
          title: 'NewsShare',
          debugShowCheckedModeBanner: false,
          theme: controller.lightTheme,
          darkTheme: controller.darkTheme,
          themeMode: controller.themeMode,
          home: const SplashScreen(),
        );
      },
    );
  }
}

/// Global future tracking background initialization (dotenv, ApiClient)
late final Future<void> appInitializationFuture;

Future<void> _initializeApp() async {
  try {
    await dotenv.load(fileName: '.env');
  } catch (_) {
    try {
      await dotenv.load(fileName: 'assets/.env');
    } catch (e) {
      debugPrint('No .env file found or error loading .env: $e');
    }
  }

  await ApiClient.instance.init();
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await ThemeController.instance.load();
  initCameraService();
  appInitializationFuture = _initializeApp();
  runApp(const NewsShareApp());
}
