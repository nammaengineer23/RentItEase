import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app/features/owner/presentation/pages/youtube_oauth_resume_refresh_gate.dart';

void main() {
  group('YoutubeOAuthResumeRefreshGate', () {
    test('does not refresh on resume before authorization is launched', () {
      final gate = YoutubeOAuthResumeRefreshGate();

      expect(gate.isAwaitingReturn, isFalse);
      expect(gate.onAppResumed(), isFalse);
    });

    test('requests exactly one refresh after returning from authorization', () {
      final gate = YoutubeOAuthResumeRefreshGate();

      gate.markAwaitingReturn();
      expect(gate.isAwaitingReturn, isTrue);

      expect(gate.onAppResumed(), isTrue);
      expect(gate.isAwaitingReturn, isFalse);
      expect(gate.onAppResumed(), isFalse);
    });

    test('cancels pending refresh when the external browser cannot open', () {
      final gate = YoutubeOAuthResumeRefreshGate();

      gate.markAwaitingReturn();
      gate.cancel();

      expect(gate.isAwaitingReturn, isFalse);
      expect(gate.onAppResumed(), isFalse);
    });

    test('a later authorization attempt can arm the gate again', () {
      final gate = YoutubeOAuthResumeRefreshGate();

      gate.markAwaitingReturn();
      expect(gate.onAppResumed(), isTrue);

      gate.markAwaitingReturn();
      expect(gate.onAppResumed(), isTrue);
    });
  });
}
