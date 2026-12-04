---
title: A burst of Podcast Index calls blocks the IP address for about one hour, so pace each index call and pause after a 429
date: 2026-12-03
category: integration-issues
module: List entry resolver and the Podcast Index client (utils/server/resolveListEntries.ts, packages/podcast-index/utils/request.ts, scripts/measureListEntries.ts)
problem_type: integration_issue
component: api_layer
symptoms:
  - 'After about 970 calls in about 10 seconds, Cloudflare answers 429 to each later Podcast Index call'
  - 'The 429 answer has the header "retry-after: 3540" and an HTML body, not JSON'
  - 'A call with a wrong API key gets the same 429, so the block is on the IP address and not on the key'
  - 'The block is on the IP address, so a local dev server on the same machine also gets no answer from the index while the block holds'
  - 'The answers before the block have no header with rate, limit, or retry in its name, so no warning comes before the block'
root_cause: concurrency
resolution_type: code_fix
severity: high
related_components: [tooling, infrastructure]
retire_when: 'Podcast Index publishes a rate limit or sends a rate-limit header before a block; read the Podcast Index API documentation and the headers of an answer'
tags:
  [
    podcast-index,
    rate-limit,
    http-429,
    retry-after,
    cloudflare,
    vercel,
    ip-block,
    throttling,
    list-feeds,
  ]
---

# A burst of Podcast Index calls blocks the IP address for about one hour, so pace each index call and pause after a 429

## Problem

Podcast Index blocks the IP address of a caller for about one hour after a burst of calls. On Vercel, the show pages and the episode pages can call the index from the same outbound addresses, so a burst from one feature can stop the index calls of the whole site.

## Symptoms

- The first run of a dev measure script (an early version of `scripts/measureListEntries.ts`) sent one index call for each list entry, 4 at one time, with no pace. After about 970 calls in about 10 seconds, Cloudflare answered 429 to each later call.
- The 429 answer had `retry-after: 3540` and an HTML body.
- A call with a wrong API key got the same 429. Thus, the block is on the IP address, not on the key.
- The block lasted about one hour. The block is on the IP address, so a local dev server on the same machine also gets no answer from the index in that time.
- The answers before the block had no header with rate, limit, or retry in its name. Only the 429 answers had `retry-after`.

## What Did Not Work

- **A wait for a rate-limit header.** The index sends no such header before the block, so a client cannot slow down in time.
- **A change of the API key.** The block is on the IP address, so another key gets the same 429.
- **A low count of calls in flight.** 4 calls at one time did not limit the rate. The index answers fast, so 4 workers sent about 97 calls each second.

## Solution

The owner decided not to add load on the index. The fix has two parts.

**The measure script** sends at most about 18 calls, one call each second, and stops at the first 429.

**The production resolver** (`utils/server/resolveListEntries.ts`) has these limits for each server instance:

| Limit                    | Value                                                                      | Constant                                                           |
| ------------------------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Pace                     | One call each 200 ms: at most 5 each second, 300 each minute               | `PACE_INTERVAL_MILLISECONDS`                                       |
| Pause after a 429        | The `retry-after` seconds, 60 s when the header is absent, 3,600 s at most | `DEFAULT_RATE_LIMIT_PAUSE_SECONDS`, `MAX_RATE_LIMIT_PAUSE_SECONDS` |
| Calls in flight          | 8 for each lookup, 16 for each instance                                    | `CALL_SLOT_COUNT`, `INSTANCE_SLOT_COUNT`                           |
| Time limit of one lookup | 8 s                                                                        | `TIME_LIMIT_MILLISECONDS`                                          |
| Off switch               | `DISABLE_LIST_ENTRY_LOOKUP=true`                                           | (environment variable)                                             |

300 calls each minute is the ceiling that the server of the native app uses for its calls to the index search.

The resolver also sends one batch call (`podcasts/batch/byguid`) before the episode calls, and it keeps each found episode in a cache for its UTC day. Both cut the number of calls.

The request helper (`packages/podcast-index/utils/request.ts`) throws `NetworkError` for each status that is not OK, before it reads the body. Thus, the HTML body of a 429 never reaches a JSON parser. `NetworkError` has a `retryAfterSeconds` field, which holds the whole seconds of the `retry-after` header. `utils/server/podcastIndexPause.ts` sets the pause from it:

```ts
const pauseSeconds = Math.min(
  error.retryAfterSeconds ?? DEFAULT_RATE_LIMIT_PAUSE_SECONDS,
  MAX_RATE_LIMIT_PAUSE_SECONDS,
);

pausedUntilTime = Math.max(pausedUntilTime, Date.now() + pauseSeconds * 1_000);
```

A call that waits for its turn checks the pause again before it sends, because a pause can start while the call waits.

The show loader and the episode loader (`utils/server/loadFeed.ts`) do not use the pace or the slots, so a list cannot hold the page of another visitor (KTD7). But they obey the pause: during the pause they send no index call and read the RSS feed, and a 429 answer to one of their calls starts the pause.

## Why This Works

The block is a limit for each IP address, and it gives no warning. A client cannot learn the limit from the answers, so the client must keep its own rate low before the first call. The pace of 5 calls each second is far below the burst of about 97 calls each second that caused the block.

The pause makes the first 429 a stop for all index calls of the instance. The instance does not send more calls to an index that blocks it, so the block cannot grow.

The pace and the pause are module state for one server instance only. No limit holds across all instances. KTD7 in `docs/plans/2026-12-03-1306-feat-list-feeds-and-music-plan.md` sets these limits for one server instance, and `DISABLE_LIST_ENTRY_LOOKUP` is the off switch when many instances together cause a block.

## Prevention

- Send each new batch of Podcast Index calls through a paced path. Do not put a loop or a `Promise.all` of index calls over a list with no pace.
- Make a 429 from the index a stop for all index calls of the process, not a retry of one call. Read `retryAfterSeconds` from `NetworkError`.
- Run a measure script or a dev script at about one call each second, and stop it at the first 429. The dev server shares the IP address of the script, so a block also stops the local site for about one hour.
- Send a true `User-Agent` on each index request. `packages/podcast-index/getHeaders.ts` sets the header.
- Keep the tests in `utils/server/resolveListEntries.node.test.ts` that assert at most 5 calls in each second, the pause length for each `retry-after` value, and no more calls after a 429.

## Related Issues

- `docs/research/podcast-index-list-entry-measure.md` records the measure and the block, in items 1 and 2 of "Two runs" and item 4 of "Decisions".
- `docs/plans/2026-12-03-1306-feat-list-feeds-and-music-plan.md`, KTD7, holds the full table of limits for the list entry lookup.
- GitHub issue #172 ("Create a back-up for the Podcast Index") is about the availability of the index. A block of the IP address is one cause of a site with no index.
