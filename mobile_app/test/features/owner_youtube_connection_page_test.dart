import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app/features/owner/presentation/pages/owner_youtube_connection_page.dart';

void main() {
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
}

class _YoutubeApiAdapter implements HttpClientAdapter {
  _YoutubeApiAdapter(this.respond);

  final ResponseBody Function(RequestOptions options) respond;
  int getCount = 0;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (options.method.toUpperCase() == 'GET') getCount++;
    return respond(options);
  }

  @override
  void close({bool force = false}) {}
}
