export type YoutubeOAuthCallbackPageResult = 'received' | 'denied' | 'failed';

export function createYoutubeOAuthCallbackSecurityHeaders(nonce: string): Record<string, string> {
  return {
    'Cache-Control': 'no-store',
    Pragma: 'no-cache',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
  };
}

// Only fixed local messages are rendered; provider parameters and secrets are never interpolated.
export function createYoutubeOAuthCallbackPage(
  nonce: string,
  result: YoutubeOAuthCallbackPageResult,
): string {
  const message = result === 'received'
    ? 'Authorization response received. Return to RentItEase.'
    : result === 'denied'
      ? 'YouTube authorization was not granted. Return to RentItEase to try again.'
      : 'YouTube connection could not be completed. Return to RentItEase to try again.';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>RentItEase YouTube connection</title>
<script nonce="${nonce}">history.replaceState(null, '', location.pathname);</script>
</head>
<body>
<main><h1>RentItEase</h1><p>${message}</p></main>
</body>
</html>`;
}
