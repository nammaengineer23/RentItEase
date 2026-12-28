import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../../core/network/api_client.dart';
import 'youtube_oauth_resume_refresh_gate.dart';

typedef YoutubeAuthorizationLauncher = Future<bool> Function(Uri uri);

class OwnerYoutubeConnectionPage extends StatefulWidget {
  const OwnerYoutubeConnectionPage({super.key, this.dio, this.authorizationLauncher});

  /// Optional client for deterministic widget tests; production uses ApiClient.
  final Dio? dio;
  final YoutubeAuthorizationLauncher? authorizationLauncher;

  @override
  State<OwnerYoutubeConnectionPage> createState() => _OwnerYoutubeConnectionPageState();
}

class _OwnerYoutubeConnectionPageState extends State<OwnerYoutubeConnectionPage>
    with WidgetsBindingObserver {
  Dio get _dio => widget.dio ?? ApiClient.shared.dio;

  bool _loading = true;
  bool _connecting = false;
  int _statusRequestSequence = 0;
  final YoutubeOAuthResumeRefreshGate _resumeRefreshGate =
      YoutubeOAuthResumeRefreshGate();
  String? _error;
  List<Map<String, dynamic>> _connections = const [];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _loadConnections();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed &&
        _resumeRefreshGate.onAppResumed()) {
      _loadConnections(afterOAuthReturn: true);
    }
  }

  Future<void> _loadConnections({bool afterOAuthReturn = false}) async {
    final requestSequence = ++_statusRequestSequence;
    setState(() { _loading = true; _error = null; });
    try {
      final response = await _dio.get<dynamic>(
        '/social-media/youtube/connection',
        options: Options(headers: const {'Cache-Control': 'no-cache'}),
      );
      final data = _unwrap(response.data);
      final raw = data is Map ? data['connections'] : null;
      final connections = raw is List
          ? raw.whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList()
          : <Map<String, dynamic>>[];
      if (!mounted || requestSequence != _statusRequestSequence) return;
      setState(() {
        _connections = connections;
        _loading = false;
        // A browser return does not prove consent was denied. Report only the
        // authoritative outcome: no channel is currently connected.
        _error = afterOAuthReturn && connections.isEmpty
            ? 'No YouTube channel was connected. You can try again.'
            : null;
      });
    } catch (error) {
      if (!mounted || requestSequence != _statusRequestSequence) return;
      setState(() { _loading = false; _error = _safeMessage(error); });
    }
  }

  Future<void> _connect() async {
    setState(() { _connecting = true; _error = null; });
    try {
      final response = await _dio.post<dynamic>(
        '/social-media/youtube/oauth/start',
      );
      // The user may have navigated away while the Worker request was pending.
      // Do not launch an external browser for a page that no longer exists.
      if (!mounted) return;
      final data = _unwrap(response.data);
      final url = data is Map ? data['authorizationUrl']?.toString() : null;
      final uri = url == null ? null : Uri.tryParse(url);
      if (uri == null || uri.scheme != 'https' || uri.host != 'accounts.google.com') {
        throw const FormatException('The server returned an invalid Google authorization URL.');
      }
      _resumeRefreshGate.markAwaitingReturn();
      final launched = await (widget.authorizationLauncher?.call(uri) ??
          launchUrl(uri, mode: LaunchMode.externalApplication));
      if (!launched) {
        _resumeRefreshGate.cancel();
        throw const FormatException('Could not open Google authorization. Please try again.');
      }
    } catch (error) {
      // Any failed start/launch must disarm the resume refresh gate. This also
      // covers platform exceptions thrown by the external URL launcher.
      _resumeRefreshGate.cancel();
      if (mounted) setState(() { _error = _safeMessage(error); });
    } finally {
      if (mounted) setState(() { _connecting = false; });
    }
  }

  Future<void> _disconnect(String credentialId) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Disconnect YouTube?'),
        content: const Text('This removes the saved RentItEase connection. If Google cannot confirm remote revocation, review access in your Google Account.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(dialogContext, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(dialogContext, true), child: const Text('Disconnect')),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() { _loading = true; _error = null; });
    try {
      await _dio.delete<dynamic>(
        '/social-media/youtube/connection/$credentialId',
      );
      await _loadConnections();
    } on DioException catch (error) {
      if (!mounted) return;
      final status = error.response?.statusCode;
      setState(() {
        _loading = false;
        _error = status == 409
            ? 'The connection changed. Refresh and try again.'
            : status == 404
                ? 'That connection no longer exists. Refresh the status.'
                : _safeMessage(error);
      });
    } catch (error) {
      if (!mounted) return;
      setState(() { _loading = false; _error = _safeMessage(error); });
    }
  }

  dynamic _unwrap(dynamic value) {
    var current = value;
    while (current is Map && current['data'] != null) {
      current = current['data'];
    }
    return current;
  }

  String _safeMessage(Object error) {
    if (error is DioException) {
      final status = error.response?.statusCode;
      if (status == 403) return 'Only owner or admin accounts can manage YouTube connections.';
      if (status == 503) return 'YouTube connection is temporarily unavailable. Check Worker configuration.';
      if (status == 429) return 'Too many attempts. Please wait and try again.';
      return 'The YouTube request could not be completed. Please try again.';
    }
    if (error is FormatException) return error.message;
    return 'The YouTube request could not be completed. Please try again.';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('YouTube connection'),
        actions: [
          IconButton(
            tooltip: 'Refresh connection status',
            onPressed: _loading ? null : _loadConnections,
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Row(
                    children: [
                      Icon(Icons.play_circle_outline, size: 30),
                      SizedBox(width: 12),
                      Expanded(child: Text('Connect your YouTube channel', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600))),
                    ],
                  ),
                  const SizedBox(height: 12),
                  const Text('Authorize RentItEase through Google. Your refresh token and OAuth secrets stay on the backend Worker; this app only receives safe channel details.'),
                  const SizedBox(height: 16),
                  FilledButton.icon(
                    onPressed: _connecting ? null : _connect,
                    icon: _connecting
                        ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                        : const Icon(Icons.link),
                    label: Text(_connecting ? 'Opening Google…' : 'Connect YouTube'),
                  ),
                  const SizedBox(height: 8),
                  const Text('After Google authorization completes in your browser, return to this app. Connection status refreshes automatically when the app resumes; you can also use the refresh button.', style: TextStyle(fontSize: 12)),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          const Text('Connected channels', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
          const SizedBox(height: 8),
          if (_loading) const Center(child: Padding(
            padding: EdgeInsets.all(24),
            child: CircularProgressIndicator(),
          )),
          if (!_loading && _error == null && _connections.isEmpty)
            const Card(child: ListTile(
              leading: Icon(Icons.link_off),
              title: Text('No YouTube channel connected'),
              subtitle: Text('Connect a channel to make it available for future publishing workflows.'),
            )),
          if (!_loading) ..._connections.map((connection) {
            final channel = connection['channel'] is Map
                ? Map<String, dynamic>.from(connection['channel'] as Map)
                : <String, dynamic>{};
            final id = connection['id']?.toString() ?? '';
            return Card(
              child: ListTile(
                leading: const CircleAvatar(child: Icon(Icons.play_arrow)),
                title: Text(channel['title']?.toString().isNotEmpty == true
                    ? channel['title'].toString()
                    : 'YouTube channel'),
                subtitle: Text('Channel ID: ${channel['id'] ?? 'Unavailable'}'),
                trailing: IconButton(
                  tooltip: 'Disconnect channel',
                  onPressed: id.isEmpty || _loading ? null : () => _disconnect(id),
                  icon: const Icon(Icons.link_off),
                ),
              ),
            );
          }),
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
            TextButton(onPressed: _loadConnections, child: const Text('Retry')),
          ],
        ],
      ),
    );
  }
}
