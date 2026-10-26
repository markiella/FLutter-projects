import 'package:flutter/material.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/theme/app_colors.dart';
import '../../../data/transport/transport_provider_model.dart';
import '../../../l10n/app_localizations.dart';
import '../../routes/services/transport_provider_api_service.dart';
import 'section_state_card.dart';

/// Nearby Verified Providers — real `TransportProvider` documents from the backend
/// (`GET /api/v1/providers`, already server-filtered to `verificationStatus: 'verified'`).
///
/// Previously hardcoded fake names/ratings/response-times with Call/Chat buttons that did
/// nothing but trigger a haptic buzz. The backend has no "response time" or "available now"
/// concept for a provider, so those are not shown — only real fields are displayed. The Call
/// button only renders when the backend actually sent a contact number, which it only does when
/// the provider recorded consent (`contactConsent`) — matching the same rule already used for a
/// route's provider contact in the itinerary result screen.
class NearbyProvidersSection extends StatefulWidget {
  const NearbyProvidersSection({super.key, this.api});

  /// Injectable for tests; defaults to the real API service.
  final TransportProviderApiService? api;

  @override
  State<NearbyProvidersSection> createState() => _NearbyProvidersSectionState();
}

class _NearbyProvidersSectionState extends State<NearbyProvidersSection> {
  late final TransportProviderApiService _api = widget.api ?? TransportProviderApiService();

  bool _loading = true;
  Object? _error;
  List<TransportProviderModel> _providers = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() { _loading = true; _error = null; });
    try {
      final providers = await _api.getVerifiedProviders();
      if (!mounted) return;
      setState(() { _providers = providers; _loading = false; });
    } catch (e) {
      if (!mounted) return;
      setState(() { _error = e; _loading = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    if (_loading) {
      return SectionStateCard(message: l10n.loading, isLoading: true);
    }
    if (_error != null) {
      return SectionStateCard(
        isError: true,
        message: l10n.serverUnreachable,
        onRetry: _load,
      );
    }
    if (_providers.isEmpty) {
      return SectionStateCard(
        icon:    Icons.local_shipping_outlined,
        message: l10n.providersEmpty,
      );
    }

    return Column(
      children: List.generate(_providers.length, (i) => Padding(
        padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 0),
        child: _ProviderCard(provider: _providers[i], delay: (i * 80).ms),
      )),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Provider type -> icon/label (covers every real backend enum value)
// ─────────────────────────────────────────────────────────────────────────────

IconData _typeIcon(String type) {
  switch (type) {
    case 'Boat':
    case 'Ferry':        return Icons.sailing_rounded;
    case 'Habal-habal':
    case 'Tricycle':     return Icons.two_wheeler_rounded;
    case 'Tour Guide':   return Icons.hiking_rounded;
    case 'Van':
    case 'Multicab':
    case 'Jeepney':
    case 'Bus':
    default:              return Icons.airport_shuttle_rounded;
}
}

const _avatarColors = [
  Color(0xFF1E3A8A), Color(0xFF0891B2), Color(0xFF059669), Color(0xFF7C3AED),
  Color(0xFFB45309), Color(0xFFBE123C),
];

// ─────────────────────────────────────────────────────────────────────────────
// Provider card
// ─────────────────────────────────────────────────────────────────────────────

class _ProviderCard extends StatelessWidget {
  const _ProviderCard({required this.provider, required this.delay});
  final TransportProviderModel provider;
  final Duration delay;

  @override
  Widget build(BuildContext context) {
    final p      = provider;
    final l10n   = AppLocalizations.of(context)!;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final avatarColor = _avatarColors[p.id.hashCode.abs() % _avatarColors.length];
    final location = p.serviceArea.isNotEmpty ? p.serviceArea.join(' · ') : null;

    return Container(
      padding:    EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color:        isDark ? DarkColors.card : Colors.white,
        borderRadius: BorderRadius.circular(18.r),
        boxShadow: [
          BoxShadow(
            color:      Colors.black.withValues(alpha: isDark ? 0.25 : 0.06),
            blurRadius: 16,
            offset:     const Offset(0, 4),
          ),
        ],
        border: Border.all(
          color: isDark ? DarkColors.border : Colors.grey.withValues(alpha: 0.10),
        ),
      ),
      child: Row(
        children: [
          // Avatar circle — type icon, no fake emoji
          Container(
            width:  52.r,
            height: 52.r,
            decoration: BoxDecoration(
              color:  avatarColor,
              shape:  BoxShape.circle,
              boxShadow: [
                BoxShadow(
                  color:      avatarColor.withValues(alpha: 0.30),
                  blurRadius: 10,
                  offset:     const Offset(0, 3),
                ),
              ],
            ),
            child: Icon(_typeIcon(p.type), color: Colors.white, size: 22.sp),
          ),
          SizedBox(width: 12.w),

          // Info column
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Name + verified badge — always verified: the backend already filters to
                // verificationStatus: 'verified' before this list is ever returned.
                Row(
                  children: [
                    Expanded(
                      child: Text(p.name,
                          style: TextStyle(
                            fontSize:   13.sp,
                            fontWeight: FontWeight.w800,
                            color:      isDark ? DarkColors.text : AppColors.textPrimary,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis),
                    ),
                    SizedBox(width: 6.w),
                    Container(
                      padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 2.h),
                      decoration: BoxDecoration(
                        color:        const Color(0xFF1E3A8A).withValues(alpha: 0.10),
                        borderRadius: BorderRadius.circular(99),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.verified_rounded,
                              color: isDark ? AppColors.oceanCyan : const Color(0xFF1E3A8A),
                              size: 9.sp),
                          SizedBox(width: 3.w),
                          Text(l10n.providerVerified,
                              style: TextStyle(
                                color:      isDark ? AppColors.oceanCyan : const Color(0xFF1E3A8A),
                                fontSize:   8.sp,
                                fontWeight: FontWeight.w700,
                              )),
                        ],
                      ),
                    ),
                  ],
                ),
                SizedBox(height: 4.h),

                // Type + rating row
                Row(
                  children: [
                    Icon(_typeIcon(p.type),
                        size: 11.sp, color: isDark ? DarkColors.subtext : AppColors.textSecondary),
                    SizedBox(width: 4.w),
                    Text(p.type,
                        style: TextStyle(
                          fontSize: 10.sp,
                          color:    isDark ? DarkColors.subtext : AppColors.textSecondary,
                        )),
                    if (p.rating != null) ...[
                      SizedBox(width: 8.w),
                      Icon(Icons.star_rounded,
                          size: 11.sp, color: const Color(0xFFF59E0B)),
                      SizedBox(width: 2.w),
                      Text(p.rating!.toStringAsFixed(1),
                          style: TextStyle(
                            fontSize:   10.sp,
                            fontWeight: FontWeight.w700,
                            color:      isDark ? DarkColors.text : AppColors.textPrimary,
                          )),
                      if (p.ratingCount > 0)
                        Text(' (${p.ratingCount})',
                            style: TextStyle(
                              fontSize: 9.5.sp,
                              color:    isDark ? DarkColors.subtext : AppColors.textSecondary,
                            )),
                    ],
                  ],
                ),

                if (location != null) ...[
                  SizedBox(height: 6.h),
                  Row(
                    children: [
                      Icon(Icons.location_on_rounded,
                          size: 11.sp, color: isDark ? DarkColors.subtext : AppColors.textSecondary),
                      SizedBox(width: 4.w),
                      Expanded(
                        child: Text(location,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 10.sp,
                              color:    isDark ? DarkColors.subtext : AppColors.textSecondary,
                            )),
                      ),
                    ],
                  ),
                ],
              ],
            ),
          ),

          // Call button — only when the backend actually sent a number (i.e. the provider
          // consented to it being shared publicly).
          if (p.contactNumber != null) ...[
            SizedBox(width: 10.w),
            _ActionBtn(
              icon:  Icons.call_rounded,
              color: const Color(0xFF10B981),
              onTap: () => launchUrl(Uri.parse('tel:${p.contactNumber}')),
            ),
          ],
        ],
      ),
    )
        .animate(delay: delay)
        .fade(duration: 350.ms)
        .slideY(begin: 0.10, end: 0);
  }
}

class _ActionBtn extends StatelessWidget {
  const _ActionBtn({
    required this.icon,
    required this.color,
    required this.onTap,
  });
  final IconData     icon;
  final Color        color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width:  36.r,
        height: 36.r,
        decoration: BoxDecoration(
          color:  color.withValues(alpha: 0.12),
          shape:  BoxShape.circle,
        ),
        child: Icon(icon, color: color, size: 16.sp),
      ),
    );
  }
}
