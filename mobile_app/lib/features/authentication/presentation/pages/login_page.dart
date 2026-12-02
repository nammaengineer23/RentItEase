import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../l10n/app_localizations.dart';
import '../../providers/authentication_provider.dart';
import '../../services/firebase_phone_otp_service.dart';
import '../widgets/auth_header.dart';
import '../widgets/otp_code_dialog.dart';
import '../widgets/social_login_button.dart';

class LoginPage extends ConsumerStatefulWidget {
  final VoidCallback onRegister;

  const LoginPage({super.key, required this.onRegister});

  @override
  ConsumerState<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends ConsumerState<LoginPage> {
  void _openAuthenticatedHome(AuthenticationProvider provider) {
    final role = provider.authResponse?.user.role.trim().toUpperCase();
    switch (role) {
      case 'ADMIN':
        context.go('/admin/dashboard');
        break;
      case 'OWNER':
        context.go('/owner/dashboard');
        break;
      default:
        context.go('/home');
    }
  }

  void _showError(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message), backgroundColor: Colors.red),
    );
  }

  Future<void> _googleLogin() async {
    final provider = ref.read(authenticationProvider);
    final success = await provider.signInWithGoogle(createAccount: false);

    if (!mounted) return;
    if (success) {
      _openAuthenticatedHome(provider);
      return;
    }

    if (provider.errorMessage?.contains('Complete phone verification') ??
        false) {
      final controller = TextEditingController();
      final phone = await showDialog<String>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: const Text('Verify phone number'),
          content: TextField(
            controller: controller,
            keyboardType: TextInputType.phone,
            maxLength: 10,
            decoration: const InputDecoration(
              labelText: 'Indian mobile number',
              prefixText: '+91 ',
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () =>
                  Navigator.pop(dialogContext, controller.text.trim()),
              child: const Text('Verify'),
            ),
          ],
        ),
      );
      controller.dispose();
      if (!mounted || phone == null) return;
      if (!RegExp(r'^\d{10}.hasMatch(phone)) {
        _showError('Enter a valid 10-digit phone number.');
        return;
      }

      try {
        final phoneToken = await FirebasePhoneOtpService().verifyPhone(
          phoneNumber: '+91$phone',
          requestCode: () => showOtpCodeDialog(
            context,
            title: context.tr('verifyPhoneNumber'),
            destination: '+91 $phone',
          ),
        );
        if (await provider.completeGoogleRegistration(phoneToken) && mounted) {
          _openAuthenticatedHome(provider);
          return;
        }
      } catch (error) {
        if (mounted) _showError(error.toString());
        return;
      }
    }

    if (mounted) {
      _showError(provider.errorMessage ?? context.tr('googleSignInFailed'));
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = ref.watch(authenticationProvider);

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  AuthHeader(
                    title: context.tr('welcomeBack'),
                    subtitle: context.tr('loginSubtitle'),
                  ),
                  const SizedBox(height: 32),
                  SocialLoginButton(
                    isLoading: provider.isLoading,
                    onPressed: _googleLogin,
                  ),
                  const SizedBox(height: 20),
                  const Text(
                    'Sign in securely with your Google account.',
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 28),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(context.tr('noAccount')),
                      TextButton(
                        onPressed: widget.onRegister,
                        child: Text(context.tr('signUp')),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
).hasMatch(phone)) {
        _showError('Enter a valid 10-digit phone number.');
        return;
      }

      try {
        final phoneToken = await FirebasePhoneOtpService().verifyPhone(
          phoneNumber: '+91$phone',
          requestCode: () => showOtpCodeDialog(
            context,
            title: context.tr('verifyPhoneNumber'),
            destination: '+91 $phone',
          ),
        );
        if (await provider.completeGoogleRegistration(phoneToken) && mounted) {
          _openAuthenticatedHome(provider);
          return;
        }
      } catch (error) {
        if (mounted) _showError(error.toString());
        return;
      }
    }

    if (mounted) {
      _showError(provider.errorMessage ?? context.tr('googleSignInFailed'));
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = ref.watch(authenticationProvider);

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  AuthHeader(
                    title: context.tr('welcomeBack'),
                    subtitle: context.tr('loginSubtitle'),
                  ),
                  const SizedBox(height: 32),
                  SocialLoginButton(
                    isLoading: provider.isLoading,
                    onPressed: _googleLogin,
                  ),
                  const SizedBox(height: 20),
                  const Text(
                    'Sign in securely with your Google account.',
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 28),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(context.tr('noAccount')),
                      TextButton(
                        onPressed: widget.onRegister,
                        child: Text(context.tr('signUp')),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
