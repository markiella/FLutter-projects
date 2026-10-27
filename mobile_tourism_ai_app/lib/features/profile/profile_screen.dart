import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:provider/provider.dart';

import '../../core/network/api_exception.dart';
import '../../core/preferences/app_font_size.dart';
import '../../core/preferences/user_preferences_notifier.dart';
import '../../core/recent_searches/recent_search_store.dart';
import '../../core/router/app_router.dart';
import '../../core/saved/saved_destinations_notifier.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/theme_notifier.dart';
import '../../l10n/app_localizations.dart';
import '../auth/repositories/auth_repository.dart';
import '../auth/widgets/account_verification_status.dart';
import '../support/repositories/support_repository.dart';
import '../support/services/support_api_service.dart';
import '../support/widgets/support_widgets.dart';
import '../../widgets/app_logo_loop.dart';
import '../../widgets/login_required.dart';
import 'package:mobile_tourism_ai_app/core/widgets/app_toast.dart';

// ─────────────────────────────────────────────────────────────────────────────
// Profile Screen — BiliRoute Tourist Application
// ─────────────────────────────────────────────────────────────────────────────

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key, this.navClearance = 0});
  final double navClearance;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final loggedIn = context.select<AuthRepository, bool>((a) => a.isLoggedIn);
    final l10n = AppLocalizations.of(context);

    Widget label(String text) => Padding(
          padding: EdgeInsets.fromLTRB(20.w, 22.h, 20.w, 10.h),
          child: _SectionLabel(label: text),
        );
    Widget padded(Widget child, {double top = 0}) =>
        Padding(padding: EdgeInsets.fromLTRB(20.w, top, 20.w, 0), child: child);

    final emergencyCard = _SettingsCard(
      items: [
        _SettingsItem(
          icon: Icons.emergency_rounded,
          label: 'Emergency numbers',
          value: 'Hotlines, Coast Guard, hospitals — tap to call',
          trailing: _SettingsTrailing.arrow,
          onTap: () => context.push(AppRouter.emergency),
        ),
      ],
    );

    final children = <Widget>[
      if (loggedIn) ...[
        // ── Hero header with avatar & edit profile button ──────────────────
        _ProfileHeroHeader(),
        padded(const _StatsRow(), top: 20.h),
        padded(const AccountVerificationStatus(), top: 16.h),
        padded(const _CompleteProfileNudge(), top: 16.h),
        padded(const _ContactDetailsCard(), top: 16.h),

        label('My Activity'),
        padded(const _ActivityCard()),

        label('Travel Preferences'),
        padded(const _TravelPreferencesCard()),
      ] else ...[
        const _GuestHeader(),
      ],

      label('Emergency & Safety'),
      padded(emergencyCard),

      label(l10n?.appearance ?? 'Appearance'),
      padded(const _AppearanceCard()),

      label(l10n?.accessibilityAndLanguage ?? 'Accessibility & Language'),
      padded(const _AccessibilityCard()),

      label('Device & Data'),
      padded(const _DeviceDataCard()),

      if (loggedIn) ...[
        label('Account & Security'),
        padded(
          _SettingsCard(
            items: [
              _SettingsItem(
                icon: Icons.lock_reset_rounded,
                label: 'Change password',
                trailing: _SettingsTrailing.arrow,
                onTap: () => context.push(AppRouter.changePassword),
              ),
              _SettingsItem(
                icon: Icons.delete_forever_outlined,
                label: 'Delete my account',
                value: 'Permanently removes your account and reviews',
                trailing: _SettingsTrailing.arrow,
                danger: true,
                onTap: () => _confirmDeleteAccount(context),
              ),
            ],
          ),
        ),
      ],

      label('Help & About'),
      padded(const _HelpAboutCard()),

      if (loggedIn) ...[
        padded(
          _SettingsCard(
            items: [
              _SettingsItem(
                icon: Icons.logout_rounded,
                label: 'Log Out',
                trailing: _SettingsTrailing.arrow,
                onTap: () async {
                  await context.read<AuthRepository>().logout();
                  if (context.mounted) context.go(AppRouter.login);
                },
              ),
            ],
          ),
          top: 22.h,
        ),
      ],

      padded(const _AppFooterBranding(), top: 24.h),
      SizedBox(height: navClearance + 24.h),
    ];

    return Scaffold(
      backgroundColor: cs.surface,
      body: _PinnedProfileScroll(children: children),
    );
  }
}

/// The Profile list plus a slim header bar that stays pinned at the top once the large cover
/// header has scrolled away — same behaviour as Home's pinned header, so the title is always
/// visible. The bar uses the same cover gradient (swap it together with the cover image later).
class _PinnedProfileScroll extends StatefulWidget {
  const _PinnedProfileScroll({required this.children});
  final List<Widget> children;

  @override
  State<_PinnedProfileScroll> createState() => _PinnedProfileScrollState();
}

class _PinnedProfileScrollState extends State<_PinnedProfileScroll> {
  final _controller = ScrollController();
  bool _showBar = false;

  @override
  void initState() {
    super.initState();
    _controller.addListener(() {
      final show = _controller.offset > 120.h;
      if (show != _showBar) setState(() => _showBar = show);
    });
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final statusBarH = MediaQueryData.fromView(View.of(context)).padding.top;
    final session = context.watch<AuthRepository>().currentSession;
    final name = (session.fullName?.isNotEmpty ?? false) ? session.fullName! : 'Profile';
    return Stack(
      children: [
        ListView(
          controller: _controller,
          physics: const BouncingScrollPhysics(),
          padding: EdgeInsets.zero,
          children: widget.children,
        ),
        Positioned(
          top: 0,
          left: 0,
          right: 0,
          child: IgnorePointer(
            ignoring: !_showBar,
            child: AnimatedOpacity(
              opacity: _showBar ? 1 : 0,
              duration: const Duration(milliseconds: 180),
              child: Container(
                height: statusBarH + 52.h,
                padding: EdgeInsets.fromLTRB(20.w, statusBarH, 20.w, 0),
                alignment: Alignment.centerLeft,
                decoration: const BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                    colors: [Color(0xFF0A2E73), Color(0xFF1458D4), Color(0xFF15C6D9)],
                  ),
                ),
                child: Text(
                  name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 17.sp, fontWeight: FontWeight.w800, color: Colors.white),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// Asks for the password, then permanently deletes the account (store policy requires an in-app
/// way to do this). On success the session is cleared and the user lands on the login screen.
Future<void> _confirmDeleteAccount(BuildContext context) async {
  final password = await showDialog<String>(
    context: context,
    builder: (ctx) => const _DeleteAccountDialog(),
  );
  if (password == null || !context.mounted) return;

  final messenger = ScaffoldMessenger.of(context);
  final auth = context.read<AuthRepository>();
  final router = GoRouter.of(context);
  try {
    await SupportApiService().deleteAccount(password: password);
    await auth.logout();
    router.go(AppRouter.login);
    AppToast.successOn(messenger, 'Your account has been deleted.');
  } catch (e) {
    AppToast.errorOn(messenger, e is ApiException ? e.message : 'Could not delete your account. Please try again.');
  }
}

class _DeleteAccountDialog extends StatefulWidget {
  const _DeleteAccountDialog();

  @override
  State<_DeleteAccountDialog> createState() => _DeleteAccountDialogState();
}

class _DeleteAccountDialogState extends State<_DeleteAccountDialog> {
  final _ctrl = TextEditingController();
  bool _show = false;

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Delete your account?'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'This permanently deletes your account, your reviews and your notifications. '
            'This cannot be undone.',
          ),
          const SizedBox(height: 14),
          TextField(
            controller: _ctrl,
            obscureText: !_show,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
              labelText: 'Enter your password to confirm',
              border: const OutlineInputBorder(),
              suffixIcon: IconButton(
                icon: Icon(_show ? Icons.visibility_off_outlined : Icons.visibility_outlined),
                onPressed: () => setState(() => _show = !_show),
              ),
            ),
          ),
        ],
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
        FilledButton(
          onPressed: _ctrl.text.isEmpty ? null : () => Navigator.pop(context, _ctrl.text),
          style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
          child: const Text('Delete account'),
        ),
      ],
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Guest header — shown instead of a profile when browsing without an account
// ─────────────────────────────────────────────────────────────────────────────

class _GuestHeader extends StatelessWidget {
  const _GuestHeader();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.fromLTRB(24.w, MediaQuery.paddingOf(context).top + 32.h, 24.w, 28.h),
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF0A2E73), Color(0xFF1458D4), Color(0xFF15C6D9)],
          stops: [0.0, 0.55, 1.0],
        ),
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(28)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 56.r,
            height: 56.r,
            decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.2), shape: BoxShape.circle),
            child: Icon(Icons.person_outline_rounded, color: Colors.white, size: 30.sp),
          ),
          SizedBox(height: 16.h),
          Text('You\'re browsing as a guest',
              style: TextStyle(color: Colors.white, fontSize: 21.sp, fontWeight: FontWeight.w800)),
          SizedBox(height: 6.h),
          Text(
            'Log in to save favourite places, write reviews, report wrong information and keep your preferences.',
            style: TextStyle(color: Colors.white.withValues(alpha: 0.88), fontSize: 12.5.sp, height: 1.5),
          ),
          SizedBox(height: 20.h),
          Row(
            children: [
              Expanded(
                child: FilledButton(
                  onPressed: () => context.push(AppRouter.login),
                  style: FilledButton.styleFrom(
                    backgroundColor: Colors.white,
                    foregroundColor: const Color(0xFF0A2E73),
                    padding: EdgeInsets.symmetric(vertical: 13.h),
                  ),
                  child: const Text('Log in', style: TextStyle(fontWeight: FontWeight.w800)),
                ),
              ),
              SizedBox(width: 12.w),
              Expanded(
                child: OutlinedButton(
                  onPressed: () => context.push(AppRouter.register),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: Colors.white,
                    side: const BorderSide(color: Colors.white70),
                    padding: EdgeInsets.symmetric(vertical: 13.h),
                  ),
                  child: const Text('Create account', style: TextStyle(fontWeight: FontWeight.w700)),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// "Complete your profile" nudge — only while phone / emergency contact are missing
// ─────────────────────────────────────────────────────────────────────────────

class _CompleteProfileNudge extends StatelessWidget {
  const _CompleteProfileNudge();

  @override
  Widget build(BuildContext context) {
    final s = context.watch<AuthRepository>().currentSession;
    final missing = <String>[
      if (s.phoneNumber?.trim().isNotEmpty != true) 'phone number',
      if (s.emergencyContact?.trim().isNotEmpty != true) 'emergency contact',
    ];
    if (missing.isEmpty) return const SizedBox.shrink();

    return Material(
      color: AppColors.warning.withValues(alpha: 0.12),
      borderRadius: BorderRadius.circular(18.r),
      child: InkWell(
        borderRadius: BorderRadius.circular(18.r),
        onTap: () => context.push(AppRouter.editProfile),
        child: Padding(
          padding: EdgeInsets.all(14.r),
          child: Row(
            children: [
              Icon(Icons.assignment_ind_outlined, color: AppColors.warning, size: 24.sp),
              SizedBox(width: 12.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Complete your profile',
                        style: TextStyle(fontSize: 13.sp, fontWeight: FontWeight.w800)),
                    SizedBox(height: 2.h),
                    Text('Add your ${missing.join(' and ')} so help can reach you when travelling.',
                        style: TextStyle(fontSize: 11.5.sp, color: AppColors.textSecondary, height: 1.4)),
                  ],
                ),
              ),
              Icon(Icons.arrow_forward_ios_rounded, size: 14.sp, color: AppColors.textSecondary),
            ],
          ),
        ),
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// My Activity — saved places, reviews, recent searches, notifications (real counts)
// ─────────────────────────────────────────────────────────────────────────────

class _ActivityCard extends StatefulWidget {
  const _ActivityCard();

  @override
  State<_ActivityCard> createState() => _ActivityCardState();
}

class _ActivityCardState extends State<_ActivityCard> {
  int? _reviewCount;

  @override
  void initState() {
    super.initState();
    SupportApiService().getMyReviews().then((r) {
      if (mounted) setState(() => _reviewCount = r.length);
    }).catchError((_) {
      // Count is a nicety — the row still works without it.
    });
  }

  String _plural(int n, String one, String many) => '$n ${n == 1 ? one : many}';

  @override
  Widget build(BuildContext context) {
    final saved = context.watch<SavedDestinationsNotifier>().savedIds.length;
    final searches = context.watch<RecentSearchesStore>().searches.length;
    return _SettingsCard(
      items: [
        _SettingsItem(
          icon: Icons.bookmark_border_rounded,
          label: 'Saved places',
          value: _plural(saved, 'place', 'places'),
          trailing: _SettingsTrailing.arrow,
          onTap: () => context.push(AppRouter.savedDestinations),
        ),
        _SettingsItem(
          icon: Icons.rate_review_outlined,
          label: 'My reviews',
          value: _reviewCount == null ? null : _plural(_reviewCount!, 'review', 'reviews'),
          trailing: _SettingsTrailing.arrow,
          onTap: () => context.push(AppRouter.myReviews),
        ),
        _SettingsItem(
          icon: Icons.history_rounded,
          label: 'Recent searches',
          value: _plural(searches, 'search', 'searches'),
          trailing: _SettingsTrailing.arrow,
          onTap: () => context.push(AppRouter.recentSearches),
        ),
        _SettingsItem(
          icon: Icons.notifications_outlined,
          label: 'Notifications',
          trailing: _SettingsTrailing.arrow,
          onTap: () => context.push(AppRouter.notifications),
        ),
      ],
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Device & Data — location permission status + offline data
// ─────────────────────────────────────────────────────────────────────────────

class _DeviceDataCard extends StatefulWidget {
  const _DeviceDataCard();

  @override
  State<_DeviceDataCard> createState() => _DeviceDataCardState();
}

class _DeviceDataCardState extends State<_DeviceDataCard> with WidgetsBindingObserver {
  LocationPermission? _permission;
  bool _serviceOn = true;
  int _savedCopies = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _refresh();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  // The user may flip the permission in system settings and come back — re-check on resume.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _refresh();
  }

  Future<void> _refresh() async {
    try {
      final p = await Geolocator.checkPermission();
      final on = await Geolocator.isLocationServiceEnabled();
      final copies = await SupportRepository.cachedCount();
      if (!mounted) return;
      setState(() { _permission = p; _serviceOn = on; _savedCopies = copies; });
    } catch (_) {
      // Unsupported platform (e.g. web) — leave the row in its neutral state.
    }
  }

  String get _locationStatus {
    if (_permission == null) return 'Checking…';
    if (_permission == LocationPermission.deniedForever) return 'Blocked — tap to open settings';
    if (_permission == LocationPermission.denied) return 'Not allowed — tap to allow';
    if (!_serviceOn) return 'Allowed, but GPS is turned off — tap to turn on';
    return 'Allowed';
  }

  Future<void> _onLocationTap() async {
    if (_permission == LocationPermission.deniedForever) {
      await Geolocator.openAppSettings();
    } else if (_permission == LocationPermission.denied) {
      await Geolocator.requestPermission();
    } else if (!_serviceOn) {
      await Geolocator.openLocationSettings();
    } else {
      await Geolocator.openAppSettings();
    }
    await _refresh();
  }

  Future<void> _clearSavedData() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Clear saved data?'),
        content: const Text(
          'Removes the offline copies of emergency numbers, help articles and pages from this device. '
          'They download again next time you are online. Your account, favourites and reviews are not affected.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Clear')),
        ],
      ),
    );
    if (ok != true) return;
    await SupportRepository.clearCache();
    await _refresh();
    if (mounted) {
      AppToast.success(context, 'Saved data cleared.');
    }
  }

  @override
  Widget build(BuildContext context) {
    return _SettingsCard(
      items: [
        _SettingsItem(
          icon: Icons.my_location_rounded,
          label: 'Location access',
          value: _locationStatus,
          trailing: _SettingsTrailing.arrow,
          onTap: _onLocationTap,
        ),
        _SettingsItem(
          icon: Icons.cloud_download_outlined,
          label: 'Offline data',
          value: _savedCopies == 0
              ? 'Nothing saved yet — emergency numbers and help save automatically once opened'
              : '$_savedCopies saved ${_savedCopies == 1 ? 'item' : 'items'} — tap to clear',
          trailing: _savedCopies == 0 ? _SettingsTrailing.none : _SettingsTrailing.arrow,
          onTap: _savedCopies == 0 ? null : _clearSavedData,
        ),
      ],
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Help & About — everything here opens admin-managed content
// ─────────────────────────────────────────────────────────────────────────────

class _HelpAboutCard extends StatefulWidget {
  const _HelpAboutCard();

  @override
  State<_HelpAboutCard> createState() => _HelpAboutCardState();
}

class _HelpAboutCardState extends State<_HelpAboutCard> {
  String? _version;

  @override
  void initState() {
    super.initState();
    PackageInfo.fromPlatform().then((info) {
      if (mounted) setState(() => _version = '${info.version} (${info.buildNumber})');
    }).catchError((_) {});
  }

  @override
  Widget build(BuildContext context) {
    return _SettingsCard(
      items: [
        _SettingsItem(
          icon: Icons.flight_land_rounded,
          label: 'Getting to Biliran',
          value: 'How to reach the island from Leyte, Cebu or Manila',
          trailing: _SettingsTrailing.arrow,
          onTap: () => context.push(AppRouter.gettingToBiliran),
        ),
        _SettingsItem(
          icon: Icons.help_outline_rounded,
          label: 'Help & FAQ',
          trailing: _SettingsTrailing.arrow,
          onTap: () => context.push(AppRouter.faq),
        ),
        _SettingsItem(
          icon: Icons.support_agent_rounded,
          label: 'Contact the Tourism Office',
          trailing: _SettingsTrailing.arrow,
          onTap: () => context.push('${AppRouter.contentPage}/contact'),
        ),
        _SettingsItem(
          icon: Icons.flag_outlined,
          label: 'Report a problem',
          value: 'Wrong or outdated information',
          trailing: _SettingsTrailing.arrow,
          onTap: () => openReportProblem(context),
        ),
        _SettingsItem(
          icon: Icons.privacy_tip_outlined,
          label: 'Privacy Policy',
          trailing: _SettingsTrailing.arrow,
          onTap: () => context.push('${AppRouter.contentPage}/privacy'),
        ),
        _SettingsItem(
          icon: Icons.description_outlined,
          label: 'Terms of Service',
          trailing: _SettingsTrailing.arrow,
          onTap: () => context.push('${AppRouter.contentPage}/terms'),
        ),
        _SettingsItem(
          icon: Icons.info_outline_rounded,
          label: 'About BiliRoute',
          value: _version == null ? null : 'Version $_version',
          trailing: _SettingsTrailing.arrow,
          onTap: () => context.push(AppRouter.about),
        ),
      ],
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Hero header with gradient background and avatar
// ─────────────────────────────────────────────────────────────────────────────

class _ProfileHeroHeader extends StatelessWidget {
  static const _presetAvatars = {
    'avatar_1': (icon: Icons.explore_rounded, color: Color(0xFF1458D4)),
    'avatar_2': (icon: Icons.hiking_rounded, color: Color(0xFF10B981)),
    'avatar_3': (icon: Icons.camera_alt_rounded, color: Color(0xFFF59E0B)),
    'avatar_4': (icon: Icons.directions_boat_rounded, color: Color(0xFF06B6D4)),
    'avatar_5': (icon: Icons.map_rounded, color: Color(0xFF8B5CF6)),
    'avatar_6': (icon: Icons.stars_rounded, color: Color(0xFFEC4899)),
  };

  @override
  Widget build(BuildContext context) {
    final session = context.watch<AuthRepository>().currentSession;
    final displayName = session.fullName?.isNotEmpty == true
        ? session.fullName!
        : 'Tourist';
    final emailText = session.email ?? '';

    final coverPic = session.coverPic;
    final profilePic = session.profilePic;
    final bioText = session.bio;

    final isCustomCover = coverPic != null && coverPic != 'default_blue';
    final isAssetCover = coverPic != null && coverPic.startsWith('assets/');

    Widget coverWidget;
    if (!isCustomCover) {
      coverWidget = Container(
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [Color(0xFF0A2E73), Color(0xFF1458D4), Color(0xFF15C6D9)],
            stops: [0.0, 0.55, 1.0],
          ),
        ),
      );
    } else if (isAssetCover) {
      coverWidget = Image.asset(coverPic, fit: BoxFit.cover);
    } else if (kIsWeb || coverPic.startsWith('http') || coverPic.startsWith('blob:')) {
      coverWidget = Image.network(
        coverPic,
        fit: BoxFit.cover,
        errorBuilder: (ctx, err, stack) => Container(
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              colors: [Color(0xFF0A2E73), Color(0xFF1458D4), Color(0xFF15C6D9)],
            ),
          ),
        ),
      );
    } else {
      bool exists = false;
      try {
        exists = File(coverPic).existsSync();
      } catch (_) {}

      if (exists) {
        coverWidget = Image.file(
          File(coverPic),
          fit: BoxFit.cover,
          errorBuilder: (ctx, err, stack) => Container(
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                colors: [Color(0xFF0A2E73), Color(0xFF1458D4), Color(0xFF15C6D9)],
              ),
            ),
          ),
        );
      } else {
        coverWidget = Container(
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              colors: [Color(0xFF0A2E73), Color(0xFF1458D4), Color(0xFF15C6D9)],
            ),
          ),
        );
      }
    }

    final isCustomAvatar = profilePic != null && !profilePic.startsWith('avatar_');
    final isPresetAvatar = profilePic != null && _presetAvatars.containsKey(profilePic);
    final presetAvatarObj = isPresetAvatar ? _presetAvatars[profilePic] : null;

    Widget avatarWidget;
    if (isPresetAvatar) {
      avatarWidget = Icon(presetAvatarObj!.icon, color: Colors.white, size: 34.sp);
    } else if (isCustomAvatar) {
      if (kIsWeb || profilePic.startsWith('http') || profilePic.startsWith('blob:')) {
        avatarWidget = ClipOval(
          child: Image.network(
            profilePic,
            width: 68.r,
            height: 68.r,
            fit: BoxFit.cover,
            errorBuilder: (ctx, err, stack) => Icon(Icons.person_rounded, color: Colors.white, size: 36.sp),
          ),
        );
      } else {
        bool exists = false;
        try {
          exists = File(profilePic).existsSync();
        } catch (_) {}

        if (exists) {
          avatarWidget = ClipOval(
            child: Image.file(
              File(profilePic),
              width: 68.r,
              height: 68.r,
              fit: BoxFit.cover,
              errorBuilder: (ctx, err, stack) => Icon(Icons.person_rounded, color: Colors.white, size: 36.sp),
            ),
          );
        } else {
          avatarWidget = Icon(Icons.person_rounded, color: Colors.white, size: 36.sp);
        }
      }
    } else {
      avatarWidget = Icon(Icons.person_rounded, color: Colors.white, size: 36.sp);
    }

    return Container(
      decoration: const BoxDecoration(
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(32)),
      ),
      child: ClipRRect(
        borderRadius: const BorderRadius.vertical(bottom: Radius.circular(32)),
        child: Stack(
          children: [
            // ── Background Cover Picture / Gradient ────────────────────────
            Positioned.fill(child: coverWidget),

            // Gradient Overlay for Readability
            Positioned.fill(
              child: Container(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [
                      Colors.black.withValues(alpha: 0.35),
                      Colors.black.withValues(alpha: 0.70),
                    ],
                  ),
                ),
              ),
            ),

            // ── Header Content ─────────────────────────────────────────────
            SafeArea(
              bottom: false,
              child: Padding(
                padding: EdgeInsets.fromLTRB(20.w, 16.h, 20.w, 28.h),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Top row: title + edit button
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          'My Profile',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 20.sp,
                            fontWeight: FontWeight.w800,
                            letterSpacing: -0.3,
                            shadows: const [Shadow(blurRadius: 6, color: Colors.black45)],
                          ),
                        ),
                        GestureDetector(
                          onTap: () async {
                            if (!await requireLogin(context, action: 'edit your profile')) return;
                            if (context.mounted) context.push(AppRouter.editProfile);
                          },
                          child: Container(
                            padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 7.h),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.22),
                              borderRadius: BorderRadius.circular(99),
                              border: Border.all(
                                color: Colors.white.withValues(alpha: 0.40),
                              ),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(Icons.edit_outlined, color: Colors.white, size: 13.sp),
                                SizedBox(width: 5.w),
                                Text(
                                  'Edit',
                                  style: TextStyle(
                                    color: Colors.white,
                                    fontSize: 12.sp,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ).animate().fade(duration: 400.ms).slideY(begin: -0.1, end: 0),

                    SizedBox(height: 20.h),

                    // Avatar + name row
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: [
                        // Profile Avatar
                        Container(
                          padding: EdgeInsets.all(3.r),
                          decoration: const BoxDecoration(
                            shape: BoxShape.circle,
                            gradient: LinearGradient(
                              colors: [Color(0xFF15C6D9), Color(0xFF4DD9E8)],
                            ),
                          ),
                          child: Container(
                            width: 68.r,
                            height: 68.r,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: isPresetAvatar ? presetAvatarObj!.color : const Color(0xFF0A2E73),
                            ),
                            child: avatarWidget,
                          ),
                        ),

                        SizedBox(width: 16.w),

                        // Name & info
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                displayName,
                                style: TextStyle(
                                  color: Colors.white,
                                  fontSize: 18.sp,
                                  fontWeight: FontWeight.w800,
                                  letterSpacing: -0.3,
                                  shadows: const [Shadow(blurRadius: 4, color: Colors.black45)],
                                ),
                              ),
                              SizedBox(height: 3.h),
                              Row(
                                children: [
                                  Icon(
                                    Icons.email_outlined,
                                    color: Colors.white.withValues(alpha: 0.90),
                                    size: 12.sp,
                                  ),
                                  SizedBox(width: 4.w),
                                  Expanded(
                                    child: Text(
                                      emailText,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        color: Colors.white.withValues(alpha: 0.90),
                                        fontSize: 11.sp,
                                        fontWeight: FontWeight.w500,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              SizedBox(height: 6.h),
                              // Verified badge
                              Container(
                                padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 3.h),
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.22),
                                  borderRadius: BorderRadius.circular(99),
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(
                                      session.isEmailVerified
                                          ? Icons.verified_rounded
                                          : Icons.mark_email_unread_rounded,
                                      color: session.isEmailVerified
                                          ? const Color(0xFF34D399)
                                          : const Color(0xFFFBBF24),
                                      size: 12.sp,
                                    ),
                                    SizedBox(width: 4.w),
                                    Text(
                                      session.isEmailVerified ? 'Verified Tourist' : 'Pending Verification',
                                      style: TextStyle(
                                        color: Colors.white,
                                        fontSize: 10.sp,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ).animate(delay: 100.ms).fade(duration: 450.ms).slideY(begin: 0.1, end: 0),

                    // Optional Bio line
                    if (bioText != null && bioText.trim().isNotEmpty) ...[
                      SizedBox(height: 14.h),
                      Container(
                        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.25),
                          borderRadius: BorderRadius.circular(12.r),
                          border: Border.all(color: Colors.white.withValues(alpha: 0.20)),
                        ),
                        child: Row(
                          children: [
                            Icon(Icons.format_quote_rounded, color: Colors.white70, size: 16.sp),
                            SizedBox(width: 6.w),
                            Expanded(
                              child: Text(
                                bioText,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  color: Colors.white.withValues(alpha: 0.95),
                                  fontSize: 11.5.sp,
                                  fontStyle: FontStyle.italic,
                                  fontWeight: FontWeight.w400,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Contact & Emergency Details Card
// ─────────────────────────────────────────────────────────────────────────────

class _ContactDetailsCard extends StatelessWidget {
  const _ContactDetailsCard();

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final session = context.watch<AuthRepository>().currentSession;

    final phone = session.phoneNumber?.isNotEmpty == true ? session.phoneNumber! : 'Not added';
    final location = session.location?.isNotEmpty == true ? session.location! : 'Not added';
    final emergency = session.emergencyContact?.isNotEmpty == true ? session.emergencyContact! : 'Not added';

    return Container(
      padding: EdgeInsets.all(16.r),
      decoration: BoxDecoration(
        color: Theme.of(context).cardColor,
        borderRadius: BorderRadius.circular(20.r),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.05),
            blurRadius: 14,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.badge_outlined, color: AppColors.royalBlue, size: 18.sp),
              SizedBox(width: 8.w),
              Text(
                'Contact & Safety Info',
                style: TextStyle(
                  fontSize: 13.5.sp,
                  fontWeight: FontWeight.w800,
                  color: cs.onSurface,
                ),
              ),
            ],
          ),
          SizedBox(height: 12.h),
          _DetailRow(
            icon: Icons.phone_outlined,
            label: 'Phone',
            value: phone,
          ),
          SizedBox(height: 8.h),
          _DetailRow(
            icon: Icons.location_on_outlined,
            label: 'Location',
            value: location,
          ),
          SizedBox(height: 8.h),
          _DetailRow(
            icon: Icons.health_and_safety_outlined,
            label: 'Emergency Contact',
            value: emergency,
            isEmergency: true,
          ),
        ],
      ),
    ).animate(delay: 240.ms).fade(duration: 400.ms).slideY(begin: 0.07, end: 0);
  }
}

class _DetailRow extends StatelessWidget {
  const _DetailRow({
    required this.icon,
    required this.label,
    required this.value,
    this.isEmergency = false,
  });

  final IconData icon;
  final String label;
  final String value;
  final bool isEmergency;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Row(
      children: [
        Icon(
          icon,
          size: 15.sp,
          color: isEmergency ? const Color(0xFFEF4444) : AppColors.textSecondary,
        ),
        SizedBox(width: 8.w),
        Text(
          '$label:',
          style: TextStyle(
            fontSize: 11.5.sp,
            fontWeight: FontWeight.w600,
            color: AppColors.textSecondary,
          ),
        ),
        SizedBox(width: 6.w),
        Expanded(
          child: Text(
            value,
            textAlign: TextAlign.right,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 11.5.sp,
              fontWeight: FontWeight.w700,
              color: isEmergency && value != 'Not added'
                  ? const Color(0xFFDC2626)
                  : cs.onSurface,
            ),
          ),
        ),
      ],
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Real Stats row (Saved count, Travel preference, Verification)
// ─────────────────────────────────────────────────────────────────────────────

class _StatsRow extends StatefulWidget {
  const _StatsRow();

  @override
  State<_StatsRow> createState() => _StatsRowState();
}

class _StatsRowState extends State<_StatsRow> {
  int? _reviewCount;

  @override
  void initState() {
    super.initState();
    SupportApiService().getMyReviews().then((r) {
      if (mounted) setState(() => _reviewCount = r.length);
    }).catchError((_) {
      // Shows "–" instead — never a made-up number.
    });
  }

  @override
  Widget build(BuildContext context) {
    final savedCount = context.watch<SavedDestinationsNotifier>().savedIds.length;
    final searchCount = context.watch<RecentSearchesStore>().searches.length;

    return Container(
      padding: EdgeInsets.symmetric(vertical: 16.h),
      decoration: BoxDecoration(
        color: Theme.of(context).cardColor,
        borderRadius: BorderRadius.circular(20.r),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.05),
            blurRadius: 18,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Row(
        children: [
          _StatItem(value: '$savedCount', label: 'Saved', icon: Icons.bookmark_rounded),
          _Divider(),
          _StatItem(value: _reviewCount?.toString() ?? '–', label: 'Reviews', icon: Icons.rate_review_rounded),
          _Divider(),
          _StatItem(value: '$searchCount', label: 'Recent trips', icon: Icons.route_rounded),
        ],
      ),
    )
        .animate(delay: 200.ms)
        .fade(duration: 400.ms)
        .slideY(begin: 0.08, end: 0);
  }
}

class _StatItem extends StatelessWidget {
  const _StatItem({
    required this.value,
    required this.label,
    required this.icon,
  });
  final String value;
  final String label;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Expanded(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, color: AppColors.royalBlue, size: 20.sp),
          SizedBox(height: 6.h),
          Text(
            value,
            style: TextStyle(
              fontSize: 16.sp,
              fontWeight: FontWeight.w800,
              color: cs.onSurface,
            ),
          ),
          SizedBox(height: 2.h),
          Text(
            label,
            style: TextStyle(
              fontSize: 10.sp,
              color: AppColors.textSecondary,
              fontWeight: FontWeight.w500,
            ),
          ),
        ],
      ),
    );
  }
}

class _Divider extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Container(
      width: 1,
      height: 36.h,
      color: AppColors.divider,
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Travel preferences card
// ─────────────────────────────────────────────────────────────────────────────

class _TravelPreferencesCard extends StatelessWidget {
  const _TravelPreferencesCard();

  static const _profiles = [
    (key: 'recommended', label: 'Balanced', emoji: '⭐', color: Color(0xFF1458D4)),
    (key: 'budget', label: 'Budget-Friendly', emoji: '💰', color: Color(0xFF10B981)),
    (key: 'fastest', label: 'Fastest Route', emoji: '⚡', color: Color(0xFFF59E0B)),
    (key: 'fewer_transfers', label: 'Fewer Transfers', emoji: '🚌', color: Color(0xFF8B5CF6)),
  ];

  @override
  Widget build(BuildContext context) {
    final session = context.watch<AuthRepository>().currentSession;
    final activeProfile = session.preferenceProfile;

    return Container(
      padding: EdgeInsets.all(16.r),
      decoration: BoxDecoration(
        color: Theme.of(context).cardColor,
        borderRadius: BorderRadius.circular(20.r),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.05),
            blurRadius: 14,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(
                'Route Optimization Preference',
                style: TextStyle(
                  fontSize: 13.sp,
                  fontWeight: FontWeight.w700,
                  color: AppColors.textSecondary,
                ),
              ),
              const Spacer(),
              if (context.watch<AuthRepository>().isLoading)
                SizedBox(
                  width: 14.r,
                  height: 14.r,
                  child: const CircularProgressIndicator(strokeWidth: 2.0),
                ),
            ],
          ),
          SizedBox(height: 12.h),
          Wrap(
            spacing: 8.w,
            runSpacing: 8.h,
            children: _profiles.map((p) {
              final isSelected = activeProfile == p.key;
              return GestureDetector(
                onTap: () async {
                  if (!isSelected) {
                    final success = await context
                        .read<AuthRepository>()
                        .updatePreferenceProfile(p.key);
                    if (!success && context.mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(
                          content: Text(
                            context.read<AuthRepository>().errorMessage ??
                                'Failed to update preference on backend.',
                          ),
                          backgroundColor: const Color(0xFFEF4444),
                        ),
                      );
                    }
                  }
                },
                child: Container(
                  padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
                  decoration: BoxDecoration(
                    color: isSelected ? p.color : p.color.withValues(alpha: 0.08),
                    borderRadius: BorderRadius.circular(99),
                    border: Border.all(
                      color: isSelected ? p.color : p.color.withValues(alpha: 0.25),
                      width: 1.2,
                    ),
                  ),
                  child: Text(
                    '${p.emoji} ${p.label}',
                    style: TextStyle(
                      fontSize: 11.5.sp,
                      fontWeight: isSelected ? FontWeight.w800 : FontWeight.w600,
                      color: isSelected ? Colors.white : Theme.of(context).colorScheme.onSurface,
                    ),
                  ),
                ),
              );
            }).toList(),
          ),
        ],
      ),
    ).animate(delay: 280.ms).fade(duration: 400.ms).slideY(begin: 0.07, end: 0);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Reusable settings card
// ─────────────────────────────────────────────────────────────────────────────

enum _SettingsTrailing { arrow, none }

class _SettingsItem {
  const _SettingsItem({
    required this.icon,
    required this.label,
    this.value,
    required this.trailing,
    this.onTap,
    this.danger = false,
  });
  final IconData icon;
  final String label;
  final String? value;
  final _SettingsTrailing trailing;
  final VoidCallback? onTap;
  final bool danger;
}

class _SettingsCard extends StatelessWidget {
  const _SettingsCard({required this.items});
  final List<_SettingsItem> items;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: Theme.of(context).cardColor,
        borderRadius: BorderRadius.circular(20.r),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.04),
            blurRadius: 14,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      child: Column(
        children: items.asMap().entries.map((entry) {
          final i = entry.key;
          final item = entry.value;
          final isLast = i == items.length - 1;

          return Column(
            children: [
              _SettingsTile(item: item),
              if (!isLast)
                Padding(
                  padding: EdgeInsets.symmetric(horizontal: 16.w),
                  child: Divider(height: 1, color: AppColors.divider),
                ),
            ],
          );
        }).toList(),
      ),
    ).animate(delay: 350.ms).fade(duration: 400.ms).slideY(begin: 0.06, end: 0);
  }
}

class _SettingsTile extends StatelessWidget {
  const _SettingsTile({required this.item});
  final _SettingsItem item;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;

    return InkWell(
      onTap: item.onTap,
      borderRadius: BorderRadius.circular(20.r),
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 13.h),
        child: Row(
          children: [
            Container(
              width: 36.r,
              height: 36.r,
              decoration: BoxDecoration(
                color: (item.danger ? AppColors.danger : AppColors.royalBlue).withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(10.r),
              ),
              child: Icon(item.icon, color: item.danger ? AppColors.danger : AppColors.royalBlue, size: 17.sp),
            ),
            SizedBox(width: 14.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    item.label,
                    style: TextStyle(
                      fontSize: 13.sp,
                      fontWeight: FontWeight.w600,
                      color: item.danger ? AppColors.danger : cs.onSurface,
                    ),
                  ),
                  if (item.value != null) ...[
                    SizedBox(height: 2.h),
                    Text(
                      item.value!,
                      style: TextStyle(
                        fontSize: 11.sp,
                        color: AppColors.textSecondary,
                      ),
                    ),
                  ],
                ],
              ),
            ),
            if (item.trailing == _SettingsTrailing.arrow)
              Icon(Icons.arrow_forward_ios_rounded,
                  color: AppColors.textSecondary, size: 13.sp),
          ],
        ),
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Section label widget
// ─────────────────────────────────────────────────────────────────────────────

class _SectionLabel extends StatelessWidget {
  const _SectionLabel({required this.label});
  final String label;

  @override
  Widget build(BuildContext context) {
    return Text(
      label,
      style: TextStyle(
        fontSize: 15.sp,
        fontWeight: FontWeight.w800,
        color: Theme.of(context).colorScheme.onSurface,
        letterSpacing: -0.2,
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// App Footer Branding
// ─────────────────────────────────────────────────────────────────────────────

class _AppFooterBranding extends StatelessWidget {
  const _AppFooterBranding();

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        children: [
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              AppLogoLoop(
                size: 22.r,
                shape: BoxShape.rectangle,
                borderRadius: BorderRadius.circular(6.r),
                fallbackIconColor: AppColors.primary,
              ),
              SizedBox(width: 7.w),
              Text(
                'BiliRoute',
                style: TextStyle(
                  fontSize: 13.sp,
                  fontWeight: FontWeight.w800,
                  color: AppColors.textSecondary,
                  letterSpacing: -0.2,
                ),
              ),
            ],
          ),
          SizedBox(height: 5.h),
          Text(
            'Smart Tourist Route Recommendation Platform',
            style: TextStyle(
              fontSize: 10.sp,
              color: AppColors.textSecondary.withValues(alpha: 0.55),
              fontWeight: FontWeight.w500,
            ),
          ),
        ],
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Appearance Card — Light / Dark / Follow System picker
// ─────────────────────────────────────────────────────────────────────────────

class _AppearanceCard extends StatelessWidget {
  const _AppearanceCard();

  @override
  Widget build(BuildContext context) {
    final notifier = context.watch<ThemeNotifier>();
    final cs = Theme.of(context).colorScheme;
    final isDark = cs.brightness == Brightness.dark;

    final options = [
      (
        mode: ThemeMode.light,
        emoji: '☀️',
        label: 'Light',
        desc: 'Classic look',
      ),
      (
        mode: ThemeMode.dark,
        emoji: '🌙',
        label: 'Dark',
        desc: 'Easy on eyes',
      ),
      (
        mode: ThemeMode.system,
        emoji: '📱',
        label: 'System',
        desc: 'Follow device',
      ),
    ];

    return Container(
      decoration: BoxDecoration(
        color: isDark ? DarkColors.card : Colors.white,
        borderRadius: BorderRadius.circular(20.r),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: isDark ? 0.20 : 0.05),
            blurRadius: 14,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      padding: EdgeInsets.all(16.r),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Choose theme',
            style: TextStyle(
              fontSize: 12.sp,
              color: AppColors.textSecondary,
              fontWeight: FontWeight.w500,
            ),
          ),
          SizedBox(height: 12.h),
          Row(
            children: options.map((opt) {
              final selected = notifier.mode == opt.mode;
              return Expanded(
                child: GestureDetector(
                  onTap: () => context.read<ThemeNotifier>().setTheme(opt.mode),
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 220),
                    margin: EdgeInsets.symmetric(horizontal: 4.w),
                    padding: EdgeInsets.symmetric(vertical: 14.h),
                    decoration: BoxDecoration(
                      color: selected
                          ? AppColors.royalBlue
                          : (isDark ? DarkColors.elevated : AppColors.backgroundStart),
                      borderRadius: BorderRadius.circular(14.r),
                      border: Border.all(
                        color: selected
                            ? AppColors.royalBlue
                            : (isDark ? DarkColors.border : AppColors.divider),
                        width: selected ? 1.5 : 1.0,
                      ),
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          opt.emoji,
                          style: TextStyle(fontSize: 22.sp),
                        ),
                        SizedBox(height: 6.h),
                        Text(
                          opt.label,
                          style: TextStyle(
                            fontSize: 12.sp,
                            fontWeight: FontWeight.w700,
                            color: selected
                                ? Colors.white
                                : (isDark ? DarkColors.text : AppColors.textPrimary),
                          ),
                        ),
                        SizedBox(height: 2.h),
                        Text(
                          opt.desc,
                          style: TextStyle(
                            fontSize: 9.5.sp,
                            color: selected
                                ? Colors.white.withValues(alpha: 0.80)
                                : AppColors.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              );
            }).toList(),
          ),
        ],
      ),
    ).animate(delay: 380.ms).fade(duration: 400.ms).slideY(begin: 0.06, end: 0);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// _AccessibilityCard — Font Size + Language pickers
// ─────────────────────────────────────────────────────────────────────────────

class _AccessibilityCard extends StatelessWidget {
  const _AccessibilityCard();

  @override
  Widget build(BuildContext context) {
    final prefs = context.watch<UserPreferencesNotifier>();
    final l10n  = AppLocalizations.of(context);
    final cs    = Theme.of(context).colorScheme;
    final isDark = cs.brightness == Brightness.dark;

    return Container(
      decoration: BoxDecoration(
        color: isDark ? DarkColors.card : Colors.white,
        borderRadius: BorderRadius.circular(20.r),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: isDark ? 0.20 : 0.05),
            blurRadius: 14,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      padding: EdgeInsets.all(16.r),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [

          // ── Font Size section ──────────────────────────────────────────
          Row(
            children: [
              Icon(Icons.text_fields_rounded,
                  color: AppColors.royalBlue, size: 18.sp),
              SizedBox(width: 8.w),
              Text(
                l10n?.fontSize ?? 'Font Size',
                style: TextStyle(
                  fontSize:   13.sp,
                  fontWeight: FontWeight.w700,
                  color:      cs.onSurface,
                ),
              ),
            ],
          ),

          SizedBox(height: 12.h),

          // Font size option chips
          Row(
            children: AppFontSize.values.map((size) {
              final selected = prefs.fontSize == size;
              return Expanded(
                child: Padding(
                  padding: EdgeInsets.symmetric(horizontal: 3.w),
                  child: GestureDetector(
                    onTap: () => context.read<UserPreferencesNotifier>().setFontSize(size),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 200),
                      padding: EdgeInsets.symmetric(vertical: 10.h),
                      decoration: BoxDecoration(
                        color: selected ? AppColors.royalBlue
                            : (isDark ? DarkColors.elevated : AppColors.backgroundStart),
                        borderRadius: BorderRadius.circular(12.r),
                        border: Border.all(
                          color: selected ? AppColors.royalBlue
                              : (isDark ? DarkColors.border : AppColors.divider),
                          width: selected ? 1.5 : 1.0,
                        ),
                      ),
                      child: Center(
                        child: Text(
                          size.label,
                          style: TextStyle(
                            fontSize:   size == AppFontSize.small  ? 10.5.sp
                                      : size == AppFontSize.medium ? 12.sp
                                      : 13.5.sp,
                            fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                            color: selected ? Colors.white
                                : (isDark ? DarkColors.text : AppColors.textPrimary),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              );
            }).toList(),
          ),

          // Preview text
          SizedBox(height: 10.h),
          Container(
            width: double.infinity,
            padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
            decoration: BoxDecoration(
              color: AppColors.royalBlue.withValues(alpha: 0.05),
              borderRadius: BorderRadius.circular(10.r),
            ),
            child: Text(
              l10n?.fontSizePreview ??
                  'The quick brown fox jumps over the lazy dog.',
              style: TextStyle(
                fontSize:   13.sp,
                color:      AppColors.textSecondary,
                fontStyle:  FontStyle.italic,
              ),
              textAlign: TextAlign.center,
            ),
          ),

          SizedBox(height: 20.h),
          Divider(height: 1, color: AppColors.divider),
          SizedBox(height: 20.h),

          // ── Language section ───────────────────────────────────────────
          Row(
            children: [
              Icon(Icons.language_rounded,
                  color: AppColors.royalBlue, size: 18.sp),
              SizedBox(width: 8.w),
              Text(
                l10n?.appLanguage ?? 'App Language',
                style: TextStyle(
                  fontSize:   13.sp,
                  fontWeight: FontWeight.w700,
                  color:      cs.onSurface,
                ),
              ),
            ],
          ),

          SizedBox(height: 12.h),

          // Language option tiles
          ...UserPreferencesNotifier.supportedLocales.map((locale) {
            final selected = prefs.locale == locale;
            return Padding(
              padding: EdgeInsets.only(bottom: 8.h),
              child: GestureDetector(
                onTap: () => context.read<UserPreferencesNotifier>().setLocale(locale),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 200),
                  padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 12.h),
                  decoration: BoxDecoration(
                    color: selected ? AppColors.royalBlue.withValues(alpha: 0.08)
                        : (isDark ? DarkColors.elevated : AppColors.backgroundStart),
                    borderRadius: BorderRadius.circular(14.r),
                    border: Border.all(
                      color: selected ? AppColors.royalBlue
                          : (isDark ? DarkColors.border : AppColors.divider),
                      width: selected ? 1.5 : 1.0,
                    ),
                  ),
                  child: Row(
                    children: [
                      Text(
                        UserPreferencesNotifier.localeFlag(locale),
                        style: TextStyle(fontSize: 20.sp),
                      ),
                      SizedBox(width: 12.w),
                      Expanded(
                        child: Text(
                          UserPreferencesNotifier.localeDisplayName(locale),
                          style: TextStyle(
                            fontSize:   13.sp,
                            fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                            color: selected ? AppColors.royalBlue : cs.onSurface,
                          ),
                        ),
                      ),
                      if (selected)
                        Icon(Icons.check_circle_rounded,
                            color: AppColors.royalBlue, size: 18.sp),
                    ],
                  ),
                ),
              ),
            );
          }),

        ],
      ),
    ).animate(delay: 400.ms).fade(duration: 400.ms).slideY(begin: 0.06, end: 0);
  }
}
