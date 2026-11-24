import 'package:flutter/material.dart';

/// The three kinds of listing a tourist browses — the Home tabs, the map filters and the list pages share these names.
class ListingTabs {
  ListingTabs._();

  static const types = ['Go', 'Eat', 'Stay'];

  /// "Where to go" / "Where to eat" / "Where to stay".
  static String label(String type) => switch (type) {
        'Eat' => 'Where to eat',
        'Stay' => 'Where to stay',
        _ => 'Where to go',
      };

  /// Short chip text on a details screen: "Go" / "Eat" / "Stay".
  static String short(String type) => switch (type) {
        'Eat' => 'Eat',
        'Stay' => 'Stay',
        _ => 'Go',
      };

  static IconData icon(String type) => switch (type) {
        'Eat' => Icons.restaurant_rounded,
        'Stay' => Icons.hotel_rounded,
        _ => Icons.explore_rounded,
      };

  /// The list heading: "Popular destinations" / "Places to eat" / "Places to stay".
  static String listTitle(String type, {required String goTitle}) => switch (type) {
        'Eat' => 'Places to eat',
        'Stay' => 'Places to stay',
        _ => goTitle,
      };

  /// What an empty tab says (never a blank area).
  static String empty(String type, {required String goText}) => switch (type) {
        'Eat' => 'No places to eat listed yet',
        'Stay' => 'No places to stay listed yet',
        _ => goText,
      };

  /// The search box hint on a list page.
  static String searchHint(String type) => switch (type) {
        'Eat' => 'Search places to eat',
        'Stay' => 'Search places to stay',
        _ => 'Search destinations',
      };
}

/// What the destinations list page shows: one tab, optionally one category of it.
class ListingArgs {
  const ListingArgs({this.listingType = 'Go', this.category});
  final String listingType;
  final String? category;
}
