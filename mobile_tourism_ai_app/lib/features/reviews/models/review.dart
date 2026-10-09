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
    this.ownerReplyText,
    this.ownerReplyAt,
  });

  final String id;
  final String destinationId;
  final String userId;
  final String authorName;
  final int rating;
  final String comment;
  final String status; // visible | hidden | reported
  final DateTime createdAt;
  final String? ownerReplyText;
  final DateTime? ownerReplyAt;

  bool get hasOwnerReply => ownerReplyText != null && ownerReplyText!.isNotEmpty;

  factory Review.fromJson(Map<String, dynamic> json) {
    final userIdField = json['userId'];
    final String userId;
    final String authorName;
    if (userIdField is Map<String, dynamic>) {
      userId = userIdField['_id'] as String? ?? '';
      authorName = userIdField['fullName'] as String? ?? 'A tourist';
    } else {
      userId = userIdField as String? ?? '';
      authorName = 'A tourist';
    }
    final reply = json['ownerReply'] as Map<String, dynamic>?;
    return Review(
      id: json['_id'] as String? ?? '',
      destinationId: json['destinationId'] is Map
          ? (json['destinationId']['_id'] as String? ?? '')
          : (json['destinationId'] as String? ?? ''),
      userId: userId,
      authorName: authorName,
      rating: (json['rating'] as num?)?.toInt() ?? 0,
      comment: json['comment'] as String? ?? '',
      status: json['status'] as String? ?? 'visible',
      createdAt: DateTime.tryParse(json['createdAt'] as String? ?? '') ?? DateTime.now(),
      ownerReplyText: reply?['text'] as String?,
      ownerReplyAt: reply?['repliedAt'] != null ? DateTime.tryParse(reply!['repliedAt'] as String) : null,
    );
  }
}
