/// F18 — a tourist's review of a destination, as returned by the backend.
class Review {
  const Review({
    required this.id,
    required this.destinationId,
    required this.userId,
    required this.authorName,
    required this.rating,
    required this.comment,
    required this.status,
    required this.createdAt,
    this.destinationName,
    this.authorAvatarUrl,
    this.ownerReplyText,
    this.ownerReplyAt,
  });

  final String id;
  final String destinationId;
  final String userId;
  final String authorName;

  /// Empty/null when the reviewer hasn't set a profile photo — there is no upload flow for this
  /// yet, so most reviews won't have one; callers fall back to an initials avatar.
  final String? authorAvatarUrl;
  final int rating;
  final String comment;
  final String status; // visible | hidden | reported
  final DateTime createdAt;

  /// Only present when the backend populated `destinationId` (e.g. the cross-destination
  /// "recent reviews" feed) — null on a per-destination list, where the caller already knows
  /// which destination it asked for.
  final String? destinationName;
  final String? ownerReplyText;
  final DateTime? ownerReplyAt;

  bool get hasOwnerReply => ownerReplyText != null && ownerReplyText!.isNotEmpty;

  factory Review.fromJson(Map<String, dynamic> json) {
    final userIdField = json['userId'];
    final String userId;
    final String authorName;
    String? authorAvatarUrl;
    if (userIdField is Map<String, dynamic>) {
      userId = userIdField['_id'] as String? ?? '';
      authorName = userIdField['fullName'] as String? ?? 'A tourist';
      final avatar = userIdField['avatarUrl'] as String?;
      authorAvatarUrl = (avatar != null && avatar.isNotEmpty) ? avatar : null;
    } else {
      userId = userIdField as String? ?? '';
      authorName = 'A tourist';
    }
    final reply = json['ownerReply'] as Map<String, dynamic>?;
    final destField = json['destinationId'];
    return Review(
      id: json['_id'] as String? ?? '',
      destinationId: destField is Map
          ? (destField['_id'] as String? ?? '')
          : (destField as String? ?? ''),
      destinationName: destField is Map ? destField['name'] as String? : null,
      userId: userId,
      authorName: authorName,
      authorAvatarUrl: authorAvatarUrl,
      rating: (json['rating'] as num?)?.toInt() ?? 0,
      comment: json['comment'] as String? ?? '',
      status: json['status'] as String? ?? 'visible',
      createdAt: DateTime.tryParse(json['createdAt'] as String? ?? '') ?? DateTime.now(),
      ownerReplyText: reply?['text'] as String?,
      ownerReplyAt: reply?['repliedAt'] != null ? DateTime.tryParse(reply!['repliedAt'] as String) : null,
    );
  }
}
