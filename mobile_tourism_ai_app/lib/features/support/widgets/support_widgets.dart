import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/router/app_router.dart';
import '../../../core/theme/app_colors.dart';
import '../../../l10n/app_localizations.dart';
import '../../../widgets/login_required.dart';
import '../../home/widgets/section_state_card.dart';
import '../repositories/support_repository.dart';

/// Loads a [Loaded] value once (with retry) and builds the screen body, handling the
/// loading / offline / not-published / error states the same way on every Profile sub-screen.
class LoadedBody<T> extends StatefulWidget {
  const LoadedBody({super.key, required this.loader, required this.builder, this.notFoundMessage});

  final Future<Loaded<T>> Function() loader;
  final Widget Function(BuildContext context, T data, bool fromCache) builder;

  /// Shown when the server answers 404 (e.g. a page the Tourism Office hasn't published yet).
  final String? notFoundMessage;

  @override
  State<LoadedBody<T>> createState() => _LoadedBodyState<T>();
}

class _LoadedBodyState<T> extends State<LoadedBody<T>> {
  late Future<Loaded<T>> _future = widget.loader();

  void _retry() => setState(() => _future = widget.loader());

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return FutureBuilder<Loaded<T>>(
      future: _future,
      builder: (context, snap) {
        if (snap.connectionState != ConnectionState.done) {
          return Center(child: SectionStateCard(message: l10n.loading, isLoading: true));
        }
        if (snap.hasError) {
          final e = snap.error!;
          if (e is ApiException && e.type == ApiExceptionType.notFound) {
            return Center(
              child: SectionStateCard(
                icon: Icons.article_outlined,
                message: widget.notFoundMessage ?? 'This has not been published yet.',
              ),
            );
          }
          return Center(
            child: SectionStateCard(
              isError: true,
              message: isConnectivityError(e) ? l10n.serverUnreachable : (e is ApiException ? e.message : l10n.routeSuggestionsError),
              onRetry: _retry,
            ),
          );
        }
        final loaded = snap.requireData;
        return widget.builder(context, loaded.data, loaded.fromCache);
      },
    );
  }
}

/// Small "showing the copy saved on this device" note for when the server couldn't be reached.
class SavedCopyNote extends StatelessWidget {
  const SavedCopyNote({super.key});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: EdgeInsets.only(bottom: 12.h),
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
      decoration: BoxDecoration(
        color: AppColors.warning.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: Row(
        children: [
          Icon(Icons.cloud_off_rounded, size: 16.sp, color: AppColors.warning),
          SizedBox(width: 8.w),
          Expanded(
            child: Text(
              'No connection — showing the copy saved on this device.',
              style: TextStyle(fontSize: 11.5.sp, color: AppColors.textPrimary),
            ),
          ),
        ],
      ),
    );
  }
}

/// Opens [uri] outside the app (dialer, mail, browser, store) and tells the user if it can't.
Future<void> launchExternal(BuildContext context, Uri uri) async {
  final messenger = ScaffoldMessenger.of(context);
  try {
    final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!ok) throw Exception('cannot launch');
  } catch (_) {
    messenger.showSnackBar(const SnackBar(content: Text('Could not open that on this device.')));
  }
}

/// Renders the admin-authored plain-text body: `# Heading`, `## Subheading`, `- bullet`, and
/// paragraphs separated by blank lines. Deliberately tiny — the admin editor documents exactly
/// these four constructs, so there is no HTML/markdown surface to render unsafely.
class RichBody extends StatelessWidget {
  const RichBody(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final blocks = <Widget>[];
    final paragraph = <String>[];

    void flushParagraph() {
      if (paragraph.isEmpty) return;
      blocks.add(Padding(
        padding: EdgeInsets.only(bottom: 12.h),
        child: Text(paragraph.join(' '),
            style: TextStyle(fontSize: 13.5.sp, height: 1.6, color: cs.onSurface)),
      ));
      paragraph.clear();
    }

    for (final raw in text.split('\n')) {
      final line = raw.trimRight();
      if (line.trim().isEmpty) {
        flushParagraph();
      } else if (line.startsWith('## ')) {
        flushParagraph();
        blocks.add(Padding(
          padding: EdgeInsets.only(top: 6.h, bottom: 8.h),
          child: Text(line.substring(3),
              style: TextStyle(fontSize: 14.5.sp, fontWeight: FontWeight.w800, color: cs.onSurface)),
        ));
      } else if (line.startsWith('# ')) {
        flushParagraph();
        blocks.add(Padding(
          padding: EdgeInsets.only(top: 6.h, bottom: 10.h),
          child: Text(line.substring(2),
              style: TextStyle(fontSize: 17.sp, fontWeight: FontWeight.w800, color: cs.onSurface)),
        ));
      } else if (line.startsWith('- ')) {
        flushParagraph();
        blocks.add(Padding(
          padding: EdgeInsets.only(bottom: 6.h, left: 4.w),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: EdgeInsets.only(top: 8.h, right: 10.w),
                child: Container(width: 5.r, height: 5.r, decoration: BoxDecoration(color: AppColors.primary, shape: BoxShape.circle)),
              ),
              Expanded(
                child: Text(line.substring(2),
                    style: TextStyle(fontSize: 13.5.sp, height: 1.55, color: cs.onSurface)),
              ),
            ],
          ),
        ));
      } else {
        paragraph.add(line.trim());
      }
    }
    flushParagraph();

    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: blocks);
  }
}

/// Opens "Report a problem" — reports are tied to an account (so the Tourism Office can follow
/// up and spam can be limited), so a guest is asked to log in first.
Future<void> openReportProblem(BuildContext context, {String? destinationBackendId, String? destinationName}) async {
  if (!await requireLogin(context, action: 'report incorrect information')) return;
  if (!context.mounted) return;
  context.push(
    AppRouter.reportProblem,
    extra: destinationBackendId == null ? null : {'id': destinationBackendId, 'name': destinationName},
  );
}
