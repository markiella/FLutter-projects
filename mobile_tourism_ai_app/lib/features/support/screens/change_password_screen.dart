import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:go_router/go_router.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../services/support_api_service.dart';
import 'package:mobile_tourism_ai_app/core/widgets/app_toast.dart';

/// Profile → Account & Security → Change password. Needs the current password (the server
/// checks it), then a new one entered twice.
class ChangePasswordScreen extends StatefulWidget {
  const ChangePasswordScreen({super.key});

  @override
  State<ChangePasswordScreen> createState() => _ChangePasswordScreenState();
}

class _ChangePasswordScreenState extends State<ChangePasswordScreen> {
  final _formKey = GlobalKey<FormState>();
  final _current = TextEditingController();
  final _new = TextEditingController();
  final _confirm = TextEditingController();
  final _api = SupportApiService();

  bool _showCurrent = false;
  bool _showNew = false;
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _current.dispose();
    _new.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() { _submitting = true; _error = null; });
    try {
      await _api.changePassword(currentPassword: _current.text, newPassword: _new.text);
      if (!mounted) return;
      AppToast.success(context, 'Password changed.');
      context.pop();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _error = e is ApiException ? e.message : 'Could not change your password. Please try again.';
      });
    }
  }

  InputDecoration _decoration(String label, bool visible, VoidCallback toggle) => InputDecoration(
        labelText: label,
        border: const OutlineInputBorder(),
        suffixIcon: IconButton(
          icon: Icon(visible ? Icons.visibility_off_outlined : Icons.visibility_outlined),
          onPressed: toggle,
        ),
      );

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Change password')),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: EdgeInsets.fromLTRB(20.w, 20.h, 20.w, 40.h),
          children: [
            TextFormField(
              controller: _current,
              obscureText: !_showCurrent,
              decoration: _decoration('Current password', _showCurrent, () => setState(() => _showCurrent = !_showCurrent)),
              validator: (v) => (v == null || v.isEmpty) ? 'Enter your current password' : null,
            ),
            SizedBox(height: 16.h),
            TextFormField(
              controller: _new,
              obscureText: !_showNew,
              decoration: _decoration('New password', _showNew, () => setState(() => _showNew = !_showNew)),
              validator: (v) {
                if (v == null || v.length < 6) return 'Use at least 6 characters';
                if (v == _current.text) return 'Choose a different password from your current one';
                return null;
              },
            ),
            SizedBox(height: 16.h),
            TextFormField(
              controller: _confirm,
              obscureText: !_showNew,
              decoration: const InputDecoration(labelText: 'Confirm new password', border: OutlineInputBorder()),
              validator: (v) => v != _new.text ? 'Passwords do not match' : null,
            ),
            if (_error != null) ...[
              SizedBox(height: 12.h),
              Text(_error!, style: TextStyle(fontSize: 12.5.sp, color: AppColors.danger)),
            ],
            SizedBox(height: 22.h),
            FilledButton(
              onPressed: _submitting ? null : _submit,
              style: FilledButton.styleFrom(padding: EdgeInsets.symmetric(vertical: 14.h)),
              child: _submitting
                  ? SizedBox(width: 18.r, height: 18.r, child: const CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Text('Update password'),
            ),
            SizedBox(height: 12.h),
            Text(
              'Forgot your current password? Log out and use “Forgot password” on the login screen.',
              style: TextStyle(fontSize: 11.5.sp, color: AppColors.textSecondary, height: 1.4),
            ),
          ],
        ),
      ),
    );
  }
}
