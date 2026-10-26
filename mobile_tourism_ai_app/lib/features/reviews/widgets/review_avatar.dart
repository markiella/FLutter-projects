import 'package:flutter/material.dart';

const _avatarColors = [
  Color(0xFF1E3A8A), Color(0xFF0891B2), Color(0xFF059669), Color(0xFF7C3AED),
  Color(0xFFB45309), Color(0xFFBE123C), Color(0xFF0F766E), Color(0xFF4338CA),
];

/// A reviewer's avatar — their real photo when they've set one (`User.avatarUrl`), otherwise a
/// consistent colored initials circle derived from their name. Most tourists won't have a photo
/// yet (there's no upload flow in the app today), so the initials fallback is the common case,
/// not an error state.
class ReviewAvatar extends StatelessWidget {
  const ReviewAvatar({super.key, required this.name, this.avatarUrl, this.size = 36});

  final String name;
  final String? avatarUrl;
  final double size;

  String get _initials {
    final parts = name.trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
    if (parts.isEmpty) return '?';
    if (parts.length == 1) return parts.first.substring(0, 1).toUpperCase();
    return (parts.first.substring(0, 1) + parts.last.substring(0, 1)).toUpperCase();
  }

  Color get _color => _avatarColors[name.hashCode.abs() % _avatarColors.length];

  @override
  Widget build(BuildContext context) {
    final url = avatarUrl;
    if (url == null || url.isEmpty) return _initialsCircle();

    return ClipOval(
      child: Image.network(
        url,
        width: size,
        height: size,
        fit: BoxFit.cover,
        errorBuilder: (context, error, stack) => _initialsCircle(),
        loadingBuilder: (context, child, progress) => progress == null ? child : _initialsCircle(),
      ),
    );
  }

  Widget _initialsCircle() {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(color: _color, shape: BoxShape.circle),
      alignment: Alignment.center,
      child: Text(
        _initials,
        style: TextStyle(
          color: Colors.white,
          fontWeight: FontWeight.w700,
          fontSize: size * 0.4,
        ),
      ),
    );
  }
}
