import '../../../core/network/api_client.dart';
import '../models/support_models.dart';

/// SupportApiService
/// Talks to the backend for everything on the Profile tab that the Tourism Office manages from
/// the admin web (`/api/v1/support/*`), plus the account endpoints (change password, delete
/// account) and "my reviews". [ApiClient] unwraps the `{success, data}` envelope, so lists come
/// back as plain arrays and single documents as plain maps.
class SupportApiService {
  SupportApiService({ApiClient? apiClient}) : _api = apiClient ?? ApiClient();
  final ApiClient _api;

  Future<List<EmergencyContactItem>> getEmergencyContacts() async {
    final res = await _api.get('/support/emergency-contacts');
    if (res is! List) return [];
    return res.whereType<Map<String, dynamic>>().map(EmergencyContactItem.fromJson).toList();
  }

  Future<List<FaqEntry>> getFaqs() async {
    final res = await _api.get('/support/faqs');
    if (res is! List) return [];
    return res.whereType<Map<String, dynamic>>().map(FaqEntry.fromJson).toList();
  }

  /// The "Getting to Biliran" guides the Tourism Office has published, in display order.
  Future<List<TravelGateway>> getGateways() async {
    final res = await _api.get('/support/gateways');
    if (res is! List) return [];
    return res.whereType<Map<String, dynamic>>().map(TravelGateway.fromJson).toList();
  }

  /// Null when the page doesn't exist / isn't published (the backend answers 404, which
  /// [ApiClient] raises as an `ApiException` — callers treat that as "not available yet").
  Future<ContentPageData?> getContentPage(String slug) async {
    final res = await _api.get('/support/content/$slug');
    if (res is Map<String, dynamic>) return ContentPageData.fromJson(res);
    return null;
  }

  Future<void> submitIssueReport({
    required String targetType,
    String? targetId,
    String? targetLabel,
    required String message,
  }) async {
    await _api.post('/support/reports', data: {
      'targetType': targetType,
      if (targetId != null && targetId.isNotEmpty) 'targetId': targetId,
      if (targetLabel != null && targetLabel.trim().isNotEmpty) 'targetLabel': targetLabel.trim(),
      'message': message.trim(),
    });
  }

  Future<void> changePassword({required String currentPassword, required String newPassword}) async {
    await _api.patch('/auth/change-password', data: {
      'currentPassword': currentPassword,
      'newPassword': newPassword,
    });
  }

  Future<void> deleteAccount({required String password}) async {
    await _api.delete('/auth/me', data: {'password': password});
  }

  Future<List<MyReviewItem>> getMyReviews() async {
    final res = await _api.get('/reviews/mine/all');
    if (res is! List) return [];
    return res.whereType<Map<String, dynamic>>().map(MyReviewItem.fromJson).toList();
  }
}
