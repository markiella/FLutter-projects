import 'package:flutter/foundation.dart';

import '../../auth/repositories/auth_repository.dart';
import '../models/tourist_notification.dart';
import '../services/notification_api_service.dart';

/// F14 — in-app notification inbox state. No push notifications (that needs Firebase Cloud
/// Messaging, a dependency this project hasn't added) — the badge/list only ever refresh when
/// something in the app calls [refreshUnreadCount] or [loadInbox] (e.g. on Home load, on
/// returning from the inbox screen). Guests have no feed at all — every method is a silent no-op
/// when not logged in, never throws for that reason.
class TouristNotificationRepository extends ChangeNotifier {
  final NotificationApiService _apiService;

  TouristNotificationRepository({NotificationApiService? apiService})
      : _apiService = apiService ?? NotificationApiService();

  int _unreadCount = 0;
  List<TouristNotification> _items = [];
  bool _loading = false;

  int get unreadCount => _unreadCount;
  List<TouristNotification> get items => List.unmodifiable(_items);
  bool get isLoading => _loading;

  Future<void> refreshUnreadCount() async {
    if (!AuthRepository.instance.isLoggedIn) {
      _unreadCount = 0;
      notifyListeners();
      return;
    }
    try {
      _unreadCount = await _apiService.getUnreadCount();
      notifyListeners();
    } catch (_) {
      // Best-effort — the badge just doesn't update this time.
    }
  }

  Future<void> loadInbox() async {
    if (!AuthRepository.instance.isLoggedIn) {
      _items = [];
      notifyListeners();
      return;
    }
    _loading = true;
    notifyListeners();
    try {
      _items = await _apiService.getNotifications();
    } catch (_) {
      _items = [];
    } finally {
      _loading = false;
      notifyListeners();
    }
  }

  Future<void> markRead(TouristNotification notification) async {
    if (!notification.isUnread) return;
    try {
      await _apiService.markRead(notification.id);
      final index = _items.indexWhere((n) => n.id == notification.id);
      if (index != -1) {
        _items[index] = TouristNotification(
          id: notification.id,
          type: notification.type,
          category: notification.category,
          title: notification.title,
          message: notification.message,
          entityType: notification.entityType,
          entityId: notification.entityId,
          createdAt: notification.createdAt,
          readAt: DateTime.now(),
        );
      }
      if (_unreadCount > 0) _unreadCount--;
      notifyListeners();
    } catch (_) {
      // Best-effort.
    }
  }

  Future<void> markAllRead() async {
    try {
      await _apiService.markAllRead();
      await loadInbox();
      await refreshUnreadCount();
    } catch (_) {
      // Best-effort.
    }
  }
}
