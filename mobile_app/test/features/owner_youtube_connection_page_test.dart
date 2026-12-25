import 'dart:async';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app/features/owner/presentation/pages/owner_youtube_connection_page.dart';

void main() {
  testWidgets('ignores an older YouTube status response after a newer refresh', (tester) async {
    final initialStatus = Completer<ResponseBody>();
    final launcherStarted = Completer<void>();
    var statusCalls = 0;
    final adapter = _YoutubeApiAdapter((options) {
      if (options.method.toUpperCase() == 'POST') {
        return ResponseBody.fromString(
          '{"authorizationUrl":"https://accounts.google.com/o/oauth2/v2/auth"}',
          200,
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        );
      }
      statusCalls++;
      if (statusCalls == 1) return initialStatus.future;
      return ResponseBody.fromString(
        '{"connections":[{"id":"new-credential","channel":{"id":"new-channel","title":"New channel"}}]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      );
    });
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(
        dio: dio,
        authorizationLauncher: (_) async {
          if (!launcherStarted.isCompleted) launcherStarted.complete();
          return true;
        },
      ),
    ));
    await tester.pump();
    await tester.tap(find.text('Connect YouTube'));
    await tester.pump();
    await tester.pump();
    // Do not simulate returning from Google until the start request has
    // reached the launcher and the resume-refresh gate is armed.
    for (var attempt = 0; attempt < 20 && !launcherStarted.isCompleted; attempt++) {
      await tester.pump(const Duration(milliseconds: 10));
    }
    expect(launcherStarted.isCompleted, isTrue,
        reason: 'OAuth start should reach the external launcher');

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));

    expect(statusCalls, 2);
    expect(find.text('New channel'), findsOneWidget);

    initialStatus.complete(ResponseBody.fromString(
      '{"connections":[{"id":"old-credential","channel":{"id":"old-channel","title":"Old channel"}}]}',
      200,
      headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
    ));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.text('New channel'), findsOneWidget);
    expect(find.text('Old channel'), findsNothing);
  });

  testWidgets('shows disconnected state when Worker returns no channels', (tester) async {
    final adapter = _YoutubeApiAdapter(
      (_) => ResponseBody.fromString(
        '{"connections":[]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      ),
    );
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(dio: dio),
    ));
    await tester.pumpAndSettle();

    expect(find.text('YouTube connection'), findsOneWidget);
    expect(find.text('No YouTube channel connected'), findsOneWidget);
    expect(adapter.getCount, 1);
  });

  testWidgets('renders only the safe channel metadata returned by Worker', (tester) async {
    final adapter = _YoutubeApiAdapter(
      (_) => ResponseBody.fromString(
        '{"connections":[{"id":"credential-1","channel":{"id":"channel-1","title":"RentItEase Channel"}}]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      ),
    );
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(dio: dio),
    ));
    await tester.pumpAndSettle();

    expect(find.text('RentItEase Channel'), findsOneWidget);
    expect(find.text('Channel ID: channel-1'), findsOneWidget);
    expect(find.textContaining('refresh_token'), findsNothing);
    expect(find.textContaining('ciphertext'), findsNothing);
  });

  testWidgets('rejects a non-Google authorization URL before launching', (tester) async {
    final adapter = _YoutubeApiAdapter((options) {
      if (options.method.toUpperCase() == 'POST') {
        return ResponseBody.fromString(
          '{"authorizationUrl":"https://attacker.example/authorize"}',
          200,
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        );
      }
      return ResponseBody.fromString(
        '{"connections":[]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      );
    });
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;
    var launcherCalled = false;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(
        dio: dio,
        authorizationLauncher: (_) async {
          launcherCalled = true;
          return true;
        },
      ),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Connect YouTube'));
    await tester.pumpAndSettle();

    expect(launcherCalled, isFalse);
    expect(
      find.text('The server returned an invalid Google authorization URL.'),
      findsOneWidget,
    );
  });

  testWidgets('disconnects only after explicit confirmation', (tester) async {
    var disconnected = false;
    final adapter = _YoutubeApiAdapter((options) {
      if (options.method.toUpperCase() == 'DELETE') {
        disconnected = true;
        return ResponseBody.fromString(
          '{"success":true}',
          200,
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        );
      }
      return ResponseBody.fromString(
        disconnected
            ? '{"connections":[]}'
            : '{"connections":[{"id":"credential-1","channel":{"id":"channel-1","title":"RentItEase Channel"}}]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      );
    });
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(dio: dio),
    ));
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Disconnect channel'));
    await tester.pumpAndSettle();
    expect(find.text('Disconnect YouTube?'), findsOneWidget);
    expect(adapter.deleteCount, 0);

    await tester.tap(find.widgetWithText(FilledButton, 'Disconnect'));
    await tester.pumpAndSettle();

    expect(adapter.deleteCount, 1);
    expect(adapter.lastDeletePath, '/social-media/youtube/connection/credential-1');
    expect(find.text('No YouTube channel connected'), findsOneWidget);
    expect(find.text('RentItEase Channel'), findsNothing);
  });

  testWidgets('cancel keeps the YouTube connection untouched', (tester) async {
    final adapter = _YoutubeApiAdapter(
      (_) => ResponseBody.fromString(
        '{"connections":[{"id":"credential-1","channel":{"id":"channel-1","title":"RentItEase Channel"}}]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      ),
    );
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(dio: dio),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Disconnect channel'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();

    expect(adapter.deleteCount, 0);
    expect(find.text('RentItEase Channel'), findsOneWidget);
  });

  testWidgets('reports browser launch failure and keeps the screen usable', (tester) async {
    final adapter = _YoutubeApiAdapter((options) {
      if (options.method.toUpperCase() == 'POST') {
        return ResponseBody.fromString(
          '{"authorizationUrl":"https://accounts.google.com/o/oauth2/v2/auth"}',
          200,
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        );
      }
      return ResponseBody.fromString(
        '{"connections":[]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      );
    });
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;
    var launchCount = 0;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(
        dio: dio,
        authorizationLauncher: (_) async {
          launchCount++;
          return false;
        },
      ),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Connect YouTube'));
    await tester.pumpAndSettle();

    expect(launchCount, 1);
    expect(
      find.text('Could not open Google authorization. Please try again.'),
      findsOneWidget,
    );
    expect(find.text('Connect YouTube'), findsOneWidget);
  });

  testWidgets('shows a safe permission message for a forbidden response', (tester) async {
    final adapter = _YoutubeApiAdapter(
      (_) => ResponseBody.fromString(
        '{"message":"internal authorization details"}',
        403,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      ),
    );
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(dio: dio),
    ));
    await tester.pumpAndSettle();

    expect(
      find.text('Only owner or admin accounts can manage YouTube connections.'),
      findsOneWidget,
    );
    expect(find.textContaining('internal authorization details'), findsNothing);
    expect(find.text('Retry'), findsOneWidget);
  });

  testWidgets('refresh action requests connection status again', (tester) async {
    final adapter = _YoutubeApiAdapter(
      (_) => ResponseBody.fromString(
        '{"connections":[]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      ),
    );
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(dio: dio),
    ));
    await tester.pumpAndSettle();
    expect(adapter.getCount, 1);

    await tester.tap(find.byTooltip('Refresh connection status'));
    await tester.pumpAndSettle();

    expect(adapter.getCount, 2);
  });

  testWidgets('shows a safe conflict message when disconnect state changed', (tester) async {
    final adapter = _YoutubeApiAdapter((options) {
      if (options.method.toUpperCase() == 'DELETE') {
        return ResponseBody.fromString(
          '{"message":"internal conflict details"}',
          409,
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        );
      }
      return ResponseBody.fromString(
        '{"connections":[{"id":"credential-1","channel":{"id":"channel-1","title":"RentItEase Channel"}}]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      );
    });
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(dio: dio),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Disconnect channel'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Disconnect'));
    await tester.pumpAndSettle();

    expect(find.text('The connection changed. Refresh and try again.'), findsOneWidget);
    expect(find.textContaining('internal conflict details'), findsNothing);
    expect(find.text('RentItEase Channel'), findsOneWidget);
  });

  testWidgets('shows a safe not-found message when connection was removed elsewhere', (tester) async {
    final adapter = _YoutubeApiAdapter((options) {
      if (options.method.toUpperCase() == 'DELETE') {
        return ResponseBody.fromString(
          '{"message":"internal missing connection details"}',
          404,
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        );
      }
      return ResponseBody.fromString(
        '{"connections":[{"id":"credential-1","channel":{"id":"channel-1","title":"RentItEase Channel"}}]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      );
    });
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(dio: dio),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Disconnect channel'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Disconnect'));
    await tester.pumpAndSettle();

    expect(find.text('That connection no longer exists. Refresh the status.'), findsOneWidget);
    expect(find.textContaining('internal missing connection details'), findsNothing);
    expect(find.text('RentItEase Channel'), findsOneWidget);
  });


  testWidgets('shows a neutral retry message when OAuth returns without a connected channel', (tester) async {
    final adapter = _YoutubeApiAdapter((options) {
      if (options.method.toUpperCase() == 'POST') {
        return ResponseBody.fromString(
          '{"authorizationUrl":"https://accounts.google.com/o/oauth2/v2/auth"}',
          200,
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        );
      }
      return ResponseBody.fromString(
        '{"connections":[]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      );
    });
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(
        dio: dio,
        authorizationLauncher: (_) async => true,
      ),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Connect YouTube'));
    await tester.pumpAndSettle();

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();

    expect(adapter.getCount, 2);
    expect(
      find.text('No YouTube channel was connected. You can try again.'),
      findsOneWidget,
    );
    // The neutral message describes the latest status result; do not render
    // the empty-state card as if the account were definitively disconnected.
    expect(find.text('No YouTube channel connected'), findsNothing);
  });

  testWidgets('refreshes once when returning from Google OAuth', (tester) async {
    final adapter = _YoutubeApiAdapter((options) {
      if (options.method.toUpperCase() == 'POST') {
        return ResponseBody.fromString(
          '{"authorizationUrl":"https://accounts.google.com/o/oauth2/v2/auth"}',
          200,
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        );
      }
      return ResponseBody.fromString(
        '{"connections":[]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      );
    });
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;
    var launchCount = 0;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(
        dio: dio,
        authorizationLauncher: (_) async {
          launchCount++;
          return true;
        },
      ),
    ));
    await tester.pumpAndSettle();
    expect(adapter.getCount, 1);

    await tester.tap(find.text('Connect YouTube'));
    await tester.pumpAndSettle();
    expect(launchCount, 1);
    expect(adapter.getCount, 1);

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(adapter.getCount, 2);

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(adapter.getCount, 2);
  });


  testWidgets('does not refresh on resume without a launched OAuth flow', (tester) async {
    final adapter = _YoutubeApiAdapter((options) {
      if (options.method.toUpperCase() == 'POST') {
        return ResponseBody.fromString(
          '{"authorizationUrl":"https://accounts.google.com/o/oauth2/v2/auth"}',
          200,
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        );
      }
      return ResponseBody.fromString(
        '{"connections":[]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      );
    });
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(
        dio: dio,
        authorizationLauncher: (_) async => false,
      ),
    ));
    await tester.pumpAndSettle();
    expect(adapter.getCount, 1);

    // A lifecycle return without starting OAuth must not trigger a fetch.
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(adapter.getCount, 1);

    // A failed external launch cancels the pending return refresh.
    await tester.tap(find.text('Connect YouTube'));
    await tester.pumpAndSettle();
    expect(adapter.getCount, 1);
    expect(find.text('Could not open Google authorization. Please try again.'), findsOneWidget);

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(adapter.getCount, 1);
  });


  testWidgets('removes lifecycle observer when the connection page is disposed', (tester) async {
    final adapter = _YoutubeApiAdapter(
      (_) => ResponseBody.fromString(
        '{"connections":[]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      ),
    );
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(dio: dio),
    ));
    await tester.pumpAndSettle();
    expect(adapter.getCount, 1);

    await tester.pumpWidget(const MaterialApp(home: SizedBox.shrink()));
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();

    expect(adapter.getCount, 1);
  });


  testWidgets('a successful retry can refresh after an earlier browser launch failure', (tester) async {
    final adapter = _YoutubeApiAdapter((options) {
      if (options.method.toUpperCase() == 'POST') {
        return ResponseBody.fromString(
          '{"authorizationUrl":"https://accounts.google.com/o/oauth2/v2/auth"}',
          200,
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        );
      }
      return ResponseBody.fromString(
        '{"connections":[]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      );
    });
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;
    var launchCount = 0;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(
        dio: dio,
        authorizationLauncher: (_) async => ++launchCount > 1,
      ),
    ));
    await tester.pumpAndSettle();
    expect(adapter.getCount, 1);

    await tester.tap(find.text('Connect YouTube'));
    await tester.pumpAndSettle();
    expect(launchCount, 1);
    expect(adapter.getCount, 1);

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(adapter.getCount, 1);

    await tester.tap(find.text('Connect YouTube'));
    await tester.pumpAndSettle();
    expect(launchCount, 2);
    expect(adapter.getCount, 1);

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(adapter.getCount, 2);
  });


  testWidgets('invalid OAuth URL never arms the app-resume refresh', (tester) async {
    final adapter = _YoutubeApiAdapter((options) {
      if (options.method.toUpperCase() == 'POST') {
        return ResponseBody.fromString(
          '{"authorizationUrl":"https://attacker.example/authorize"}',
          200,
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        );
      }
      return ResponseBody.fromString(
        '{"connections":[]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      );
    });
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;
    var launcherCalled = false;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(
        dio: dio,
        authorizationLauncher: (_) async {
          launcherCalled = true;
          return true;
        },
      ),
    ));
    await tester.pumpAndSettle();
    expect(adapter.getCount, 1);

    await tester.tap(find.text('Connect YouTube'));
    await tester.pumpAndSettle();
    expect(launcherCalled, isFalse);
    expect(adapter.getCount, 1);

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(adapter.getCount, 1);
  });


  testWidgets('launcher exception cancels pending OAuth resume refresh', (tester) async {
    final adapter = _YoutubeApiAdapter((options) {
      if (options.method.toUpperCase() == 'POST') {
        return ResponseBody.fromString(
          '{"authorizationUrl":"https://accounts.google.com/o/oauth2/v2/auth"}',
          200,
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        );
      }
      return ResponseBody.fromString(
        '{"connections":[]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      );
    });
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(
        dio: dio,
        authorizationLauncher: (_) async {
          throw StateError('platform-specific internal detail');
        },
      ),
    ));
    await tester.pumpAndSettle();
    expect(adapter.getCount, 1);

    await tester.tap(find.text('Connect YouTube'));
    await tester.pumpAndSettle();
    expect(adapter.getCount, 1);
    expect(
      find.text('The YouTube request could not be completed. Please try again.'),
      findsOneWidget,
    );
    expect(find.textContaining('platform-specific internal detail'), findsNothing);

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(adapter.getCount, 1);
  });


  testWidgets('disables the YouTube connect action while OAuth start is pending', (tester) async {
    final pendingPost = Completer<ResponseBody>();
    final adapter = _YoutubeApiAdapter((options) {
      if (options.method.toUpperCase() == 'POST') {
        return pendingPost.future;
      }
      return ResponseBody.fromString(
        '{"connections":[]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      );
    });
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(
        dio: dio,
        authorizationLauncher: (_) async => true,
      ),
    ));
    await tester.pumpAndSettle();

    final connectButton = find.widgetWithText(FilledButton, 'Connect YouTube');
    expect(connectButton, findsOneWidget);
    await tester.tap(connectButton);
    await tester.pump();

    final openingButton = tester.widget<FilledButton>(
      find.widgetWithText(FilledButton, 'Opening Google…'),
    );
    expect(openingButton.onPressed, isNull);

    // The disabled action must not allow another tap to start a second flow.
    await tester.tap(find.text('Opening Google…'));
    await tester.pump();
    expect(
      tester.widget<FilledButton>(
        find.widgetWithText(FilledButton, 'Opening Google…'),
      ).onPressed,
      isNull,
    );

    // Resolve the fake response even if Dio dispatches after this frame.
    pendingPost.complete(ResponseBody.fromString(
      '{"authorizationUrl":"https://accounts.google.com/o/oauth2/v2/auth"}',
      200,
      headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
    ));
    await tester.pumpAndSettle();
  });


  testWidgets('keeps status-fetch failure distinct after OAuth browser return', (tester) async {
    final adapter = _YoutubeApiAdapter((options) {
      if (options.method.toUpperCase() == 'POST') {
        return ResponseBody.fromString(
          '{"authorizationUrl":"https://accounts.google.com/o/oauth2/v2/auth"}',
          200,
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        );
      }
      return ResponseBody.fromString(
        '{"connections":[]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      );
    });
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(
        dio: dio,
        authorizationLauncher: (_) async => true,
      ),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Connect YouTube'));
    await tester.pumpAndSettle();

    // The initial status request succeeds; the OAuth-return refresh fails.
    adapter.failNextGet = true;
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();

    expect(
      find.text('YouTube connection is temporarily unavailable. Check Worker configuration.'),
      findsOneWidget,
    );
    expect(find.text('No YouTube channel was connected. You can try again.'), findsNothing);
    expect(find.text('No YouTube channel connected'), findsNothing);
    expect(find.text('Retry'), findsOneWidget);
    expect(adapter.getCount, 2);
  });


  testWidgets('successful retry clears OAuth status error and shows connected channel', (tester) async {
    var statusCalls = 0;
    final adapter = _YoutubeApiAdapter((options) {
      if (options.method.toUpperCase() == 'POST') {
        return ResponseBody.fromString(
          '{"authorizationUrl":"https://accounts.google.com/o/oauth2/v2/auth"}',
          200,
          headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
        );
      }
      if (options.method.toUpperCase() == 'GET') {
        statusCalls++;
        if (statusCalls == 2) {
          return ResponseBody.fromString(
            '{"message":"temporary failure"}',
            503,
            headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
          );
        }
        if (statusCalls == 3) {
          return ResponseBody.fromString(
            '{"connections":[{"id":"credential-1","channel":{"id":"channel-1","title":"RentItEase Channel"}}]}',
            200,
            headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
          );
        }
      }
      return ResponseBody.fromString(
        '{"connections":[]}',
        200,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      );
    });
    final dio = Dio(BaseOptions(baseUrl: 'https://worker.example'))
      ..httpClientAdapter = adapter;

    await tester.pumpWidget(MaterialApp(
      home: OwnerYoutubeConnectionPage(
        dio: dio,
        authorizationLauncher: (_) async => true,
      ),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Connect YouTube'));
    await tester.pumpAndSettle();

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();

    expect(find.text('YouTube connection is temporarily unavailable. Check Worker configuration.'), findsOneWidget);
    expect(find.text('No YouTube channel was connected. You can try again.'), findsNothing);

    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();

    expect(statusCalls, 3);
    expect(find.text('RentItEase Channel'), findsOneWidget);
    expect(find.text('YouTube connection is temporarily unavailable. Check Worker configuration.'), findsNothing);
    expect(find.text('No YouTube channel was connected. You can try again.'), findsNothing);
  });

}

class _YoutubeApiAdapter implements HttpClientAdapter {
  _YoutubeApiAdapter(this.respond);

  final FutureOr<ResponseBody> Function(RequestOptions options) respond;
  int getCount = 0;
  bool failNextGet = false;
  int deleteCount = 0;
  int postCount = 0;
  String? lastDeletePath;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (options.method.toUpperCase() == 'GET') getCount++;
    if (options.method.toUpperCase() == 'POST') postCount++;
    if (options.method.toUpperCase() == 'DELETE') {
      deleteCount++;
      lastDeletePath = options.path;
    }
    if (options.method.toUpperCase() == 'GET' && failNextGet) {
      failNextGet = false;
      return ResponseBody.fromString(
        '{"message":"temporary failure"}',
        503,
        headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
      );
    }
    return await respond(options);
  }

  @override
  void close({bool force = false}) {}
}
