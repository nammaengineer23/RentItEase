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
    await tester.runAsync(() => launcherStarted.future.timeout(const Duration(seconds: 5)));
    await tester.pump();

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