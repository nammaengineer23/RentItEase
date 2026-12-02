import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../l10n/app_localizations.dart';
import '../../providers/authentication_provider.dart';
import '../widgets/auth_header.dart';
import '../widgets/social_login_button.dart';

class RegisterPage extends ConsumerStatefulWidget {
  final VoidCallback onLogin;

  const RegisterPage({super.key, required this.onLogin});

  @override
  ConsumerState<RegisterPage> createState() => _RegisterPageState();
}

class _RegisterPageState extends ConsumerState<RegisterPage> {
  Future<void> _googleRegister() async {
    final provider = ref.read(authenticationProvider);
    final success = await provider.signInWithGoogle();

    if (!mounted) return;
    if (success) {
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
      return;
    }

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(provider.errorMessage ?? context.tr('googleSignupFailed')),
        backgroundColor: Colors.red,
      ),
    );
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
                    title: context.tr('createAccount'),
                    subtitle: context.tr('registerSubtitle'),
                  ),
                  const SizedBox(height: 32),
                  SocialLoginButton(
                    isLoading: provider.isLoading,
                    onPressed: _googleRegister,
                  ),
                  const SizedBox(height: 20),
                  const Text(
                    'Create your RentItEase account using your verified Google account.',
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 28),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(context.tr('alreadyHaveAccount')),
                      TextButton(
                        onPressed: widget.onLogin,
                        child: Text(context.tr('login')),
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
