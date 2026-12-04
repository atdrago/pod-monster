import 'server-only';

import { NetworkError } from '@atdrago/podcast-index';

const DEFAULT_RATE_LIMIT_PAUSE_SECONDS = 60;
const MAX_RATE_LIMIT_PAUSE_SECONDS = 3_600;
const TOO_MANY_REQUESTS_STATUS = 429;

// A burst of calls makes Podcast Index block the IP address of the server for
// up to one hour. After a 429 answer, the server instance sends no index call
// until the pause ends, so the block cannot grow. The pause holds for one
// server instance only (KTD7).
let pausedUntilTime = 0;

export function isPodcastIndexPaused(): boolean {
  return Date.now() < pausedUntilTime;
}

/**
 * Starts the pause, or makes it longer, when `error` is a 429 answer. The
 * `retry-after` header sets the length, with a default of 60 seconds and a
 * limit of one hour.
 */
export function pausePodcastIndexAfterRateLimit(error: unknown): void {
  if (
    !(error instanceof NetworkError) ||
    error.status !== TOO_MANY_REQUESTS_STATUS
  ) {
    return;
  }

  const pauseSeconds = Math.min(
    error.retryAfterSeconds ?? DEFAULT_RATE_LIMIT_PAUSE_SECONDS,
    MAX_RATE_LIMIT_PAUSE_SECONDS,
  );

  pausedUntilTime = Math.max(
    pausedUntilTime,
    Date.now() + pauseSeconds * 1_000,
  );
}
