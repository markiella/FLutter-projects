import '../../../data/models/destination_model.dart';

/// What a listing's details show: its own text and lists, or — for a place to eat or stay whose field is empty — the
/// same place's main listing's (linked with "Same place as…", the Go listing first). Each field says whether it was
/// borrowed, so the screen can label it "From the main listing".
class ListingContent {
  const ListingContent({
    required this.description,
    required this.thingsToDo,
    required this.whatToBring,
    required this.safetyReminders,
    this.borrowed = const {},
  });

  final String description;
  final List<String> thingsToDo;
  final List<String> whatToBring;
  final List<String> safetyReminders;

  /// The fields taken from a linked listing: 'description', 'thingsToDo', 'whatToBring', 'safetyReminders'.
  final Set<String> borrowed;

  bool isBorrowed(String field) => borrowed.contains(field);

  /// [related]: the same place's other listings (TouristDestinationRepository.relatedOf, Go first).
  static ListingContent resolve(DestinationItem item, List<DestinationItem> related) {
    // A place to go is the main listing itself: never borrows.
    final sources = item.listingType == 'Go'
        ? const <DestinationItem>[]
        : ([...related]..sort((a, b) => (a.listingType == 'Go' ? 0 : 1).compareTo(b.listingType == 'Go' ? 0 : 1)));
    final borrowed = <String>{};

    String text(String own, String Function(DestinationItem) of, String field) {
      if (own.trim().isNotEmpty) return own;
      for (final s in sources) {
        final v = of(s);
        if (v.trim().isNotEmpty) {
          borrowed.add(field);
          return v;
        }
      }
      return own;
    }

    List<String> list(List<String> own, List<String> Function(DestinationItem) of, String field) {
      if (own.isNotEmpty) return own;
      for (final s in sources) {
        final v = of(s);
        if (v.isNotEmpty) {
          borrowed.add(field);
          return v;
        }
      }
      return own;
    }

    return ListingContent(
      description: text(item.description, (d) => d.description, 'description'),
      thingsToDo: list(item.thingsToDo, (d) => d.thingsToDo, 'thingsToDo'),
      whatToBring: list(item.whatToBring, (d) => d.whatToBring, 'whatToBring'),
      safetyReminders: list(item.safetyReminders, (d) => d.safetyReminders, 'safetyReminders'),
      borrowed: borrowed,
    );
  }
}
