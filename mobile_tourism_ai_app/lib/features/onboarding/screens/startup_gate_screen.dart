import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/onboarding/first_run_gate.dart';
import '../../../core/router/app_router.dart';
import '../../../core/theme/app_colors.dart';

/// First thing the app renders. Decides, once, whether this launch should show the intro
/// video + onboarding carousel or skip straight to login — see [FirstRunGate] for the
/// debug-vs-release distinction. Renders a brief blank branded frame while deciding (the
/// SharedPreferences read is fast enough that this is rarely visible at all).
class StartupGateScreen extends StatefulWidget {
  const StartupGateScreen({super.key});

  @override
  State<StartupGateScreen> createState() => _StartupGateScreenState();
}

class _StartupGateScreenState extends State<StartupGateScreen> {
  @override
  void initState() {
    super.initState();
    _decide();
  }

  Future<void> _decide() async {
    final seen = await FirstRunGate.hasSeenIntro();
    if (!mounted) return;
    context.go(seen ? AppRouter.login : AppRouter.introVideo);
  }

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      backgroundColor: AppColors.primary,
    );
  }
}
