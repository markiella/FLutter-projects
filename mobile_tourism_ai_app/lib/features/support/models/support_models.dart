// Models for everything the Profile tab loads from the backend (managed in the admin web).

class EmergencyContactItem {
  const EmergencyContactItem({
    required this.id,
    required this.name,
    required this.category,
    required this.phone,
    this.municipality = '',
    this.description = '',
  });

  final String id;
  final String name;
  final String category;

  /// Empty means the Tourism Office hasn't entered a number yet (a placeholder entry).
  final String phone;
  final String municipality;
  final String description;

  bool get hasPhone => phone.trim().isNotEmpty;

  /// The dialable form: digits plus a leading `+` (and `#`/`*` for short codes) — spaces,
  /// brackets and dashes the admin typed for readability are stripped.
  String get dialable => phone.replaceAll(RegExp(r'[^0-9+#*]'), '');

  factory EmergencyContactItem.fromJson(Map<String, dynamic> j) => EmergencyContactItem(
        id: (j['_id'] ?? '').toString(),
        name: (j['name'] ?? '').toString(),
        category: (j['category'] ?? 'Other').toString(),
        phone: (j['phone'] ?? '').toString(),
        municipality: (j['municipality'] ?? '').toString(),
        description: (j['description'] ?? '').toString(),
      );

  Map<String, dynamic> toJson() => {
        '_id': id,
        'name': name,
        'category': category,
        'phone': phone,
        'municipality': municipality,
        'description': description,
      };
}

class FaqEntry {
  const FaqEntry({
    required this.id,
    required this.question,
    required this.answer,
    this.category = 'General',
  });

  final String id;
  final String question;
  final String answer;
  final String category;

  factory FaqEntry.fromJson(Map<String, dynamic> j) => FaqEntry(
        id: (j['_id'] ?? '').toString(),
        question: (j['question'] ?? '').toString(),
        answer: (j['answer'] ?? '').toString(),
        category: (j['category'] ?? 'General').toString(),
      );

  Map<String, dynamic> toJson() => {
        '_id': id,
        'question': question,
        'answer': answer,
        'category': category,
      };
}

/// A legal / about / credits / contact page. [meta] holds the structured extras (contact details,
/// share text, store links) — values are always strings, empty when not provided.
class ContentPageData {
  const ContentPageData({
    required this.slug,
    required this.title,
    required this.body,
    this.meta = const {},
  });

  final String slug;
  final String title;
  final String body;
  final Map<String, String> meta;

  String metaValue(String key) => (meta[key] ?? '').trim();

  factory ContentPageData.fromJson(Map<String, dynamic> j) {
    final rawMeta = j['meta'];
    final meta = <String, String>{};
    if (rawMeta is Map) {
      rawMeta.forEach((k, v) => meta[k.toString()] = (v ?? '').toString());
    }
    return ContentPageData(
      slug: (j['slug'] ?? '').toString(),
      title: (j['title'] ?? '').toString(),
      body: (j['body'] ?? '').toString(),
      meta: meta,
    );
  }

  Map<String, dynamic> toJson() => {'slug': slug, 'title': title, 'body': body, 'meta': meta};
}

/// One of the signed-in tourist's own reviews, with just enough of its destination to show a title.
class MyReviewItem {
  const MyReviewItem({
    required this.id,
    required this.destinationId,
    required this.destinationName,
    required this.rating,
    required this.comment,
    required this.status,
    required this.createdAt,
  });

  final String id;
  final String destinationId;
  final String destinationName;
  final int rating;
  final String comment;

  /// 'visible' | 'hidden' | 'reported'
  final String status;
  final DateTime? createdAt;

  bool get isPublic => status == 'visible';

  factory MyReviewItem.fromJson(Map<String, dynamic> j) {
    final dest = j['destinationId'];
    final destMap = dest is Map ? dest : const {};
    return MyReviewItem(
      id: (j['_id'] ?? '').toString(),
      destinationId: (destMap['_id'] ?? dest ?? '').toString(),
      destinationName: (destMap['name'] ?? 'Destination').toString(),
      rating: (j['rating'] as num?)?.toInt() ?? 0,
      comment: (j['comment'] ?? '').toString(),
      status: (j['status'] ?? 'visible').toString(),
      createdAt: DateTime.tryParse((j['createdAt'] ?? '').toString()),
    );
  }
}

/// One step of a [TravelGateway]: e.g. Van, Tacloban → Naval Bus/Van Terminal, ~3 h, ₱200.
class GatewayStep {
  const GatewayStep({
    required this.mode,
    required this.fromName,
    required this.toName,
    this.durationText = '',
    this.fareText = '',
    this.note = '',
  });

  final String mode;
  final String fromName;
  final String toName;
  final String durationText;
  final String fareText;
  final String note;

  factory GatewayStep.fromJson(Map<String, dynamic> j) => GatewayStep(
        mode: (j['mode'] ?? 'Other').toString(),
        fromName: (j['fromName'] ?? '').toString(),
        toName: (j['toName'] ?? '').toString(),
        durationText: (j['durationText'] ?? '').toString(),
        fareText: (j['fareText'] ?? '').toString(),
        note: (j['note'] ?? '').toString(),
      );

  Map<String, dynamic> toJson() => {
        'mode': mode,
        'fromName': fromName,
        'toName': toName,
        'durationText': durationText,
        'fareText': fareText,
        'note': note,
      };
}

/// "Getting to Biliran": one way to reach the island from outside, kept current by the Tourism Office.
class TravelGateway {
  const TravelGateway({
    required this.id,
    required this.name,
    required this.steps,
    this.summary = '',
    this.arrivalStartingPoint = '',
    this.totalTimeText = '',
    this.fareRangeText = '',
    this.tips = const [],
    this.updatedAt,
  });

  final String id;
  final String name;
  final String summary;
  final List<GatewayStep> steps;

  /// The Biliran starting point this journey ends at ('' when not set): Plan trip can continue from there.
  final String arrivalStartingPoint;
  final String totalTimeText;
  final String fareRangeText;
  final List<String> tips;
  final DateTime? updatedAt;

  factory TravelGateway.fromJson(Map<String, dynamic> j) => TravelGateway(
        id: (j['_id'] ?? '').toString(),
        name: (j['name'] ?? '').toString(),
        summary: (j['summary'] ?? '').toString(),
        steps: ((j['steps'] as List?) ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(GatewayStep.fromJson)
            .toList(),
        arrivalStartingPoint: (j['arrivalStartingPoint'] ?? '').toString(),
        totalTimeText: (j['totalTimeText'] ?? '').toString(),
        fareRangeText: (j['fareRangeText'] ?? '').toString(),
        tips: ((j['tips'] as List?) ?? const []).map((t) => t.toString()).where((t) => t.trim().isNotEmpty).toList(),
        updatedAt: DateTime.tryParse((j['updatedAt'] ?? '').toString()),
      );

  Map<String, dynamic> toJson() => {
        '_id': id,
        'name': name,
        'summary': summary,
        'steps': steps.map((s) => s.toJson()).toList(),
        'arrivalStartingPoint': arrivalStartingPoint,
        'totalTimeText': totalTimeText,
        'fareRangeText': fareRangeText,
        'tips': tips,
        'updatedAt': updatedAt?.toIso8601String(),
      };
}
