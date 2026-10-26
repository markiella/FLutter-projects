import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../data/models/destination_model.dart';
import '../../destinations/repositories/destination_repository.dart';
import '../services/support_api_service.dart';
import 'package:mobile_tourism_ai_app/core/widgets/app_toast.dart';

/// Profile → Report a problem. Sends wrong/outdated-information reports to the Tourism Office;
/// admins triage them in Admin Web → Issue Reports. Entered through `openReportProblem`, which
/// makes a guest log in first.
class ReportProblemScreen extends StatefulWidget {
  const ReportProblemScreen({super.key, this.initialDestinationId, this.initialDestinationName});

  /// Pre-selects a destination (when reported from that destination's own page).
  final String? initialDestinationId;
  final String? initialDestinationName;

  @override
  State<ReportProblemScreen> createState() => _ReportProblemScreenState();
}

class _ReportProblemScreenState extends State<ReportProblemScreen> {
  static const _types = [
    (key: 'destination', label: 'A destination', icon: Icons.place_outlined),
    (key: 'route', label: 'A route or fare', icon: Icons.alt_route_rounded),
    (key: 'starting_point', label: 'A terminal / port', icon: Icons.directions_bus_outlined),
    (key: 'app', label: 'The app', icon: Icons.phone_android_rounded),
    (key: 'other', label: 'Something else', icon: Icons.more_horiz_rounded),
  ];

  final _api = SupportApiService();
  final _messageCtrl = TextEditingController();
  final _labelCtrl = TextEditingController();

  String _type = 'destination';
  DestinationItem? _destination;
  bool _submitting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _messageCtrl.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _messageCtrl.dispose();
    _labelCtrl.dispose();
    super.dispose();
  }

  bool get _canSend => _messageCtrl.text.trim().length >= 10 && !_submitting;

  Future<void> _submit() async {
    setState(() { _submitting = true; _error = null; });
    try {
      String? targetId;
      String? label;
      if (_type == 'destination') {
        targetId = _destination?.backendId ?? widget.initialDestinationId;
        label = _destination?.title ?? widget.initialDestinationName;
      } else {
        label = _labelCtrl.text;
      }
      await _api.submitIssueReport(
        targetType: _type,
        targetId: targetId,
        targetLabel: label,
        message: _messageCtrl.text,
      );
      if (!mounted) return;
      AppToast.success(context, 'Thanks — your report was sent to the Tourism Office.');
      context.pop();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _error = e is ApiException ? e.message : 'Could not send your report. Please try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final destinations = context.watch<TouristDestinationRepository>().destinations
        .where((d) => d.backendId != null)
        .toList();
    // Keep a pre-selected destination valid even if the list reloads.
    _destination ??= widget.initialDestinationId == null
        ? null
        : destinations.where((d) => d.backendId == widget.initialDestinationId).firstOrNull;

    return Scaffold(
      appBar: AppBar(title: const Text('Report a problem')),
      body: ListView(
        padding: EdgeInsets.fromLTRB(20.w, 16.h, 20.w, 40.h),
        children: [
          Text('What is it about?', style: TextStyle(fontSize: 14.sp, fontWeight: FontWeight.w800)),
          SizedBox(height: 10.h),
          Wrap(
            spacing: 8.w,
            runSpacing: 8.h,
            children: [
              for (final t in _types)
                ChoiceChip(
                  avatar: Icon(t.icon, size: 16.sp),
                  label: Text(t.label),
                  selected: _type == t.key,
                  onSelected: (_) => setState(() => _type = t.key),
                ),
            ],
          ),
          SizedBox(height: 18.h),
          if (_type == 'destination')
            DropdownButtonFormField<DestinationItem>(
              initialValue: _destination,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Which destination?', border: OutlineInputBorder()),
              items: [
                for (final d in destinations)
                  DropdownMenuItem(value: d, child: Text(d.title, overflow: TextOverflow.ellipsis)),
              ],
              onChanged: (d) => setState(() => _destination = d),
            )
          else if (_type != 'app')
            TextField(
              controller: _labelCtrl,
              maxLength: 160,
              decoration: InputDecoration(
                labelText: _type == 'route'
                    ? 'Which route? (e.g. Naval → Kawayan)'
                    : _type == 'starting_point'
                        ? 'Which terminal or port?'
                        : 'What is it about? (optional)',
                border: const OutlineInputBorder(),
              ),
            ),
          SizedBox(height: 14.h),
          TextField(
            controller: _messageCtrl,
            maxLines: 6,
            maxLength: 1000,
            decoration: const InputDecoration(
              labelText: 'Describe the problem',
              hintText: 'What is wrong, and what should it say instead?',
              alignLabelWithHint: true,
              border: OutlineInputBorder(),
            ),
          ),
          if (_error != null) ...[
            SizedBox(height: 6.h),
            Text(_error!, style: TextStyle(fontSize: 12.sp, color: AppColors.danger)),
          ],
          SizedBox(height: 18.h),
          SizedBox(
            width: double.infinity,
            child: FilledButton.icon(
              onPressed: _canSend ? _submit : null,
              icon: _submitting
                  ? SizedBox(width: 16.r, height: 16.r, child: const CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Icon(Icons.send_rounded),
              label: const Text('Send report'),
              style: FilledButton.styleFrom(padding: EdgeInsets.symmetric(vertical: 14.h)),
            ),
          ),
          SizedBox(height: 10.h),
          Text(
            'At least 10 characters. The Tourism Office reviews every report; we may contact you at your account email.',
            style: TextStyle(fontSize: 11.sp, color: AppColors.textSecondary, height: 1.4),
          ),
        ],
      ),
    );
  }
}
