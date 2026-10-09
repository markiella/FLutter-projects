/// F14 — one in-app notification, as returned by `GET /api/v1/notifications`.
class TouristNotification {
  const TouristNotification({
    required this.id,
    required this.type,
    required this.category,
    required this.title,
    required this.message,
    required this.entityType,
    required this.entityId,
    required this.createdAt,
    this.readAt,
  });

  final String id;
  final String type; // review_reply | advisory_favorite | route_available
  final String category;
  final String title;
  final String message;
  final String? entityType; // review | destination | ...
  final String? entityId;
  final DateTime createdAt;
  final DateTime? readAt;

  bool get isUnread => readAt == null;

  factory TouristNotification.fromJson(Map<String, dynamic> json) => TouristNotification(
        id: json['_id'] as String? ?? '',
        type: json['type'] as String? ?? '',
        category: json['category'] as String? ?? '',
        title: json['title'] as String? ?? '',
        message: json['message'] as String? ?? '',
        entityType: json['entityType'] as String?,
        entityId: json['entityId'] as String?,
        createdAt: DateTime.tryParse(json['createdAt'] as String? ?? '') ?? DateTime.now(),
        readAt: json['readAt'] != null ? DateTime.tryParse(json['readAt'] as String) : null,
      );
}
