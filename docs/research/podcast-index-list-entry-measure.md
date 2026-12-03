# Podcast Index answers for the entries of real list feeds

This document records U1 of `docs/plans/2026-12-03-1306-feat-list-feeds-and-music-plan.md`. The measure ran on 2026-12-03 with the live keys of the site and the user agent `pod.monster/0.1.0`. The document holds counts and answer shapes. It holds no key, and no guid or URL of an entry.

To run the check again, from the project root:

```sh
node --experimental-strip-types scripts/measureListEntries.ts
```

Do not add `--env-file=.env.local`. The Node flag keeps the backslash of `\$` in the secret, so each signed call fails with 401. The script loads the env files with `@next/env`, as Next.js does. The Verification Contract of the plan names the command with the flag, and that command fails.

## Two runs

1. **The first run sent one call for each entry.** It sent 4 calls at one time, with no pace. After about 970 calls in about 10 seconds, Cloudflare answered 429 to each later call, with `retry-after: 3540` and an HTML body. A call with a wrong key got the same 429, so the block was on the IP address of the caller, not on the key. The block lasted about one hour. Before the block, the run received:
   - each of the 117 batch calls (25 feed guids each), so the feed facts below are complete;
   - about 867 episode answers, so the item facts below are a sample.
2. **The second run sent 18 calls, one call each second,** and it stops at the first 429. It got no 429. The script now does only this check. The owner decided on 2026-12-03 that the measure must not load the index, so the script sends no call for each entry.

## The lists

The `docs` folder of `ChadFarrow/chadf-musicl-playlists` holds 21 list feeds, and `https://stats.podcastindex.org/v4vmusic.rss` is the 22nd. The plan names 21 lists. `v4vmusic.rss` and `flowgnar-music-playlist.xml` have no entries now.

"Malformed" counts the entries that the rule of KTD2 empties. "Show entries" counts the entries with no `itemGuid`. The two columns of the index come from the batch calls of the first run.

| List                                      |   Entries | Different pairs | Malformed | Show entries | Feed unknown to the index | Dead feed |
| ----------------------------------------- | --------: | --------------: | --------: | -----------: | ------------------------: | --------: |
| `Greatest-Hits-music-playlist.xml`        |      1848 |            1848 |         1 |            0 |                        56 |         0 |
| `HGH-hitsgiving-2024-playlist.xml`        |        37 |              37 |         0 |            0 |                         0 |         0 |
| `HGH-hitsgiving-2025-playlist.xml`        |        34 |              34 |         0 |            0 |                         0 |         0 |
| `HGH-hitsgiving-2026-playlist.xml`        |        33 |              33 |         0 |            0 |                         0 |         0 |
| `HGH-music-playlist.xml`                  |      1969 |            1307 |         2 |            0 |                        69 |         0 |
| `IAM-music-playlist.xml`                  |       493 |             342 |         0 |            0 |                        26 |         0 |
| `ITDV-music-playlist.xml`                 |       177 |             157 |         0 |            0 |                         5 |         0 |
| `LT-music-playlist.xml`                   |      1374 |             615 |         0 |            0 |                        22 |         0 |
| `MMM-music-playlist.xml`                  |      2085 |            1958 |         0 |            0 |                        40 |         1 |
| `MMT-muic-playlist.xml`                   |       181 |             172 |         0 |            0 |                         4 |         0 |
| `OBSH-music-playlist.xml`                 |        20 |              17 |         0 |            0 |                         0 |         0 |
| `SAS-music-playlist.xml`                  |       815 |             728 |         1 |            0 |                        36 |         0 |
| `TFT-music-playlist.xml`                  |       746 |             694 |         0 |            0 |                        18 |         0 |
| `b4ts-music-playlist.xml`                 |       911 |             623 |         3 |            0 |                        29 |         0 |
| `chadf-musicl-publisher.xml`              |        18 |              18 |         0 |           18 |                         3 |         0 |
| `flowgnar-music-playlist.xml`             |         0 |               0 |         0 |            0 |                         0 |         0 |
| `localbitcoins-community-playlists.xml`   |      1915 |            1915 |         1 |            0 |                        23 |         0 |
| `onlyboosts-top-songs-month-playlist.xml` |       100 |             100 |         0 |            0 |                         0 |         0 |
| `onlyboosts-top-songs-playlist.xml`       |       100 |             100 |         0 |            0 |                         0 |         0 |
| `smallgroup-shows-playlist.xml`           |       164 |             164 |         0 |            0 |                         0 |         0 |
| `upbeats-music-playlist.xml`              |      1093 |             705 |         0 |            0 |                        48 |         0 |
| `v4vmusic.rss`                            |         0 |               0 |         0 |            0 |                         0 |         0 |
| **Total (22 lists)**                      | **14113** |       **11567** |     **8** |       **18** |                   **379** |     **1** |

- The largest list holds 2,085 entries.
- 388 of 14,113 entries (2.7%) are `unavailable` from the feed facts alone: 8 malformed, 379 with a feed that the index does not know, and 1 with a dead feed.
- One feed guid of the lists has two live rows in the batch answer. KTD5 makes its entries `unavailable`.

**Items that the index does not know (sample).** Of the 867 episode answers of the first run, 853 held the episode and 14 did not (1.6%). The sample comes mostly from the first list in the order of the run, `Greatest-Hits-music-playlist.xml`. The run has no count for each list.

**Stop conditions of U1.** Both are false:

- A lookup by feed guid works: `podcastguid` and `feedid` both found the episodes.
- Far fewer than half of the entries are `unavailable`: about 2.7% from the feeds and about 1.6% of the sampled items.

## Answers

| Call                                                 | Case                     | HTTP status | Body                                                                                                                                            |
| ---------------------------------------------------- | ------------------------ | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST podcasts/batch/byguid`                         | some guids known         | 200         | `status: "true"`, `found`, `allFound`, `feeds: [rows]`, `description: "Found matching feeds."`. A guid that the index does not know has no row. |
| `POST podcasts/batch/byguid`                         | no guid known            | 200         | `status: "false"`, `found: 0`, no `feeds` key, `description: "The guid list given doesn't match any feeds."`                                    |
| `GET episodes/byguid` with `podcastguid`             | feed guid unknown        | 400         | `status: "false"`, `description: "The parameters given did not resolve to a feed we have in our system."`                                       |
| `GET episodes/byguid` with `podcastguid` or `feedid` | feed known, item unknown | 200         | `status: "true"`, `episode: []`, `description: "Episode not found."`                                                                            |
| `GET episodes/byguid` with `podcastguid` or `feedid` | item known               | 200         | `status: "true"`, `episode: {...}`                                                                                                              |
| `GET podcasts/byfeedurl`                             | feed URL unknown         | 400         | The list feed `MMM-music-playlist.xml` at its raw GitHub URL got this answer.                                                                   |

- A batch of 25 guids works: each of the 117 batch calls of the first run answered 200.
- The `Cache-Control` header of an answer is `no-cache, must-revalidate`.
- Each answer before the block had no header with `rate`, `limit`, or `retry` in its name. Only the 429 answers had `retry-after`. The first run got 5,517 answers with the status 429.
- `podcastguid` and `feedid` gave the same episode for 5 of 5 real pairs, and the `feedId` of each episode was the `id` of the live row.

**Fields of a found episode** (the 853 of the first run): 853 had an `enclosureUrl`, 846 had a `duration` above 0, and 853 had an `image` or a `feedImage`.

**Times** (the 18 calls of the second run, one call each second): each call took 53 to 135 ms. The batch calls took 85 and 103 ms. The 13 `episodes/byguid` calls took 53 to 118 ms. The first run also measured the batch calls: median 175 ms and 95th percentile 216 ms over 117 calls. Its times of the episode calls include the 429 answers, so they are not valid.

## Payload of the largest list (U8)

The page sends the pairs and the revision of a list to the browser in its RSC payload. On 2026-12-03, `MMM-music-playlist.xml` held 2,086 entries, one more than in the measure. Its pairs and revision as JSON:

| Encoding | Size      |
| -------- | --------- |
| None     | 212,962 B |
| gzip     | 84,740 B  |
| Brotli   | 71,252 B  |

The longest `itemGuid` of the list has 138 characters. The RSC payload in the HTML escapes each quote of the JSON, so the uncompressed page holds a little more than the JSON. The download of the list file itself was 271,153 B. The check sent no call to Podcast Index.

## The Wavlake album

`podcasts/byfeedurl` gives the medium `music` for the album. `episodes/byfeedid` gives its 12 songs, and each song has `season: 0` and `episode: null`. The RSS feed has `podcast:season` 1 and a `podcast:episode` for each song, in the document order 3, 5, 6, 7, 11, 12, 2, 4, 8, 9, 10, 1. Thus the index has no track numbers.

## Decisions

1. **The episode call uses `feedid`, after the batch call (KTD5).** The episode call with `podcastguid` answers 400 for a feed that the index does not know. The package drops the body of an error answer, so the resolver cannot tell that 400 from bad keys, and `logPodcastIndexFailure` logs a 400 as `podcast_index_auth_failed`. Thus the batch call runs first, and the episode calls run only for an entry whose feed has one live row, with the `feedid` of that row. The episode then always belongs to the row, so the second ask of KTD5 is not necessary. The order also sends no episode call for the 2.7% of entries that cannot resolve. This replaces "Step 1 and step 2 run at the same time".
2. **"The index does not know this guid" (KTD5):**
   - for a feed guid: no row in a batch answer, or a batch answer with `status: "false"` and no `feeds` key. Both give `unavailable` and no event;
   - for an item guid: an answer with the status 200 and an `episode` that is not an object. This gives `unavailable` and no event.
3. **An album takes the RSS path (KTD11),** because the index has no track numbers. The show loader sends no `episodes/byfeedid` request for a feed of the kind `music`, and reads the RSS feed, as it does for a list feed.
4. **Changes to KTD7.** The owner chose these on 2026-12-03, after the block. They add to the limits of the plan:

   | Limit                                             | Value                                                                                                                       | Result past the limit                                                |
   | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
   | Entry calls to the index, for one server instance | 5 each second, batch calls and episode calls together                                                                       | An entry waits for its turn until the time limit, then it is `retry` |
   | After an answer with the status 429               | No entry call for the `retry-after` seconds of that answer: 60 seconds when the header is absent, and 3,600 seconds at most | Each entry that needs a call is `retry`                              |

   The block shows that a burst of about 100 calls each second from one IP address stops each call of that address for one hour. On Vercel, the show pages call the index from the same addresses. The limits of the plan alone (16 calls in flight for each instance, at about 25 to 100 ms for each call) allow such a burst. 5 calls each second is 300 calls each minute. The native server uses 300 calls each minute as the ceiling of its calls to the search of the index.

## Found outside phase 1

`GET podcasts/byfeedurl` answers 400 for a feed URL that the index does not know. The show loader then logs `podcast_index_auth_failed` at the level `error`, but the keys are good. Each view of a show page for a feed that is not in the index sends this event. Many list feeds are not in the index, so list pages will send it often. This behavior is on `main` too.
