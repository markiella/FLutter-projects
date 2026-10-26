/// An admin-curated local event (festival, fiesta, etc.) as returned by the backend
/// (`GET /api/v1/events` — already filtered to upcoming, active events only).
class EventItem {
  const EventItem({
    required this.id,
    required this.title,
    required this.description,
    required this.category,
    required this.startDate,
    required this.location,
    this.endDate,
    this.imageUrl,
  });

  final String id;
  final String title;
  final String description;
  final String category;
  final DateTime startDate;
  final DateTime? endDate;
  final String location;
  final String? imageUrl;

  bool get isMultiDay => endDate != null && endDate!.difference(startDate).inHours > 20;

  factory EventItem.fromJson(Map<String, dynamic> json) {
    return EventItem(
      id: json['_id'] as String? ?? '',
      title: json['title'] as String? ?? '',
      description: json['description'] as String? ?? '',
      category: json['category'] as String? ?? 'Other',
      startDate: DateTime.tryParse(json['startDate'] as String? ?? '') ?? DateTime.now(),
      endDate: json['endDate'] != null ? DateTime.tryParse(json['endDate'] as String) : null,
      location: json['location'] as String? ?? '',
      imageUrl: json['imageUrl'] as String?,
    );
  }
}
