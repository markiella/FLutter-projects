import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../core/theme/app_colors.dart';
import '../models/support_models.dart';
import '../repositories/support_repository.dart';
import '../widgets/support_widgets.dart';

/// Generic screen for the admin-managed pages — Privacy Policy, Terms of Service, Credits and
/// the Tourism Office contact details — loaded live by [slug] (`GET /support/content/:slug`).
/// [fallbackTitle] is only the app-bar title while loading / when the page isn't published yet.
class ContentPageScreen extends StatelessWidget {
  const ContentPageScreen({super.key, required this.slug, this.fallbackTitle});

  final String slug;
  final String? fallbackTitle;

  static String titleFor(String slug) {
    switch (slug) {
      case 'privacy': return 'Privacy Policy';
      case 'terms': return 'Terms of Service';
      case 'credits': return 'Credits & Attributions';
      case 'contact': return 'Contact the Tourism Office';
      case 'about': return 'About BiliRoute';
      default: return 'Information';
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(fallbackTitle ?? titleFor(slug))),
      body: LoadedBody<ContentPageData>(
        loader: () => SupportRepository().page(slug),
        notFoundMessage: 'The Tourism Office has not published this yet.',
        builder: (context, page, fromCache) {
          return ListView(
            padding: EdgeInsets.fromLTRB(20.w, 16.h, 20.w, 40.h),
            children: [
              if (fromCache) const SavedCopyNote(),
              if (slug == 'contact') _ContactView(page: page) else RichBody(page.body),
            ],
          );
        },
      ),
    );
  }
}

/// Structured contact details; every field is optional and an empty one reads "Not yet provided".
class _ContactView extends StatelessWidget {
  const _ContactView({required this.page});
  final ContentPageData page;

  @override
  Widget build(BuildContext context) {
    final rows = <_ContactRowData>[
      _ContactRowData(Icons.mail_outline_rounded, 'Email', page.metaValue('email'),
          (v) => Uri(scheme: 'mailto', path: v)),
      _ContactRowData(Icons.call_outlined, 'Phone', page.metaValue('phone'),
          (v) => Uri(scheme: 'tel', path: v.replaceAll(RegExp(r'[^0-9+#*]'), ''))),
      _ContactRowData(Icons.location_on_outlined, 'Office address', page.metaValue('address'), null),
      _ContactRowData(Icons.schedule_rounded, 'Office hours', page.metaValue('officeHours'), null),
      _ContactRowData(Icons.language_rounded, 'Website', page.metaValue('websiteUrl'), (v) => Uri.parse(v)),
      _ContactRowData(Icons.facebook_rounded, 'Facebook', page.metaValue('facebookUrl'), (v) => Uri.parse(v)),
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (page.body.trim().isNotEmpty) ...[RichBody(page.body), SizedBox(height: 8.h)],
        Container(
          decoration: BoxDecoration(
            color: Theme.of(context).cardColor,
            borderRadius: BorderRadius.circular(18.r),
            border: Border.all(color: AppColors.divider),
          ),
          child: Column(
            children: [
              for (var i = 0; i < rows.length; i++) ...[
                _ContactRow(data: rows[i]),
                if (i != rows.length - 1) Divider(height: 1, color: AppColors.divider),
              ],
            ],
          ),
        ),
      ],
    );
  }
}

class _ContactRowData {
  const _ContactRowData(this.icon, this.label, this.value, this.toUri);
  final IconData icon;
  final String label;
  final String value;
  final Uri Function(String value)? toUri;
}

class _ContactRow extends StatelessWidget {
  const _ContactRow({required this.data});
  final _ContactRowData data;

  @override
  Widget build(BuildContext context) {
    final has = data.value.isNotEmpty;
    final tappable = has && data.toUri != null;
    return InkWell(
      onTap: tappable
          ? () {
              try {
                launchExternal(context, data.toUri!(data.value));
              } catch (_) {
                ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('That link looks invalid.')));
              }
            }
          : null,
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 14.h),
        child: Row(
          children: [
            Icon(data.icon, color: AppColors.primary, size: 20.sp),
            SizedBox(width: 14.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(data.label, style: TextStyle(fontSize: 11.sp, color: AppColors.textSecondary)),
                  SizedBox(height: 2.h),
                  Text(
                    has ? data.value : 'Not yet provided',
                    style: TextStyle(
                      fontSize: 13.5.sp,
                      fontWeight: has ? FontWeight.w700 : FontWeight.w500,
                      fontStyle: has ? FontStyle.normal : FontStyle.italic,
                      color: has ? (tappable ? AppColors.primary : null) : AppColors.textSecondary,
                    ),
                  ),
                ],
              ),
            ),
            if (tappable) Icon(Icons.open_in_new_rounded, size: 16.sp, color: AppColors.textSecondary),
          ],
        ),
      ),
    );
  }
}
