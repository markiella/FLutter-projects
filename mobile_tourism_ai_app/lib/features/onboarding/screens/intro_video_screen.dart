import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:video_player/video_player.dart';

import '../../../core/constants/app_assets.dart';
import '../../../core/router/app_router.dart';

/// Full-screen branded intro video — the very first thing shown on launch, before the
/// onboarding carousel. Auto-advances to onboarding when the video finishes, or immediately
/// if the asset fails to load/play (never strands the user on a blank/broken screen).
class IntroVideoScreen extends StatefulWidget {
  const IntroVideoScreen({super.key});

  @override
  State<IntroVideoScreen> createState() => _IntroVideoScreenState();
}

class _IntroVideoScreenState extends State<IntroVideoScreen> {
  late final VideoPlayerController _controller;
  bool _advanced = false;

  @override
  void initState() {
    super.initState();
    _controller = VideoPlayerController.asset(AppAssets.introVideo)
      ..initialize().then((_) {
        if (!mounted) return;
        setState(() {});
        _controller.play();
      }).catchError((Object _) {
        _advance();
        return null;
      });
    _controller.addListener(_onTick);
  }

  void _onTick() {
    final value = _controller.value;
    if (!value.isInitialized) return;
    if (value.position >= value.duration && value.duration > Duration.zero) {
      _advance();
    }
  }

  void _advance() {
    if (_advanced || !mounted) return;
    _advanced = true;
    context.go(AppRouter.onboarding);
  }

  @override
  void dispose() {
    _controller.removeListener(_onTick);
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      body: GestureDetector(
        onTap: _advance,
        child: Stack(
          fit: StackFit.expand,
          children: [
            if (_controller.value.isInitialized)
              FittedBox(
                fit: BoxFit.cover,
                child: SizedBox(
                  width:  _controller.value.size.width,
                  height: _controller.value.size.height,
                  child: VideoPlayer(_controller),
                ),
              )
            else
              const Center(
                child: CircularProgressIndicator(color: Colors.white),
              ),
            Positioned(
              top:   48,
              right: 20,
              child: SafeArea(
                child: GestureDetector(
                  onTap: _advance,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                    decoration: BoxDecoration(
                      color:        Colors.black.withValues(alpha: 0.35),
                      borderRadius: BorderRadius.circular(99),
                    ),
                    child: const Text(
                      'Skip',
                      style: TextStyle(
                        color:      Colors.white,
                        fontSize:   13,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
