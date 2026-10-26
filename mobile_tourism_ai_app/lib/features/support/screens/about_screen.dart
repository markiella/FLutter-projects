import 'dart:io' show Platform;

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/router/app_router.dart';
import '../../../core/theme/app_colors.dart';
import '../../../widgets/app_logo_loop.dart';
import '../models/support_models.dart';
import '../repositories/support_repository.dart';
import '../widgets/support_widgets.dart';

/// Profile → About. The description, share text and store links are admin-managed
/// (`GET /support/content/about`); the version is read from the installed app itself. The Share
/// and Rate buttons only appear once the Tourism Office has filled in the matching fields.
class AboutScreen extends StatelessWidget {
  const AboutScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('About BiliRoute')),
      body: LoadedBody<ContentPageData>(
        loader: () => SupportRepository().page('about'),
        notFoundMessage: 'The Tourism Office has not published this yet.',
        builder: (context, page, fromCache) {
          final shareText = page.metaValue('shareText');
          final storeUrl = (!kIsWeb && Platform.isIOS) ? page.metaValue('appStoreUrl') : page.metaValue('playStoreUrl');
          return ListView(
            padding: EdgeInsets.fromLTRB(20.w, 16.h, 20.w, 40.h),
            children: [
              if (fromCache) const SavedCopyNote(),
              Center(
                child: Column(
                  children: [
                    AppLogoLoop(size: 72.r, fallbackIconColor: AppColors.primary),
                    SizedBox(height: 10.h),
                    Text('BiliRoute', style: TextStyle(fontSize: 22.sp, fontWeight: FontWeight.w800)),
                    SizedBox(height: 2.h),
                    const _VersionText(),
                  ],
                ),
              ),
              SizedBox(height: 20.h),
              RichBody(page.body),
              SizedBox(height: 8.h),
              _LinkTile(
                icon: Icons.favorite_outline_rounded,
                label: 'Credits & attributions',
                onTap: () => context.push('${AppRouter.contentPage}/credits'),
              ),
              _LinkTile(
                icon: Icons.privacy_tip_outlined,
                label: 'Privacy Policy',
                onTap: () => context.push('${AppRouter.contentPage}/privacy'),
              ),
              _LinkTile(
                icon: Icons.description_outlined,
                label: 'Terms of Service',
                onTap: () => context.push('${AppRouter.contentPage}/terms'),
              ),
              if (shareText.isNotEmpty)
                _LinkTile(
                  icon: Icons.ios_share_rounded,
                  label: 'Share BiliRoute',
                  onTap: () => SharePlus.instance.share(ShareParams(
                    text: storeUrl.isNotEmpty ? '$shareText\n$storeUrl' : shareText,
                  )),
                ),
              if (storeUrl.isNotEmpty)
                _LinkTile(
                  icon: Icons.star_outline_rounded,
                  label: 'Rate the app',
                  onTap: () => launchExternal(context, Uri.parse(storeUrl)),
                ),
            ],
          );
        },
      ),
    );
  }
}

/// The installed app's real version (from the platform), not a string typed into the code.
class _VersionText extends StatelessWidget {
  const _VersionText();

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<PackageInfo>(
      future: PackageInfo.fromPlatform(),
      builder: (context, snap) {
        final info = snap.data;
        return Text(
          info == null ? ' ' : 'Version ${info.version} (${info.buildNumber})',
          style: TextStyle(fontSize: 12.sp, color: AppColors.textSecondary),
        );
      },
    );
  }
}

class _LinkTile extends StatelessWidget {
  const _LinkTile({required this.icon, required this.label, required this.onTap});
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: EdgeInsets.only(top: 10.h),
      decoration: BoxDecoration(
        color: Theme.of(context).cardColor,
        borderRadius: BorderRadius.circular(16.r),
        border: Border.all(color: AppColors.divider),
      ),
      child: ListTile(
        leading: Icon(icon, color: AppColors.primary),
        title: Text(label, style: TextStyle(fontSize: 13.5.sp, fontWeight: FontWeight.w600)),
        trailing: Icon(Icons.arrow_forward_ios_rounded, size: 14.sp, color: AppColors.textSecondary),
        onTap: onTap,
      ),
    );
  }
}
