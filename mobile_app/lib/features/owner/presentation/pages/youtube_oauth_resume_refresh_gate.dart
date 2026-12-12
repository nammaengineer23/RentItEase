/// Tracks whether the app should refresh YouTube connection state after
/// returning from the external Google authorization flow.
class YoutubeOAuthResumeRefreshGate {
  bool _awaitingReturn = false;

  bool get isAwaitingReturn => _awaitingReturn;

  void markAwaitingReturn() {
    _awaitingReturn = true;
  }

  void cancel() {
    _awaitingReturn = false;
  }

  /// Returns true exactly once when a pending external authorization resumes.
  bool onAppResumed() {
    if (!_awaitingReturn) return false;
    _awaitingReturn = false;
    return true;
  }
}
