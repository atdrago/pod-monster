---
title: List Feeds, Albums, and Play-Through on the Site - Plan
type: feat
date: 2026-12-03
topic: list-feeds-and-music
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# List Feeds, Albums, and Play-Through on the Site - Plan

## Goal Capsule

- **Objective:** A visitor who opens a list feed or a music album on `pod.monster` sees its entries or its songs, and can play it from the first member to the last with no more taps. This works in a desktop browser, on an Android phone, and on a locked iPhone.
- **Means:** The site reads `podcast:medium` (KTD1). One server route asks Podcast Index for the entries of a list, one page at a time (KTD4, KTD5). The player keeps one audio element, holds a Play order, and starts the next member at each end (KTD14, KTD15, KTD17). The three phases ship in one pull request.
- **Product authority:** This Product Contract. The owner made the decisions marked `session-settled` on 2026-12-03. A requirement that cites a "native R" carries a rule of the native plan (see Sources / Research), and that plan holds the full text and the reason of the rule. Where this contract and the native plan differ, this contract wins for the site. An item under Dependencies / Assumptions that the owner did not confirm is a bet, and the owner can change it in review.
- **Execution profile:** All three phases ship in one pull request (owner, 2026-12-03). Phase 1 is U1 to U8. Phase 2 is U10 to U15. Phase 3 is U16 to U18, then U20, then U19. U9 is dropped (see U9).
- **Who finishes the work:** The owner reviews and merges each pull request, approves the user-facing words of KTD12, and does each device check.
- **Stop conditions:** A run stops and reports to the owner in each of these cases.
  - U1 finds that no lookup of an episode by feed guid works (KTD5).
  - U1 finds that more than half of the entries of the largest real list answer `unavailable`. That result means a wrong lookup, or a decision of the owner that cannot hold.
  - A required device row of U15 or U19 fails on pod.monster after the merge. The owner then decides with the result, and the fix goes into a follow-up pull request.
  - The run finds evidence that a decision marked `session-settled` cannot work. The report names the decision, the evidence, and the token `settled-decision-invalidated`.
- **Open blockers:** None. The device rows of U15 and U19 are steps of the owner on pod.monster, after the merge.

---

## Product Contract

### Summary

The site gives each feed a medium kind. A list feed opens as a list page that shows its entries, and a music album shows each song in Track order with album words. A list and an album play through in order, a music episode gets Next and Previous, and a tap on a play row plays its episode.

### Problem Frame

The Pod Monster app shipped list feeds and music albums on 2026-12-02 (PR #395 of `pod-monster-native`). The app keeps "Share" on a list page, so the next tester build can send a person to the page of a list feed on `pod.monster`. Requirement R52 of the native plan names a check of that page as a step before testers get a build.

The site does not read `podcast:medium`. A list feed holds `podcast:remoteItem` entries and no `<item>`, so its page shows a header and an empty "Episodes" section. An album shows its newest 100 episodes by publish date, but a feed can list its songs out of track order. The words on the page are podcast words.

The player holds one episode and pauses at its end. Next and Previous on the system media controls are off. So a visitor must open a page and tap Play for each track of a playlist or of an album.

The site is the player for each person without the app: a person with a share link, the owner of an Android phone, a person at a desktop computer, and the owner of an iPhone who did not install the app.

### Key Decisions

- **One plan covers the pages, play-through, and play rows.** (session-settled: user-directed, chosen over a plan for the pages alone, and over the pages with play-through: the owner wants the whole port in one plan.)
- **All three phases ship in one pull request.** (session-settled: user-directed on 2026-12-03, after the check of the list page of phase 1. Chosen over three pull requests with the pages first: a list page that does not play is not useful.) This decision replaces the decision of the same day for three phases that ship alone. Governs the Phases section.
- **Podcast Index answers each entry, and the site reads no feed that an entry names.** (session-settled: user-approved, chosen over a read of each source feed as in the app, and over lookups from the browser: it is the smallest change and has the lowest server cost.) The owner accepted that the site and the app can disagree on a few rows. Governs R4, R6, R7.
- **Each rule of the native plan carries over as written, where the site has the surface.** (session-settled: user-approved, chosen over rules written new for the web: the app and the site follow one rule set.) Governs each requirement that cites a native R.
- **At an advance, the page and its address stay, and only the player shows the new member.** (session-settled: user-approved, chosen over a page that follows the player, as the now-playing page of the app does: the site has no such page.) Governs R35.
- **A list feed that is a Private feed sends the guids of its entries to Podcast Index, and never its URL.** (session-settled: user-approved, chosen over no entry lookup for a Private feed: the app does the same.) Governs R21.
- **Play-through must pass for each kind of visitor: a desktop tab, an Android phone, and a locked iPhone in Safari.** The owner named each of these visitors as a user of the site. Governs R32.
- **The device check runs on the real player, on pod.monster, after the merge.** (owner, 2026-12-04, chosen over a check on the Vercel preview before the merge: the preview cannot reach Podcast Index.) For a failed required row, the owner decides with the result, and the fix goes into a follow-up pull request. A browser can refuse a start with no touch, and only a device shows that. The check page of U9 had a use only while phase 2 shipped before the player changes. Governs R32, R33.
- **An album plays through from phase 2, and a list from phase 3.** A list order starts only at a play row (R27), and play rows come in phase 3.
- **A list page and an album page have a Play button.** (session-settled: user-directed on 2026-12-03, after the check of the list page of phase 1. Chosen over no such button.) The rules are R6 to R10 of the native plan for the fixes of the music pages (see Sources / Research). Governs R52 to R56.

### Phases

- **Phase 1, pages:** R1 to R25. It starts with a measure of Podcast Index on the real lists of the native research: the share of entries that the index does not know, and the fields of its answers.
- **Phase 2, play-through for an album:** R26, and R28 to R42 for the album order.
- **Phase 3, play rows, the list order, and the Play button:** R27, R43 to R50, R52 to R56, and R29 to R36 for the list order.
- The three phases ship in one pull request. R51 applies to that pull request.

### Requirements

**Feed data (phase 1)**

- R1. The site gives each feed one medium kind from its `podcast:medium`: `list` for a base medium with the suffix `L` and for `mixed` and `mixedL`, `music` for `music`, and `standard` for each other value and for no tag. The compare ignores case (native R1). The kind is the same when the feed data comes from Podcast Index and when it comes from the RSS feed.
- R2. The entries of a list feed are the `podcast:remoteItem` elements that are direct children of `<channel>`, in document order. A remote item inside another element is not an entry (native R2).
- R3. A list keeps its order and its repeats, and the position of an entry is its index in document order. The site reads at most 5,000 entries of one list (native R3).
- R4. Podcast Index resolves each entry. The episode of an entry is the episode that the index holds for the `feedGuid` and the `itemGuid` of the entry, and the show of an entry is the show that the index holds for its `feedGuid`. The site reads the list feed itself, and it reads no feed that an entry names.
- R5. Each entry answers in one of four states: `episode`, `show` (an entry with no `itemGuid`), `unavailable`, or `retry`. A lookup that fails or does not finish answers `retry`, and the site never keeps it as `unavailable` (native R6).
- R6. An entry is `unavailable` when the index does not know its feed or its item, when the index marks its feed as dead, or when the entry is malformed.
- R7. The site does not use the `feedUrl` of an entry.

```mermaid
flowchart TB
  A[List entry] --> B{Well formed?}
  B -->|no| U[unavailable]
  B -->|yes| C{Did the lookup finish?}
  C -->|no| T[retry]
  C -->|yes| D{Does the index know the feed, and is the feed live?}
  D -->|no| U
  D -->|yes| E{Does the entry have an itemGuid?}
  E -->|no| S[show]
  E -->|yes| F{Does the index know the item?}
  F -->|no| U
  F -->|yes| P[episode]
```

**List page (phase 1)**

- R8. A feed with the medium kind `list` opens as a list page at the address of its show page. The page shows the header of a show page, then each entry of the list in the place of the episodes (native R9).
- R9. The entries load in pages while the visitor scrolls, and each position shows a placeholder row until its page answers (native R10).
- R10. An episode entry shows as an episode row with the title and the artwork of its episode. The line under the title shows "Artist · Album" by the rule of native R11: the artist of the episode, else the author of its show, and the title of its show as the album.
- R11. An episode entry is a track when its source show has the medium kind `music`, or when its list is a `musicL` list. A track row shows no publish date, no time left, and no played mark (native R11).
- R12. A show entry shows the title and the artwork of the show, and it opens the page of that show (native R12).
- R13. An unavailable row is dimmed, keeps its position, and has no action. A retry row asks again at a tap, after the page asked again two times by itself (native R13).
- R14. A list with zero entries shows an empty state. A list with entries shows its rows, also when each one is unavailable (native R14).
- R15. When the list feed changes, the page shows the new list at its next load, and each position follows the new list (native R15).
- R16. Until phase 3 ships, an episode row of a list page and a song row of an album page open the episode page, as each episode row of the site does now.

**Album page (phase 1)**

- R17. A show with the medium kind `music` is an album, and its page shows each song in Track order. Track order sorts by disc (`podcast:season`), then by track number (`podcast:episode`, else `itunes:episode`). A song with no track number comes after the numbered songs of its disc, by publish date, and the feed order breaks a tie (native R56).
- R18. Each song row of an album page is a track row (R11).
- R19. An album uses album words in the place of podcast words, on the album page, the song page, and the player: "album" for the show, "song" for an episode, no heading over the rows in the place of "Episodes" (owner, 2026-12-03), and "Track 3" for the number of a song (native R57). A show of each other kind keeps its words.

**Share preview, privacy, and limits (phase 1)**

- R20. The share preview of a list feed and of an album shows the title, the description, and the cover of the feed.
- R21. An entry lookup sends only the `feedGuid` and the `itemGuid` of an entry to Podcast Index. For a list feed that is a Private feed, the site sends these guids and never the URL of the list feed.
- R22. No log line, error report, or analytics event of an entry lookup holds a feed URL, a guid, or a title (native R47).
- R23. The site keeps the answer of the index for an entry for at most 24 hours, with no visitor attached (native R48).
- R24. One list cannot use up the Podcast Index budget of the site, and it cannot make the page of another visitor fail. An entry past a limit answers `retry` (native R50).
- R25. An operator can turn the entry lookup off with one variable. Each entry then answers `retry`.

**Play order (phase 2 for an album, phase 3 for a list)**

- R26. Each start of a music episode starts the album order at that episode, except a start from a play row of a list page (R27). The album order is the Track order of R17 (native R27).
- R27. A start from the play row of an episode entry on a list page starts the list order at the position of that entry (native R26).
- R28. A start of each other episode has no Play order, and playback stops at its end, as now (native R28).
- R29. Only a start that puts a different episode in the player changes or ends the Play order. A resume, a seek, a chapter tap, and a transcript tap keep it (native R29).
- R30. The Play order holds a position, not an episode. An advance to a member that names the episode in the player starts that episode again at 0:00 (native R30).
- R31. At the end of a member, after the site saves its end position, the player starts the next playable member. It skips a show entry, an unavailable entry, a member with no playable file, and an entry that is still `retry` after one more request. After the last member, playback stops, and the last member stays in the player (native R31).
- R32. The advance needs no touch in three cases: a desktop tab in the background, an Android phone with the screen off, and a locked iPhone in Safari (native R32).
- R33. When the next member does not start, the advance tries at most 3 members inside one give-up time. At the give-up, the player pauses, the member that did not start stays in the player, and the Play order keeps its position (native R33). A start that the browser refuses has the same result, and one tap on Play continues the order.
- R34. Each member plays as an episode of its own show: its own saved position, chapters, transcript, and episode page (native R35).
- R35. At an advance, at Next, and at Previous, the open page and its address stay. Only the player shows the new member, and the player links to the page of that member.
- R36. After a reload, the restored episode keeps its Play order. When the entry at the saved position of a list changed, the site takes the nearest position with the same episode, else the album order for a music episode, else no order (native R40).

**Music start rules (phase 2)**

- R37. A music episode that is not in the player starts at 0:00 at each start. A pause and a Play of the music episode in the player continue at the paused position (native R36).
- R38. A music episode plays at 1x, and the player shows no speed control while a music episode is in it. The saved speed of the visitor stays, and it applies to each other episode (native R53, R60).

**Track controls (phase 2)**

- R39. While the episode in the player is a music episode, Next and Previous replace the skip back and the skip forward, in the player and on the system media controls. Each other episode keeps the skip by seconds, also inside a list (native R42).
- R40. Next starts the next playable member, and it is off when the Play order has no later position. Previous restarts the episode when its position is above 3 seconds. Else Previous starts the previous playable member, and at the first member it restarts (native R43).
- R41. While a start is in flight, Next and Previous in the player are off, and a press does nothing (native R46).
- R42. For a music episode, the system media controls show the song title, the artist, and the album title.

**Play rows (phase 3)**

- R43. A tap anywhere on a play row plays its episode. A play row is each episode entry of a list page, for each list medium, and each song row of an album page (native R20). Each other episode row opens the episode page, as now.
- R44. A play row has an info control that opens the episode page. The name of the control is "Go to Song" on a track and "Go to Episode" on each other play row, and its target is 44 px or more (native R20, R25).
- R45. A tap on the play row of the episode in the player toggles play and pause. On the list page that is the source of the Play order, the toggle belongs to the row at the position of the order. A tap on another row of that episode moves the position there, with no pause and no restart (native R21, R30).
- R46. The play row of the episode in the player shows a mark over its artwork: a pause mark while it plays, a play mark while it is paused, and a load mark while its start loads. Each other row shows no mark (native R22).
- R47. A play row whose episode has no playable file does not play, and a tap on it opens the episode page (native R23).
- R48. A start from a play row follows the start rule of the Play button of the episode page, and R37 for a music episode. A tap on a play row while a start is in flight does nothing (native R24).
- R49. A visitor can use a play row and its info control with the keyboard and with a screen reader. The play row speaks its title, its artist, its album, and its play state (native R25).
- R50. While a list order plays, the player shows a link to the list page of the order. The link reads "Go to Playlist" for a `musicL` list and "Go to List" for each other list (native R58).

**Play button (phase 3)**

- R52. The page of a list feed and the page of an album show one Play button in the header. Each other page shows no such button (native fixes R6).
- R53. The button shows Pause exactly while a row of the page shows the pause mark, and a press then pauses the player. In each other state, it shows Play, or a load mark while it loads (R56) (native fixes R7).
- R54. While a row of the page shows the play mark, a press on Play continues that row in place (native fixes R8).
- R55. While no row of the page shows a mark, a press on Play does what a tap on the first playable row of the page does. The first playable row is the first row in page order that the row rule lets play (native fixes R9).
- R56. The button is disabled while the page holds no row that a press can start, and while a start is in flight. A press on a disabled button does nothing. The button shows a load mark while the start of its row loads, and while the page waits for its first rows (native fixes R10).

**Documents (each phase)**

- R51. When a phase ships, `CONCEPTS.md` states the vocabulary of that phase, and the about page states the entry lookups if its present text does not cover them.

### Key Flows

- F1. Open a list from a share link (phase 1)
  - **Trigger:** A person opens the `pod.monster` link of a list feed.
  - **Steps:** The site shows the header of the list. The entries load in pages while the visitor scrolls. Each row shows as an episode, a show, an unavailable row, or a retry row.
  - **Outcome:** The visitor sees the list in its order and can open the page of each episode or show.
  - **Covered by:** R1 to R16, R20
- F2. Play an album from a song (phase 2)
  - **Trigger:** A visitor taps Play on the page of a song.
  - **Steps:** The song starts at 0:00 at 1x, and the album order starts at that song. The player shows Next and Previous. At the end of each song, the next song starts.
  - **Outcome:** The album plays to its last song with no more taps, and the page that the visitor opened stays.
  - **Covered by:** R26, R31 to R42
- F3. Play a list from a row (phase 3)
  - **Trigger:** A visitor taps the play row of an entry on a list page.
  - **Steps:** The episode starts, and the list order starts at the position of the row. The row shows the mark of the player. At the end of each member, the next playable member starts.
  - **Outcome:** The list plays to its last playable member, and the visitor can return to the list page from the player.
  - **Covered by:** R27, R29 to R36, R43 to R50

### Acceptance Examples

- AE1. **Covers R5, R6, R12, R13.** Given a list of five entries, where the index does not know the feed of entry 2, and entry 4 has no `itemGuid`. When the visitor opens the list page, rows 1, 3, and 5 are episode rows. Row 2 is dimmed at position 2 and has no action. Row 4 shows a show and opens the page of that show.
- AE2. **Covers R5, R13, R24.** Given a list page whose lookups pass a limit of the site. The rows past the limit show as retry rows, and no row shows as unavailable for that reason. The page asks again two times by itself. After that, a tap on a retry row asks again.
- AE3. **Covers R17, R26.** Given an album whose feed lists its 12 songs with the track numbers 3, 5, 6, 7, 11, 12, 2, 4, 8, 9, 10, 1 in document order. The album page shows the songs in the order 1 to 12, and the album order plays them in that order.
- AE4. **Covers R21.** Given a list feed whose URL carries a member token. The site reads the list feed directly and sends no URL of it to Podcast Index. The site sends the guid pairs of its entries, and the rows resolve.
- AE5. **Covers R35.** Given a visitor on the page of song 3 of an album, who taps Play. When song 3 ends, song 4 starts. The page and its address still show song 3, the player shows song 4, and the player links to the page of song 4.
- AE6. **Covers R32, R33.** Given a locked phone whose browser refuses the start of the next member. At the give-up, the player is paused and holds the member that did not start. When the visitor unlocks the phone and taps Play, that member plays, and the next advance starts the member after it.
- AE7. **Covers R37, R40.** Given song A at 1:30 in an album order. When the visitor presses Next, song B starts at 0:00. When the visitor then presses Previous inside 3 seconds, song A starts at 0:00, not at 1:30.
- AE8. **Covers R38, R39.** Given a visitor with a saved speed of 1.5x, and a `mixed` list where a music entry comes before a podcast entry. The music entry plays at 1x, with Next and Previous and no speed control. After the advance, the podcast entry plays at 1.5x, with the skip by seconds and the speed control.
- AE9. **Covers R30, R45, R46.** Given episode X at positions 5 and 40 of a list, and X plays from position 5. On the list page, only row 5 shows the pause mark. When the visitor taps row 40, playback continues, the mark moves to row 40, and the next advance starts position 41.
- AE10. **Covers R15, R36.** Given a visitor at position 60 of a list order, and the publisher adds 3 entries at the top of the list. After a reload, the member in the player is at position 63, and the next advance starts position 64.

### Success Criteria

- A share link of a list feed from the app opens a list page with its entries on `pod.monster`, before testers get the next build of the app. This closes the site part of native R52.
- The share of entries that the index does not know, over the 21 real lists of the native research, is on record before phase 1 ships.
- On a locked iPhone in Safari, an album of three short tracks plays from the first track to the last with no touch. The same run passes in a desktop tab in the background, and on an Android phone with the screen off.
- The largest real list of the native research (2,085 entries from 1,693 feeds) opens, scrolls to its end, and plays. While it loads, a show page for another visitor loads with no error.
- The Wavlake album of the native research shows and plays in Track order.

### Scope Boundaries

- No rule for the Library, Home, alerts, downloads, Siri, the sleep timer, or boosts. The site has no surface for them.
- No read of a feed that an entry names (R4).
- No saliency crop of a list cover. The site keeps its present artwork frame, which shows the whole cover.
- No change to search. A list shows in the results as each feed does.
- No Next and Previous for an episode that is not a music episode.
- No shuffle, no repeat, no general play queue, and no way to make or edit a list.
- No use of a remote item in `podcast:podroll` or `podcast:publisher`. A feed whose medium is `publisher` opens as a show page, as now.
- No mark of the track number on a row, and no gapless playback.
- No change in the `pod-monster-native` repo.

#### Deferred to Follow-Up Work

- A read of the source feed for an entry that the index does not know. It waits for the measured share of such entries (Success Criteria).

### Dependencies / Assumptions

- **Podcast Index episode lookup.** The API document of the index (v1.12.1) states that `episodes/byguid` takes a `guid` and one of `feedid`, `feedurl`, or `podcastguid`. The document has no example with `podcastguid`, and it does not state the answer for an unknown guid. U1 verifies both with real calls. `POST podcasts/batch/byguid` gives the feed of each feed guid, and it is the other source of a `feedid`.
- **Fields of the index answer.** The episode answer holds the audio file, the duration, the artwork, and the title of the show. It holds no artist and no feed URL. Thus the artist of R10 is always the author of the show, and the feed URL of an entry comes from the feed answer. With no author, the line shows the album alone.
- **Medium in the index answer.** The API document states that each feed answer carries `medium`. The types of the upstream library do not declare the field. U1 verifies the field on a real album and on a real list.
- **Podcast Index terms.** The terms forbid a cached copy that lives longer than its cache header permits, and the live header is `no-cache`. R23 uses the 24 hours that the owner chose for the app. U1 records the header of a real answer.
- **Private feed rule of the loaders.** Verified on 2026-12-03: the show loader and the episode loader make no index call for a Private feed.
- **A song always plays at 1x (R38).** The app lets a listener set a speed for one album. The site has no setting for each show, so a song has no speed control. The owner did not confirm this.
- **Place of the list link (R50).** The app puts "Go to Playlist" in the menu of the episode page. The site puts the link in the player, because the player is its now-playing surface. The owner did not confirm the place.
- **Song details on the system media controls (R42).** The owner did not confirm this rule.
- **Devices.** The owner has an iPhone for the device check. No Android phone is confirmed for the check of R32.
- **Site part of native R52.** The next tester build of the app waits for phase 1.

### Outstanding Questions

#### Deferred to Implementation

- Which Android phone or emulator does the check of R32 use? The owner answers in the device check of U15. Until then, the Android row of that check stays open.
- The owner approves the words of the table under Words in the pull request.
- U1 can change the time limit and the slot counts of KTD7. Each change goes into KTD7 in the same pull request.

### Sources / Research

- **The native plan:** `docs/plans/2026-11-30-1115-feat-list-feeds-and-play-order-plan.md` in the `pod-monster-native` repo, merged in PR #395 on 2026-12-02. It holds each native R, the Key Decisions of the owner, and the research on real feeds. Its vocabulary is in the `CONCEPTS.md` of that repo, under "List feeds".
- **The native plan for the fixes of the music pages:** `docs/plans/2026-12-03-1317-fix-music-page-fixes-plan.md` in the `pod-monster-native` repo, merged in PR #400 on 2026-12-03. R6 to R10 of that plan are the rules of the Play button ("native fixes R"). `src/utils/pagePlayControl.ts` and `src/contexts/PagePlayContext.tsx` hold its code.
- **Native code to port,** in the `pod-monster-native` repo: `packages/server/src/feed/feedMedium.ts` (the rule of R1), `packages/server/src/feed/listEntries.ts` and `remoteItem.ts` (the pairs and the revision), `src/utils/playOrder.ts` (the rules of the Play order), `src/utils/compareEpisodesBySeasonEpisode.ts` (Track order), `src/utils/listEntrySourceLine.ts` (the line of R10), and `src/utils/playRow.ts`. The fixture `packages/server/src/feed/__fixtures__/podcast-index-podcasts-batch-byguid.json` is a real answer of the batch call.
- **Real feeds, from the native plan:** 21 list feeds of `ChadFarrow/chadf-musicl-playlists`, in the `docs` folder of its `main` branch. The largest holds 2,085 entries from 1,693 feeds. Each real entry has an `itemGuid`, and 18 of 21 lists carry no `feedUrl`. Two lists are empty: `flowgnar-music-playlist.xml` and `https://stats.podcastindex.org/v4vmusic.rss`. Raw GitHub serves the lists as `text/plain`.
  - A list for a manual check: `https://raw.githubusercontent.com/ChadFarrow/chadf-musicl-playlists/main/docs/MMM-music-playlist.xml`.
  - The Wavlake album `https://wavlake.com/feed/music/9b936903-2294-4511-ade5-e09c5d405cfe` lists its 12 songs out of track order.
- **Site code, read 2026-12-03:**
  - No code reads `podcast:medium` or a channel-level `podcast:remoteItem`. `feedsmith` 3.0.0 is in `package.json`, and its types declare `podcast.medium`, `podcast.guid`, and `podcast.remoteItems`.
  - `utils/server/loadFeed.ts`: the show loader asks Podcast Index first, and uses the RSS feed when the index gives no episodes. A list feed takes that RSS path now. Each index call has a time limit of 5 seconds, in `packages/podcast-index/utils/request.ts`.
  - `utils/server/parseRssFeed.ts`: a feed with zero `<item>` gives a feed with no episodes, not a failure.
  - `utils/server/podcastIndex.ts`: `logPodcastIndexFailure` logs an endpoint and a reason, and never the error text. `PodcastIndexEndpoint` is a closed union.
  - `declarations/PodcastDxClient.d.ts`: the place that adds a field to an upstream type.
  - `app/feeds/[feedUrlBase64]/page.tsx`: the show page sorts by publish date only for a serial show. It gives each client component a trimmed copy of its data.
  - `components/molecules/EpisodeList.tsx`: each episode row is a link to the episode page.
  - `components/molecules/Media/Media.tsx`: the `<audio>` element has the `key` of its source, so each episode gets a new element. `components/organisms/MediaPlayer/MediaPlayer.tsx` starts that element from `loadeddata`, and it pauses at `ended` and at `abort`.
  - `contexts/MediaContext.tsx`: the `previoustrack` and `nexttrack` handlers are `null`, and the speed is one saved value for the player. The player is in the root layout, and it links to the page of its episode.
  - `hooks/usePlayEpisodeAt.ts`: the one start function. A start resumes the saved position, also for an episode at its end.
  - `contexts/SettingsContext/SettingsContext.tsx`: the browser database is at version 7 with two stores. The key of a saved position is the feed URL and the episode identity. The hydration check of `mediaPlayerSettings` reads only `feedUrl` and `episodeIdentity`.
  - `packages/podcast-index`: no call by feed guid exists. `episodeByGuid` takes an episode guid and a feed URL.
  - `app/api/podcasts/chapters/route.ts`: the route sends a shared cache header for a public target, and a private header for a Private feed. `utils/redactFeedPaths.ts` redacts the value of a `url` parameter.
  - No rate limit, shared cache, or key-value store exists in the site.
- **Podcast Index API document, v1.12.1:** `https://podcastindex-org.github.io/docs-api/`, read 2026-12-03 from its OpenAPI source.
  - `episodes/byguid` takes `podcastguid`. Its episode holds `enclosureUrl`, `enclosureType`, `duration`, `image`, `feedImage`, `feedTitle`, `feedId`, `season`, `episode`, `chaptersUrl`, `transcripts`, and `persons`.
  - `podcasts/batch/byguid` and each other feed call give `url`, `title`, `author`, `image`, `medium`, `dead`, and `id`. No batch call for episodes exists.
  - `episodes/byfeedid` permits a `max` of 1,000.
  - The document states no rate limit, no size limit of a batch, and no cache time. An auth token is valid for 3 minutes.
- **Playback in a browser, read 2026-12-03:**
  - WebKit bug 229688: a change of `src` and a `play()` on the same element at `ended` is the pattern that Safari supports for an advance. WebKit bug 261554: a second element did not help.
  - WebKit bug 267606 is open: after iOS 17.2, a change of `src` after `ended` can give no sound. A 2026 thread of the Apple developer forum (857756) reports the same failure in a web view on iOS 27.
  - No source found confirms the behavior on iOS 18 or later. Only a device shows it.
  - Chrome does not slow the timers of a tab that plays sound. A change of `src` resets `playbackRate` to `defaultPlaybackRate`.
- **Next.js 16 and Vercel caches, read 2026-12-03:** `unstable_cache` keeps a value across function instances and across deploys. `'use cache'` needs `cacheComponents`, and its remote form keys each value by build. A CDN cache holds one answer for each full address of a GET, in each region.
- **Namespace text:** `docs/tags/medium.md` and `docs/tags/remote-item.md` of `Podcastindex-org/podcast-namespace`.

---

## Planning Contract

**Product Contract preservation:** This plan changes no requirement, flow, or acceptance example. It replaces the unverified statements under Dependencies / Assumptions with the facts of the research. Each planning question of the Product Contract has its answer in a decision below.

### Key Technical Decisions

**Feed data**

- KTD1. **The two feed mappers give each feed its medium kind, with one pure rule.** `PodcastFeed` gets `mediumKind` and `isMusicList`. `PodcastEpisode` gets `feedMediumKind` and `feedAuthor`, next to the `feedTitle` that it holds now. The rule of R1 is one function, and both mappers call it. When the loader reads the RSS feed, the medium of the RSS feed decides. Else the `medium` of the Podcast Index answer decides.
- KTD2. **feedsmith is the one parser of the entries.** Its `channel.podcast.remoteItems` holds only the direct children of `<channel>`, so R2 needs no code. Each raw item up to the limit of R3 gives one pair, so a repeat and a malformed item keep their positions. An item is malformed when its `feedGuid` is not a UUID after a trim and a change to lower case, or when its `itemGuid` is longer than 512 characters. A malformed item gives an empty pair.
- KTD3. **A list feed takes the RSS path, and its pairs travel to the page.** When the Podcast Index answer gives the kind `list`, the loader makes no episode call and reads the RSS feed. The result of the show loader gets `list`: the pairs, and a revision that is the SHA-256 of the ordered pairs. The page gives both to its client component.
  - A Vercel function keeps no memory between requests. This path reads the list feed one time for each page view, as the site does now.
  - The largest real list adds about 213 KB to the page payload before compression, and about 85 KB with gzip (U8).
  - The rejected option is a route that takes the feed URL and an offset. It reads the list feed again for each page of entries, or it needs a shared cache whose key can be a Private URL.

**Entry lookup**

- KTD4. **One route resolves at most 25 pairs for each call: `POST /api/podcasts/list-entries`.** (session-settled: user-approved, chosen over a read of each source feed as in the app, and over lookups from the browser: it is the smallest change and has the lowest server cost.) Governs R4, R6, R7.
  - The body holds pairs and no URL. The answer holds one entry for each pair, in the same order.
  - A POST keeps each guid out of the address, so out of the request log of the host and out of each breadcrumb (R22).
  - The route never gets the URL of the list feed, so R21 holds with no check of the feed.
- KTD5. **The lookup of one page is one feed call, and one episode call for each entry.**
  1. `POST podcasts/batch/byguid` with the different feed guids of the page gives the `url`, `title`, `author`, `image`, `medium`, `dead`, and `id` of each feed.
  2. `GET episodes/byguid` with `guid` and the `feedid` of the row of step 1 gives the episode of each entry that has an `itemGuid`. Step 2 runs after step 1, and only for an entry whose feed has one live row.
  3. U1 changed step 2. `podcastguid` works, but it answers 400 for a feed that the index does not know, and the package cannot tell that 400 from bad keys. With `feedid`, the site sends no episode call for an entry that cannot resolve.

  | Condition, in this order                                                                                                                | State         |
  | --------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
  | The pair is empty                                                                                                                       | `unavailable` |
  | The feed call fails or passes the time limit                                                                                            | `retry`       |
  | The feed answer holds no row with the guid and a `dead` of 0, or two such rows, or the `url` of the row is not an `http` or `https` URL | `unavailable` |
  | The entry has no `itemGuid`                                                                                                             | `show`        |
  | The episode call fails, passes the time limit, or gets no slot                                                                          | `retry`       |
  | The index holds no episode whose identity is the `itemGuid`                                                                             | `unavailable` |
  | The index holds the episode                                                                                                             | `episode`     |
  - The feed of an entry is the one row of the feed answer with its guid and a `dead` of 0. The conditions on that row apply R6: without such a row, the index knows no usable feed for the guid.
  - The feed URL of the show of an entry is the `url` of that row after `normalizeFeedUrl`. It is the feed part of each link and of each saved position of the entry, so it agrees with the address of the show page. The site does not read the `feedUrl` attribute of an entry (R7).
  - The episode must belong to that row. The call asks with the `feedid` of the row, so an answer whose `feedId` is not the `id` of the row gives `unavailable`.
  - An answer that means "the index does not know this guid" is not a failure. It gives `unavailable` and no event, also when its HTTP status is not OK. For a feed guid, that answer is no row in the batch answer, or `status: "false"` with no `feeds` key. For an item guid, it is the status 200 with an `episode` that is not an object. `docs/research/podcast-index-list-entry-measure.md` records each answer (U1).
  - An episode with no playable file is still an `episode`.

- KTD6. **The shared cache is `unstable_cache` of Next.js: one value for each pair and each UTC day, and only for a found episode.** The cached function throws for a miss and for a failure, so the cache holds neither. A miss asks again at the next view, so a new song shows when the index knows it. The feed call has no cache.
  - The key parts are the SHA-256 of the two guids and the UTC date of the request. The `revalidate` time is 24 hours, and the cached function takes no argument. Thus the key holds no guid and no data of a visitor (R22, R23).
  - `unstable_cache` gives a value that is past its `revalidate` time to the caller, and then runs the function again in the background. When that run throws, Next.js keeps the old value and writes the key to the host log. With the date in the key, a request reads only a value of its own UTC day. So that path never runs, and no request gets a value that is older than 24 hours (R23).
  - The error that the cached function throws has a fixed message. It holds no guid and no URL.
  - `'use cache: remote'` is the newer API. It needs `cacheComponents`, which changes each page of the app, and its keys do not survive a deploy. A `// TODO` at the call names that move.
  - A CDN cache on a GET route is the other option. It puts the guids in the address, and it holds one answer for each exact page of 25.
- KTD7. **The limits of the lookup (R24).**

  | Limit                                              | Value                                                                                                        | Result past the limit                             |
  | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
  | Pairs for each call of the route                   | 25                                                                                                           | The route answers 400                             |
  | Time for each call of the route                    | 8 seconds                                                                                                    | Each entry with no answer is `retry`              |
  | Index calls at one time, for one call of the route | 8                                                                                                            | An entry waits for a slot                         |
  | Index calls at one time, for one server instance   | 16                                                                                                           | An entry waits for a slot, until the time limit   |
  | Page requests at one time, for one browser tab     | 2                                                                                                            | A page waits                                      |
  | Time near the viewport before a page asks          | 300 ms                                                                                                       | A page that scrolls past asks nothing             |
  | Index calls each second, for one server instance   | 5                                                                                                            | An entry waits for its turn, until the time limit |
  | After an index answer with the status 429          | No entry call for the `retry-after` seconds: 60 seconds when the header is absent, and 3,600 seconds at most | Each entry that needs a call is `retry`           |

  The owner added the last two rows on 2026-12-03, after U1. A burst of about 100 calls each second made Podcast Index block the IP address of the caller for one hour. The batch calls and the episode calls share the 5 calls each second.

  The show loader and the episode loader use none of these slots, so a list cannot hold the page of another visitor. The route has a `maxDuration` of 15 seconds.

  The limit for one server instance holds only inside that instance. The site has no shared store, so no limit bounds all instances together. The bounds that always hold are the limits for one call and for one tab, the cache, and the off switch.

- KTD8. **The off switch is the server variable `DISABLE_LIST_ENTRY_LOOKUP`.** With the value `true`, the route answers `retry` for each pair and makes no index call (R25). On Vercel, a change of the variable applies from the next deploy.

**Pages**

- KTD9. **The browser holds each page of entries as its own query.** The key is `['listEntries', revision, offset]`, with no URL. One hook holds the query and returns its result.
  - A page asks when it is near the viewport (KTD7). The first page loads from the browser too: one path, and the share preview needs no entries.
  - A page that holds a `retry` entry asks again by itself after 5 seconds, and again 15 seconds later. After that, it asks only at a tap on a retry row (R13).
  - Each later request of a page holds only the pairs that answered `retry`, so a known answer costs no second index call.
  - The query never becomes stale. Its `staleTime` is `Infinity`, and it does not ask again at mount, at reconnect, or at window focus, as the chapters query in `contexts/MediaContext.tsx` does now. Only the two timed tries and a tap on a retry row send a later request.
  - While a request of a page runs, each retry row of that page is disabled, and a press does nothing.
- KTD10. **The list page is a branch of the show page, and one row component serves each episode row.** The page keeps its header and shows `ListEntryList` in the place of `EpisodeList`. The row comes out of `EpisodeList` with no change of its look. Each position has a row of one height, so a placeholder and its answer take the same space. A row off screen uses `content-visibility: auto`, so the browser can skip its layout in a list of 2,085 rows. Each row is 96 px tall, and the rows touch: 96 px is the pitch of the rows of a show page, 80 px of artwork and a 16 px gap. The owner found the first rows of 100 px with a 16 px gap too far apart (2026-12-03).
- KTD11. **The loader gives an album up to 1,000 songs in Track order.** An album takes the RSS path, as a list feed does (KTD3). The RSS path keeps each item up to 1,000, the limit of `max` in the API document, with no sort by date. When the server cannot read the RSS feed of an album, and Podcast Index gives the kind `music`, the loader takes the songs and the song page from Podcast Index, with `max` 1,000. On 2026-12-03, Wavlake answered the fetch of the server with a 403 bot challenge (`x-vercel-mitigated: challenge`), and curl got 200. Podcast Index has no track numbers (U1), so such an album sorts by publish date. The loader logs `album_rss_fallback_to_podcast_index` with the Podcast Index id and no feed URL.
  - One pure helper sorts by R17. The album page and the album order read that one order.
  - The sort is stable, so the feed order breaks a tie.
  - An album page has no "Include trailers" control, because it shows each song (R17).
  - The RSS parser reads the disc and the track number from the tags of R17 now. U1 found that the index gives no track numbers: each song of the real Wavlake album has `season: 0` and no `episode`. Thus the show loader and the episode loader read the RSS feed for a feed of the kind `music`.
- KTD12. **One module holds the words of each medium kind.** The table under Words lists each string. A component asks the module for a string and holds no album word of its own.
- KTD13. **The share preview keeps the Open Graph type `website`.** `createMetadata` writes that type for each page now, and R20 names only the title, the description, and the cover. Tests prove the three for a list feed and for an album.

**Player**

- KTD14. **One audio element stays for the life of the open player, and one start function starts an episode in the task of its trigger.**
  - `Media` gives its `<audio>` no `key`, so a new source loads in the same element.
  - The start function commits the state of the new episode with `flushSync`, and then calls `play()` on the element, in the same task. The Play button, the advance, Next, Previous, and a play row all use it.
  - Safari lets an element that played from a tap change its source and play again. A new element that starts from `loadeddata`, as now, has no such permission on a locked phone.
  - A change of source fires `abort` on the element, and the element reports the time 0 before the new file loads. The player must not pause for that `abort`, and it must not save that 0 as the position of the new episode.
  - The device rows of U15 check this order on a locked iPhone. If a required row fails there, the start function follows the second result of U9 step 8, and the change goes into this decision.
  - The `<video>` keeps its `key`. R32 holds for a member with an audio file. An advance to or from a video member works in a visible tab. It ends full screen and Picture in Picture, because each video source has its own element.
- KTD15. **The Play order is state of the player context, and its rules are pure functions.** `utils/playOrder.ts` ports the rules of the app: the start rule (R26 to R29), the scan steps (R31, R40), the start time of a member, and the transport pair (R39). Phase 2 ports the rules of an album order, and phase 3 ports the rules of a list order.
  - An album order holds the feed URL of the album and no position. Its position is the place of the song in the player in Track order, because an album holds each song one time.
  - The order is a new optional field `playOrder` of `mediaPlayerSettings`. A new optional field needs no raise of `SETTINGS_VERSION`, which stays 7.
  - An older build ignores the field and drops it at its next write. So a rollback loses the saved order and breaks nothing.
- KTD16. **The medium kind travels with the episode in the player.** The context holds `mediumKind`, and `mediaPlayerSettings` gets it as an optional field in phase 1, for the words of R19. Phase 2 reads it for the start rules and the track controls. A saved record with no `mediumKind` is `standard`.
  - A music episode is an episode whose show has the medium kind `music`.
  - An episode of a podcast in a `musicL` list has a track row (R11), and it is not a music episode. It keeps the skip buttons, the speed control, and its saved position.
- KTD17. **The player prepares the next member when a member starts, and the `ended` handler sends no request.** The prepare step runs when the episode in the player or the Play order changes. It finds the next playable member and holds its start data. At the end of a member, the handler starts that member through the start function of KTD14.
  - For an album, the songs come from the feed route of KTD21. For a list, they come from the pairs and the entry pages (KTD23).
  - When the data is not ready at the end, the advance waits inside the give-up time. That late start can fail on a locked phone, and then KTD18 applies.
- KTD18. **The give-up (R33).**
  - One give-up time of 20 seconds covers each try of one advance. It starts at the end of the last member that played, or at a press of Next or Previous.
  - `play()` rejects with `NotAllowedError`: the browser refused. The advance gives up at once.
  - The element fires `error`, or `play()` rejects with `NotSupportedError`: the try failed. The advance takes the next member, for at most 3 members.
  - `currentTime` does not move: the advance gives up at the give-up time. The check compares clock times at a timer and at `visibilitychange`, because a background tab can delay a timer.
  - At a give-up the player pauses. The state already holds the member that did not start, so one tap on Play starts it.
  - Each advance has a run id. An answer that arrives for an older run starts nothing.
- KTD19. **The track controls show one pair at a time.**
  - For a music episode, the player shows Previous and Next in the place of the two skip buttons. The Media Session gets handlers for `previoustrack` and `nexttrack`, and `null` for `seekbackward` and `seekforward`. Each other episode gets the reverse.
  - No source states which pair iOS shows when both pairs have handlers. One pair removes the question.
  - The metadata of a music episode is the song title, `feedAuthor` as the artist, and the show title as the album (R42). With no author, the artist is absent.
  - Next is on unless the player knows that the order has no later position.
  - A press on Next or on Previous sets `isStartInFlight` until the new member plays or the scan ends. When the scan finds no playable member, the press changes nothing, and the member in the player continues.
- KTD20. **The music start rules live in the start function and in the rate that `Media` gets.** A music episode that is not in the player starts at 0:00 (R37). The rate is 1 for a music episode, else the saved rate, and the player hides the speed control (R38). The saved rate does not change.
- KTD21. **`GET /api/podcasts/feed?url=` gives the source of a Play order.** It answers through the show loader: the songs of an album in Track order (phase 2), and the pairs and the revision of a list feed (phase 3). It trims each song to the fields that the start function reads. It uses the parameter name `url` and the cache headers of the chapters route, so the present redaction and the Private rule apply.

**Play rows and the list order**

- KTD22. **A play row is a button and a link, side by side.** The button covers the artwork and the text, and it plays. The link is the info control. HTML permits no control inside a control, so neither one holds the other.
  - A play row reads the player through a second context. That context holds only the identity of the episode in the player, its play state, the start-in-flight flag, and the Play order.
  - `MediaContext` changes at each `timeupdate` event. A row that reads it renders about 4 times each second while sound plays, and a list can hold 2,085 rows.
- KTD23. **The list order reads the pairs and the entry pages through the query cache.** The scan for the next member uses the query of KTD9, so the list page and the player share each answer. It sends one request at a time. It skips by R31, and it gives a `retry` entry one more request. After a reload, the player reads the list again through KTD21 and moves the order by R36: the nearest position with the same pair.
- KTD24. **An episode at its end starts at 0:00, in the one start function.** An episode is at its end when its saved position is less than 1 second before its saved duration, or past it. This is the start rule of the app (native R24), which R48 names. It applies from phase 3 to each start: the Play button, a play row, and an advance to a podcast member. Without it, an advance to a finished episode ends at once.

**Documents**

- KTD25. **The about page keeps its text.** Its sentence on "podcast lookups, and episode lookups" covers the entry lookups. `CONCEPTS.md` gets the rule for a list feed that is a Private feed (R51).

**Play button**

- KTD26. **The list component of the page owns the state of the Play button, and a React context carries it to the header.** `ListEntryList` and `EpisodeList` hold the marks and the rows, and each derives one value: the state, the disabled flag, and a press handler. The show page passes its header to the list component as a prop, and the list component renders the header inside `PagePlayContext`. This is native KTD1 of the fixes plan. Rejected: a hook in the header that reads the player and the query cache, because it is a second source for "the row that plays" and a second start path.
- KTD27. **A press on the button runs the path of a tap on the target row.** The target row is the first marked row while a mark shows, else the first playable row (R55). So the rules of the play rows apply with no new start code: R45, R48, and the guard of a start in flight (native fixes KTD2). The button is a wide pill with an icon and the word "Play" or "Pause", as the Play button of an album in Apple Music (owner, 2026-12-04). It sits in the header, in the column beside the artwork, under the feed link (owner, 2026-12-04). The feed link keeps to one line, with an ellipsis.

### Words

These strings are end-user copy. The owner approves them in the pull request.

| Place                                              | Now                                          | Album                                     | List                                                                                              |
| -------------------------------------------------- | -------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Heading of the rows                                | Episodes                                     | No heading (owner, 2026-12-03)            | No heading for a `musicL` list, else "Episodes" (owner, 2026-12-03)                               |
| Alt text of the cover                              | Podcast artwork for "X"                      | Album artwork for "X"                     | "Playlist artwork for "X"" for a `musicL` list, else "List artwork for "X""                       |
| Author line of the show page                       | X                                            | X                                         | "A Playlist by X" for a `musicL` list (owner, 2026-12-03), else "A List by X" (owner, 2026-12-04) |
| Start of the share description                     | none                                         | none                                      | "A Playlist by X · 27 tracks. " before the description, for a `musicL` list (owner, 2026-12-04)   |
| Number on the episode page                         | Season 2, Episode 3                          | Track 3                                   | By the kind of the source show                                                                    |
| Alt text of the episode artwork                    | Podcast episode or chapter artwork           | Song or chapter artwork                   | By the kind of the source show                                                                    |
| Play control                                       | Play podcast, Pause podcast                  | Play song, Pause song                     | By the kind of the member                                                                         |
| Load failure in the player                         | Failed to load episode. Press play to retry. | Failed to load song. Press play to retry. | By the kind of the member                                                                         |
| Empty list (phase 1)                               | none                                         | none                                      | This list has no entries yet.                                                                     |
| Unavailable row (phase 1)                          | none                                         | none                                      | Unavailable                                                                                       |
| Retry row (phase 1)                                | none                                         | none                                      | Couldn't load this one. Press to try again.                                                       |
| Track controls (phase 2)                           | none                                         | Previous song, Next song                  | By the kind of the member                                                                         |
| Info control (phase 3)                             | Go to Episode                                | Go to Song                                | "Go to Song" on a track, else "Go to Episode"                                                     |
| List link in the player (phase 3)                  | none                                         | none                                      | "Go to Playlist" for a `musicL` list, else "Go to List"                                           |
| State of a play row, for a screen reader (phase 3) | none                                         | Playing, Paused, Loading                  | Playing, Paused, Loading                                                                          |
| Name of the Play button of the page (phase 3)      | none                                         | Play "X", Pause "X", Loading              | Play "X", Pause "X", Loading                                                                      |
| Word on the Play button of the page (phase 3)      | none                                         | "Play", "Pause" (owner, 2026-12-04)       | "Play", "Pause" (owner, 2026-12-04)                                                               |

### High-Level Technical Design

The list page reads the list feed one time, and the browser asks for the entries in pages (KTD3 to KTD9):

```mermaid
sequenceDiagram
  participant B as Browser
  participant P as Show page on the server
  participant F as List feed
  participant R as Route list-entries
  participant C as Shared cache
  participant I as Podcast Index
  B->>P: GET the page of the list feed
  P->>F: read the RSS feed through the Feed guard
  F-->>P: channel with remote items
  P-->>B: header, pairs, revision
  loop each page of 25 pairs near the viewport
    B->>R: POST the pairs
    par the feeds of the page
      R->>I: podcasts/batch/byguid
    and each entry with an itemGuid
      R->>C: read the pair
      C-->>R: a found episode, or nothing
      R->>I: episodes/byguid, only with nothing in the cache
    end
    R-->>B: one state for each pair
  end
```

A start gives the Play order by the rule of R26 to R29 (KTD15):

```mermaid
flowchart TB
  A[A start of an episode] --> B{From a play row of a list page?}
  B -->|yes| L[List order at the position of the row]
  B -->|no| C{Is the episode in the player now?}
  C -->|yes| K[Keep the Play order]
  C -->|no| D{Is it a music episode?}
  D -->|yes| M[Album order at the song]
  D -->|no| N[No Play order]
```

An advance has these states (KTD17, KTD18):

```mermaid
stateDiagram-v2
  [*] --> Playing
  Playing --> Ended: the member ends
  Ended --> Stopped: no Play order, or no later playable member
  Ended --> Starting: the next member is ready, or the scan finds it
  Starting --> Playing: currentTime moves
  Starting --> Starting: the source fails, for at most 3 members
  Starting --> GaveUp: the browser refuses, or 20 seconds pass
  GaveUp --> Playing: the visitor taps Play
  Stopped --> [*]
```

### System-Wide Impact

- **Consumers of the player context:** `EpisodePage`, `EpisodePlayButton`, `EpisodeProgress`, and `MediaPlayer` read `MediaContext`. `usePlayEpisodeAt` keeps its signature, so U10 changes no caller of it.
- **Feed types:** `PodcastFeed` and `PodcastEpisode` get fields (KTD1). Each fixture changes, and so does each trimmed copy that the show page gives to a client component.
- **Saved data in the browser:** `mediaPlayerSettings` gets three optional fields: `mediumKind` (U7), `playOrder` (U12), and `feedAuthor` (U14). The database gets no store and no index, and `SETTINGS_VERSION` stays 7.
- **A list order holds the URL of its list feed, also for a Private feed.** The URL stays in the browser of the visitor, as the `feedUrl` of the settings does now.
- **Shared server state:** the cache of KTD6 is the first shared cache of the site. It holds public index data for a guid pair, and no data of a visitor.
- **Failure paths:** a failure of the index gives retry rows, and the list page still shows its header and its rows. A failure of an advance gives a paused player that holds the member.
- **What does not change:**
  - the page of a standard show, and its reference images
  - the rule that a Private feed makes no index call in the two loaders
  - the redaction of logs and error reports, because no new address holds a URL or a guid outside the `url` parameter
  - the Feed guard on each server fetch, because the list feed and the feed route go through `loadShow`
  - the `pod-monster-native` repo

### Operational Notes

- Phase 1 reaches production before the next tester build of the app.
- To turn the entry lookup off, the operator sets `DISABLE_LIST_ENTRY_LOOKUP` to `true` in the Vercel project and deploys again.
- Sentry shows the health of the lookup. The events are `podcast_index_unavailable` and `podcast_index_auth_failed` with the endpoint `podcasts/batch/byguid` or `episodes/byguid`, and `list_entries_truncated`.
- A rollback of phase 1 leaves no data. A rollback of phase 2 or of phase 3 leaves optional fields in `mediaPlayerSettings`, and the older build drops them at its next write.
- The measure of U1 uses the live keys of the site, so it counts against the same budget as production.

### Assumptions

The owner did not confirm these bets. Each one is open to change in review.

- The page payload of the largest real list, about 200 KB before compression, is acceptable (KTD3).
- The cache holds only found episodes, and a miss costs one index call at each view (KTD6).
- The values of KTD7 are first values. U1 measures the time of an index call, and no load test exists.
- U1 sends about 5,000 calls to Podcast Index with the keys in `.env.local`, at most 4 at one time.
- A video member is outside R32 (KTD14).
- A `flushSync` and a `play()` in the `ended` handler count as one task for Safari. The device rows of U15 prove it.
- The start rule at the end changes the Play button of the episode page from phase 3 (KTD24).
- A list that is not a `musicL` list uses the heading "Episodes" (Words).
- A `musicL` list has no heading over its rows, and uses the cover text "Playlist artwork" (Words). R19 names only the words of an album.
- The Vercel project runs with Fluid compute, so one instance serves more than one request at a time. Without it, the limit for one server instance in KTD7 has no effect.
- On the index path, the order of the index answer breaks a tie of R17, because the index gives no feed order (KTD11).
- A given start time wins over the 0:00 rule of R37, for example the time of a share link (U14).
- The list link of R50 shows only where the link to the episode page shows now: in the large player (U18).
- The Android row can stay open only when the owner says so.

### Risks

| Risk                                                                                                                                                                     | Answer of the plan                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A locked iPhone refuses the start of the next member. WebKit bug 267606 is open since iOS 17.2, and a 2026 thread reports the failure on iOS 27 in a web view.           | The device rows of U15 check the real player on pod.monster after the merge. The owner decides on a fail, as the Product Contract states. R33 gives the visitor one tap to continue.                                        |
| The one audio element changes the start path of each episode: the start time on iOS, the `abort` event, the retry after an error, and the save of the position.          | U10 adds tests of the present behavior first. The owner does the manual rows of U10 on an iPhone.                                                                                                                           |
| Podcast Index does not document its rate limit, its answer for an unknown guid, or the size limit of the batch call.                                                     | U1 records the answer for an unknown guid, the result of a batch of 25, and each answer with the status 429, before U3 to U5. No step measures the rate limit itself. KTD7 limits the calls, and KTD8 turns the lookup off. |
| The terms of Podcast Index permit a cached copy only as long as the cache header permits.                                                                                | R23 is the decision of the owner. U1 records the real header. KTD6 bounds the age of an answer that the site serves. Vercel can hold an unread copy until it evicts that copy.                                              |
| Any client can call the route, and each call makes index calls with the key of the site. The search of the site already gives each browser a signed token for 3 minutes. | The route takes at most 25 pairs and applies the malformed rule of KTD2 to each one (U5). KTD7 and KTD8 apply. A rate rule of the host is an operator step outside this plan.                                               |
| `unstable_cache` is a legacy API.                                                                                                                                        | The Next.js 16 documents state that it continues to work. The `// TODO` of KTD6 names the move.                                                                                                                             |

---

## Implementation Units

| Unit | Title                                                 | Main files                                                                                         | Depends on |
| ---- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------- |
| U1   | Measure Podcast Index on the real lists               | `scripts/measureListEntries.ts`, `docs/research/podcast-index-list-entry-measure.md`               | none       |
| U2   | Feed data: medium kind and list pairs                 | `utils/mediumKind.ts`, `utils/server/listEntries.ts`, `utils/server/loadFeed.ts`                   | U1         |
| U3   | Podcast Index package: lookups by feed guid           | `packages/podcast-index/`                                                                          | U1         |
| U4   | Entry resolver                                        | `utils/server/resolveListEntries.ts`                                                               | U2, U3     |
| U5   | Entry route and fetcher                               | `app/api/podcasts/list-entries/route.ts`, `rest/fetchListEntries.ts`                               | U4         |
| U6   | List page                                             | `components/organisms/ListEntryList/`, `components/molecules/EpisodeRow/`                          | U2, U5     |
| U7   | Album page and album words                            | `utils/albumTrackOrder.ts`, `utils/mediumWords.ts`, `components/molecules/EpisodeList.tsx`         | U2         |
| U8   | Share preview and documents of phase 1                | `app/feeds/[feedUrlBase64]/page.test.tsx`, `CONCEPTS.md`                                           | U6, U7     |
| U9   | Device check page (dropped)                           | none                                                                                               | none       |
| U10  | Player: one audio element and one start function      | `components/molecules/Media/Media.tsx`, `contexts/MediaContext.tsx`, `hooks/usePlayEpisodeAt.ts`   | phase 1    |
| U11  | Feed route: the source of a Play order                | `app/api/podcasts/feed/route.ts`, `rest/fetchPlayOrderSource.ts`                                   | U7         |
| U12  | Play order: rules, state, and saved order of an album | `utils/playOrder.ts`, `contexts/MediaContext.tsx`                                                  | U10        |
| U13  | The advance                                           | `contexts/MediaContext.tsx`, `components/organisms/MediaPlayer/MediaPlayer.tsx`                    | U11, U12   |
| U14  | Music mode: start rules and track controls            | `contexts/MediaContext.tsx`, `components/organisms/MediaPlayer/MediaPlayer.tsx`                    | U13        |
| U15  | Documents of phase 2                                  | `CONCEPTS.md`, `docs/research/locked-phone-advance-check.md`                                       | U14        |
| U16  | Play rows                                             | `components/molecules/EpisodeRow/`, `utils/playRow.ts`                                             | U14        |
| U17  | List order                                            | `utils/playOrder.ts`, `contexts/MediaContext.tsx`, `app/api/podcasts/feed/route.ts`                | U16        |
| U18  | Start rule at the end, and the list link              | `contexts/MediaContext.tsx`, `components/organisms/MediaPlayer/MediaPlayer.tsx`                    | U17        |
| U20  | Play button of list pages and album pages             | `utils/pagePlayControl.ts`, `contexts/PagePlayContext.tsx`, `components/organisms/PagePlayButton/` | U17        |
| U19  | Documents of phase 3                                  | `CONCEPTS.md`                                                                                      | U20        |

Each test file sits next to its source file. A test of server code or of the package has the name `*.node.test.ts`. Each other test has the name `*.test.ts` or `*.test.tsx` and runs in the browser project.

### Phase 1: Pages

### U1. Measure Podcast Index on the real lists

- **Goal:** Record what Podcast Index answers for the entries of the 21 real lists, before any lookup code exists.
- **Requirements:** R4, R6, and the second Success Criterion. Gate of KTD5, KTD6, and KTD7.
- **Dependencies:** None.
- **Files:** `scripts/measureListEntries.ts` (new), `docs/research/podcast-index-list-entry-measure.md` (new).
- **Approach:**
  1. The script reads each list feed of the `docs` folder of `ChadFarrow/chadf-musicl-playlists` through raw GitHub, and `https://stats.podcastindex.org/v4vmusic.rss`. It takes the pairs with feedsmith.
  2. The script signs its own requests with `fetch` and `node:crypto`. It sends the user agent of the site: `pod.monster/` and the version of `package.json`. It makes at most 4 calls at one time.
  3. It sends one batch call for each 25 different feed guids, and one `episodes/byguid` call with `podcastguid` for each different pair. For 20 pairs it also sends the call with `feedid`, to compare the two answers.
  4. It asks `podcasts/byfeedurl` for the Wavlake album and for one list feed, and it records the `medium` of each answer. It asks `episodes/byfeedid` for the Wavlake album, and it records the `season` and the `episode` of each song next to the track numbers of the RSS feed.
  5. The document records these facts:
     - for each list and in total: the entries, the different pairs, the feeds that the index does not know, the dead feeds, and the items that the index does not know
     - the exact answer for an unknown feed guid and for an unknown item guid: the HTTP status, the `status` field, and the shape
     - whether a batch of 25 works
     - the `Cache-Control` header of a real answer
     - the share of found episodes with an `enclosureUrl`, a `duration`, and an `image` or a `feedImage`
     - the median and the 95th percentile of the time of each kind of call
     - the count of feed guids with more than one row in a feed answer, and for 5 of them, the `feedId` of the episode that the `podcastguid` call gives
     - the count of answers with the status 429, and each rate-limit header of an answer
  6. The document states these results, and the run records each one in its decision:
     - the choice between `podcastguid` and `feedid` (KTD5)
     - the exact answer that means "the index does not know this guid", for a feed guid and for an item guid (KTD5)
     - the path of an album: the index path when the numbers of the index agree with the feed, else the RSS path (KTD11)
     - each change to KTD7
- **Execution note:** This unit is a measurement. The script stays in the repo, so the owner can run it again. The script prints no key, and the document holds counts and no key.
- **Test scenarios:** Test expectation: none -- the unit adds a measurement script and no behavior of the app.
- **Verification:** The document holds each fact of step 5. Neither stop condition of U1 in the Goal Capsule is true.

### U2. Feed data: medium kind and list pairs

- **Goal:** Each feed result carries its medium kind, and the result of a list feed carries its pairs.
- **Requirements:** R1, R2, R3, R7. KTD1, KTD2, KTD3.
- **Dependencies:** U1 confirms the `medium` field of the index answer.
- **Files:**
  - `types/PodcastFeed.ts`, `types/ListEntry.ts` (new)
  - `utils/mediumKind.ts` (new), `utils/mediumKind.test.ts` (new)
  - `utils/server/listEntries.ts` (new), `utils/server/listEntries.node.test.ts` (new)
  - `utils/server/parseRssFeed.ts`, `utils/server/parseRssFeed.node.test.ts`
  - `utils/server/mapPodcastIndexFeed.ts`, `utils/server/mapPodcastIndexFeed.node.test.ts`
  - `utils/server/loadFeed.ts`, `utils/server/loadFeed.node.test.ts`
  - `declarations/PodcastDxClient.d.ts`
- **Approach:**
  1. `utils/mediumKind.ts` holds the rule of R1 and the check for a `musicL` medium. Port both from `feedMedium.ts` of the app.
  2. `types/ListEntry.ts` holds the pair type. `PodcastFeed` and `PodcastEpisode` get the fields of KTD1.
  3. `utils/server/listEntries.ts` gives the pairs of KTD2 and the revision of KTD3. A list past the limit of R3 reports the event `list_entries_truncated` with `captureMessage`, as each other server event does. The event holds the two counts and no URL.
  4. `parseRssFeed` reads `channel.podcast.medium` and returns the pairs with the feed.
  5. `declarations/PodcastDxClient.d.ts` adds the optional `medium` to the upstream feed type, and `mapPodcastIndexFeed` reads it.
  6. `loadShow` follows KTD3. Its found result gets `list` exactly when the kind is `list`. The path of a Private feed does not change.
  7. Both loaders fill `feedMediumKind` and `feedAuthor` of each episode.
- **Patterns to follow:** The `itunesType` guard in `mapPodcastIndexFeed.ts`. The fetch stubs and the log checks of `utils/server/loadFeed.node.test.ts`.
- **Test scenarios:**
  - Medium rule: `musicL`, `MUSICL`, `podcastL` with spaces around it, `publisherL`, `mixed`, and `mixedL` give `list`.
  - Medium rule: `music` and `Music` give `music`.
  - Medium rule: `podcast`, `publisher`, `L`, `musical`, an empty text, and no medium give `standard`.
  - Pairs: three remote items, where one has no `itemGuid` and one repeats the first, give three pairs in document order.
  - Pairs: an item whose `feedGuid` is not a UUID gives an empty pair at its position.
  - Pairs: an item whose `itemGuid` has 513 characters gives an empty pair.
  - Pairs: 5,001 items give 5,000 pairs and one `list_entries_truncated` event that holds the two counts and no URL.
  - Revision: two equal lists give one revision. A change of the order gives another revision. A change of only a `feedUrl` or a `title` attribute gives the same revision.
  - RSS parse: a `musicL` feed with remote items in `<channel>` and in a `podcast:podroll` gives only the pairs of `<channel>`.
  - Index map: `medium` of `music` gives `music`. No `medium` and a `null` medium give `standard`.
  - Show loader: the index gives `musicL`. The loader sends no `episodes/byfeedid` request, reads the RSS feed, and returns `list`.
  - Show loader: the index does not know the feed, and the RSS feed is a `podcastL` feed. The result has the kind `list` and `list`.
  - Show loader: the index gives `podcast` and zero episodes, and the RSS feed gives `musicL`. The result has the kind `list`.
  - Show loader: a list feed with a Private URL sends no request to Podcast Index and returns `list`.
  - Show loader: a standard show has the kind `standard` and no `list`.
  - Both loaders: each episode holds `feedMediumKind` and `feedAuthor`, from the index path and from the RSS path.
- **Verification:** The node tests pass. `npm run typecheck` passes with the new fields in each fixture.

### U3. Podcast Index package: lookups by feed guid

- **Goal:** The package can ask for feeds by a batch of feed guids, and for one episode by a feed guid and an item guid.
- **Requirements:** R4. KTD5.
- **Dependencies:** U1 gives the parameter of the episode call.
- **Files:**
  - `packages/podcast-index/podcastsBatchByGuid.ts` (new), `packages/podcast-index/podcastsBatchByGuid.node.test.ts` (new)
  - `packages/podcast-index/episodeByFeedGuid.ts` (new), `packages/podcast-index/episodeByFeedGuid.node.test.ts` (new)
  - `packages/podcast-index/constants.ts`, `packages/podcast-index/index.ts`
  - `utils/server/podcastIndex.ts`, `declarations/PodcastDxClient.d.ts`
- **Approach:**
  1. `podcastsBatchByGuid` sends a signed POST with a JSON array of guids as its body.
  2. `episodeByFeedGuid` sets `guid` and the parameter that U1 chose. It does not set `fulltext`, because a row needs no description.
  3. `PodcastIndexEndpoint` gets `podcasts/batch/byguid`.
  4. The declaration file gives the row type of the batch answer its `podcastGuid` and `medium`.
- **Patterns to follow:** `packages/podcast-index/podcastsByFeedUrl.ts` for a wrapper, and `packages/podcast-index/episodeByGuid.node.test.ts` for its test.
- **Test scenarios:**
  - Batch: the request is a POST to `podcasts/batch/byguid` with the auth headers, a JSON content type, and a body that is the array of guids.
  - Episode: the request is a GET to `episodes/byguid` with `guid` and the feed parameter, and with no `fulltext`.
  - Episode: an item guid with `&`, `#`, a space, and a full URL arrives encoded and equal after a decode.
  - Both: a status that is not OK throws the `NetworkError` of the package, which holds the path and the status only.
  - Both: the body of the answer passes through with no change.
- **Verification:** The package tests pass, and `npm run typecheck` builds the project reference.

### U4. Entry resolver

- **Goal:** One server function turns at most 25 pairs into 25 entry answers, inside the limits.
- **Requirements:** R4, R5, R6, R7, R21, R22, R23, R24, R25. KTD5, KTD6, KTD7, KTD8.
- **Dependencies:** U2, U3.
- **Files:** `utils/server/resolveListEntries.ts` (new), `utils/server/resolveListEntries.node.test.ts` (new), `types/ListEntry.ts`, `declarations/ProcessEnv.d.ts`.
- **Approach:**
  1. `types/ListEntry.ts` gets the answer types: an entry answer for each state, the show of an entry, and the episode of an entry. The episode of an entry is a `Pick` of `PodcastEpisode` with the fields that a row and the start function read.
  2. The function follows the state table of KTD5.
  3. The show of an entry comes from `mapPodcastIndexFeed` with the normalized `url` of the row. The episode comes from `mapPodcastIndexEpisode`.
  4. The episode call runs inside the cache of KTD6 and the slots of KTD7.
  5. With `DISABLE_LIST_ENTRY_LOOKUP` set to `true`, or with no credentials, each answer is `retry`.
  6. A failed call logs through `logPodcastIndexFailure`, one time for each endpoint in one call of the function.
- **Patterns to follow:** `fetchPodcastIndexEpisode` in `utils/server/loadFeed.ts` for the identity check and the failure path.
- **Test scenarios:**
  - Covers AE1. Five pairs, where the index does not know the feed of pair 2 and pair 4 has no `itemGuid`, give `episode`, `unavailable`, `episode`, `show`, `episode`.
  - A dead feed gives `unavailable`. Two live feeds for one guid give `unavailable`.
  - An empty pair gives `unavailable` and adds no guid to an index call.
  - The feed call answers 500. Each entry is `retry`, and one `podcast_index_unavailable` event names the endpoint.
  - One episode call passes its time limit. That entry is `retry`, and each other entry keeps its answer.
  - The index does not know an item. The entry is `unavailable`, and the next call asks the index again.
  - The index knows an episode. The next call for the same pair sends no episode request.
  - A failed episode call is not in the cache: the next call asks the index again.
  - The key parts of the cache call hold the UTC date and no guid, and the cached function gets no argument.
  - A pair that the cache holds from the UTC day before sends a new episode request.
  - The error that the cached function throws holds no guid and no URL.
  - A feed guid with one dead row and one live row gives the live row.
  - The episode answer names another feed than the live row. The lookup sends one request with `feedid`, and uses that answer.
  - The `url` of a row has an upper-case host. The feed URL of the entry is the same as the feed URL in the address of its show page.
  - The answer that U1 names for an unknown item guid gives `unavailable` and no event.
  - Covers AE2. With a slow index and fake timers, each entry with no answer at 8 seconds is `retry`, and none is `unavailable`.
  - 25 entries hold at most 8 episode calls in flight at one time.
  - Two calls of the function at one time hold at most 16 episode calls in flight.
  - The off switch gives `retry` for each pair and sends no request.
  - No credentials give `retry` for each pair and one `podcast_index_auth_failed` event.
  - One pair two times in one page sends one episode request and gives two answers.
  - The show of an entry holds the feed URL, the title, the image, the author, and the medium kind of the feed row.
  - Covers AE4. The episode request holds only the two guids as parameters, and the body of the feed call holds only guids.
  - No event of a test in this file holds a guid, a URL, or a title.
- **Verification:** The node tests pass with `next/cache` replaced by a test double that keeps values in a `Map`.

### U5. Entry route and fetcher

- **Goal:** The browser can ask for one page of entry answers.
- **Requirements:** R9, R21, R22, R24. KTD4, KTD7.
- **Dependencies:** U4.
- **Files:** `app/api/podcasts/list-entries/route.ts` (new), `app/api/podcasts/list-entries/route.node.test.ts` (new), `rest/fetchListEntries.ts` (new), `rest/fetchListEntries.test.ts` (new).
- **Approach:**
  1. The route reads a JSON body with `entries`: 1 to 25 objects, each with an optional `feedGuid` and an optional `itemGuid` that are strings.
  2. A body of any other shape gets the error answer of the proxy routes, with the code `invalid_body` and the status 400.
  3. The route applies the malformed rule of KTD2 to each pair, with the function of U2. A malformed pair becomes an empty pair, so it answers `unavailable` and adds no guid to an index call or to a cache key.
  4. A good body gets `{ entries }` from the resolver, with `Cache-Control: private, no-store`.
  5. The fetcher sends the POST through `utils/request.ts` and holds the limit of 2 requests of KTD7.
- **Patterns to follow:** `app/api/podcasts/chapters/route.ts` for the error answer and the naming comment, and `rest/fetchPodcastEpisodeChapters.ts` for the fetcher.
- **Test scenarios:**
  - A body with three pairs gets 200 and three answers in the same order.
  - A body with 26 pairs, a body that is not JSON, and a body with no array each get 400 and `invalid_body`.
  - A pair with more fields than the two guids gets an answer, and the route ignores the other fields.
  - A pair with a `feedGuid` that is not a UUID, and a pair with an `itemGuid` of 513 characters, each answer `unavailable`. The resolver gets an empty pair for each.
  - Each answer of the route has `Cache-Control: private, no-store`.
  - Fetcher: with two requests in flight, a third request starts only after one of them ends.
- **Verification:** The route tests and the fetcher test pass.

### U6. List page

- **Goal:** A list feed opens as a list page that shows each entry in its state.
- **Requirements:** R8 to R16. KTD9, KTD10. Covers F1.
- **Dependencies:** U2, U5.
- **Files:**
  - `app/feeds/[feedUrlBase64]/page.tsx`, `app/feeds/[feedUrlBase64]/page.test.tsx`
  - `components/organisms/ListEntryList/ListEntryList.tsx` (new), `components/organisms/ListEntryList/ListEntryList.test.tsx` (new)
  - `components/molecules/EpisodeRow/EpisodeRow.tsx` (new), `components/molecules/EpisodeRow/EpisodeRow.test.tsx` (new)
  - `components/molecules/EpisodeList.tsx`, `components/molecules/EpisodeList.test.tsx`
  - `hooks/useListEntryPage.ts` (new), `hooks/useListEntryPage.test.tsx` (new)
  - `utils/listEntrySourceLine.ts` (new), `utils/listEntrySourceLine.test.ts` (new)
  - `utils/playRow.ts` (new), `utils/playRow.test.ts` (new)
- **Approach:**
  1. Move the row of `EpisodeList` into `EpisodeRow`, with no change of the look.
  2. `ListEntryList` is a client component. It gets the pairs, the revision, and `isMusicList`. It renders one block for each 25 positions, and each block calls `useListEntryPage`.
  3. A block shows placeholder rows until its page answers. Each row has the height and the `content-visibility` of KTD10. A placeholder row is hidden from a screen reader, and its block has `aria-busy` until its page answers.
  4. An episode entry shows the line of R10 from `utils/listEntrySourceLine.ts`. `utils/playRow.ts` holds the track rule of R11. Port both from the app.
  5. A show entry is a link to the show page. An unavailable row has no control. A retry row is a button, and it is disabled while a request of its page runs (KTD9).
  6. The hook and the retry rows follow KTD9. The words come from the table under Words.
  7. The page shows `ListEntryList` when the kind is `list`. Each episode row is a link to the episode page (R16).
- **Patterns to follow:** `components/atoms/IconButton/IconButton.test.tsx` for a component test. `docs/solutions/best-practices/vitest-browser-screenshot-test-pitfalls.md` for the screenshots.
- **Test scenarios:**
  - Covers F1 and AE1. A list of five pairs shows three episode rows, a dimmed row at position 2 with no link and no button, and a show row that links to the show page.
  - Before the answer, the list shows one placeholder row for each pair.
  - A block below the viewport sends no request. After a scroll to it, and 300 ms, it sends one request.
  - Source line: an author and a show title give "Author · Title". An author that equals the show title in another case gives the title alone. No author gives the title alone.
  - An entry whose source show is `music` has no date and no progress. The same holds for each entry of a `musicL` list. An entry of a `podcastL` list shows its date and its progress.
  - Covers AE2. An answer with `retry` entries shows retry rows and no unavailable row for them. The page asks again after 5 seconds and after 15 more seconds, and then stops. A press on a retry row sends one request.
  - While the request of a retry row runs, each retry row of that page is disabled, and a second press sends no request.
  - A window focus after 60 seconds sends no request.
  - A placeholder row is not in the accessibility tree, and its block has `aria-busy` until its page answers.
  - A list with zero pairs shows the empty text. A list where each entry is `unavailable` shows its rows.
  - A new revision gives new query keys, and the rows follow the new list.
  - The unavailable row takes no keyboard focus. The retry row is a button with a name.
  - `EpisodeList` of a standard show passes its present reference images.
  - New reference images: `listEntryList-states.png` with each state, `listEntryList-empty.png`, `episodeRow-track.png`, and the `-dark` form of each.
- **Verification:** The tests pass. On the Vercel preview, the largest real list opens and scrolls to its end.

### U7. Album page and album words

- **Goal:** An album shows each song in Track order, with album words on the album page, the song page, and the player.
- **Requirements:** R17, R18, R19. KTD11, KTD12, KTD16.
- **Dependencies:** U2.
- **Files:**
  - `utils/albumTrackOrder.ts` (new), `utils/albumTrackOrder.test.ts` (new)
  - `utils/mediumWords.ts` (new), `utils/mediumWords.test.ts` (new)
  - `utils/server/loadFeed.ts`, `utils/server/loadFeed.node.test.ts`
  - `app/feeds/[feedUrlBase64]/page.tsx`, `app/feeds/[feedUrlBase64]/page.test.tsx`
  - `components/molecules/EpisodeList.tsx`, `components/molecules/EpisodeList.test.tsx`
  - `app/feeds/[feedUrlBase64]/episodes/[guidBase64]/EpisodePage.tsx`, `app/feeds/[feedUrlBase64]/episodes/[guidBase64]/EpisodePage.test.tsx`
  - `components/organisms/EpisodePlayButton/EpisodePlayButton.tsx`, `components/organisms/EpisodePlayButton/EpisodePlayButton.test.tsx`
  - `components/organisms/MediaPlayer/MediaPlayer.tsx`, `components/organisms/MediaPlayer/MediaPlayer.test.tsx`
  - `contexts/MediaContext.tsx`, `contexts/MediaContext.test.tsx`
  - `contexts/SettingsContext/SettingsContext.tsx`, `contexts/SettingsContext/SettingsContext.test.tsx`
  - `hooks/usePlayEpisodeAt.ts`, `hooks/usePlayEpisodeAt.test.tsx`
- **Approach:**
  1. `utils/albumTrackOrder.ts` sorts by R17. Port the compare of `compareEpisodesBySeasonEpisode.ts` of the app, oldest first.
  2. The show loader follows KTD11 for a feed of the kind `music`, on both paths.
  3. The page of an album does not use the sort of a serial show. `EpisodeList` gets the kind: an album has no heading over its rows, no trailer control, and track rows.
  4. `utils/mediumWords.ts` holds the table under Words. The song page shows "Track 3" and no season.
  5. The start hook gives `feedMediumKind` to the context, and the context saves it (KTD16). The player and the Play button read their labels from the words module.
- **Test scenarios:**
  - Covers AE3. Songs with the track numbers 3, 5, 6, 7, 11, 12, 2, 4, 8, 9, 10, 1 sort to 1 to 12.
  - Two discs sort by disc, then by track. A song with no track number comes after the numbered songs of its disc, by publish date.
  - A song with no disc number comes after each numbered disc. Two songs with equal keys keep their order.
  - Loader: an album from the index asks for 1,000 episodes. A standard show asks for 100, as now.
  - Loader: an album of 150 items on the RSS path gives 150 songs in Track order. A standard show gives its newest 100, as now.
  - `EpisodeList` of an album shows no heading, no "Include trailers", a song of the type `trailer`, and no date and no progress in a row.
  - `EpisodeList` of a standard show passes its present reference images.
  - The song page shows "Track 3" and no "Season". The episode page of a standard show does not change.
  - The Play button and the player read "Play song" for a music episode and "Play podcast" for each other episode.
  - The context saves `mediumKind` and restores it. A saved record with no `mediumKind` gives `standard` words.
  - The upgrade tests of `SettingsContext.test.tsx` pass with no change, and `SETTINGS_VERSION` is 7.
  - New reference images: `episodeList-album.png` and `episodeList-album-dark.png`.
- **Verification:** The tests pass. On the Vercel preview, the Wavlake album shows its 12 songs in the order 1 to 12.

### U8. Share preview and documents of phase 1

- **Goal:** Phase 1 has its proof of the share preview and its documents.
- **Requirements:** R20, R51. KTD13, KTD25.
- **Dependencies:** U6, U7.
- **Files:** `app/feeds/[feedUrlBase64]/page.test.tsx`, `CONCEPTS.md`, `README.md`, `docs/research/podcast-index-list-entry-measure.md`.
- **Approach:**
  1. Add the metadata cases to the page test.
  2. In `CONCEPTS.md`, the entry "Private feed" states that the site sends the guids of the entries of a Private list feed to Podcast Index, and never its URL. Check each entry under "Lists and music" against the code of phase 1.
  3. `README.md` names `DISABLE_LIST_ENTRY_LOOKUP` next to the keys.
  4. The pull request body holds the totals of the measure, the payload size of the largest real list, each new reference image, and the words of phase 1 for the approval of the owner.
- **Test scenarios:**
  - The metadata of a list feed holds its title, its description, and its cover.
  - The metadata of an album holds its title, its description, and its cover.
  - The metadata of a list feed with a Private URL holds no URL tag and asks for no index, as each Private feed does now.
- **Verification:** The tests pass. On the Vercel preview, a share of a list page shows its title and its cover in a message app.

### Phase 2: Play-through for an album

### U9. Device check page

- **Status:** Dropped on 2026-12-03. The three phases ship in one pull request, so the device rows run on the real player of that pull request (U15). Steps 7 and 8 below still give the required rows and the result of each case.
- **Goal:** The owner can check on a real device that one audio element starts the next file at `ended` with no touch.
- **Requirements:** R32, R33. Gate of KTD14, KTD17, KTD18, KTD19.
- **Dependencies:** Phase 1 is merged. The page uses the album loader of U7.
- **Files:**
  - `app/dev/advance-check/page.tsx` (new), `app/dev/advance-check/page.test.tsx` (new)
  - `app/dev/advance-check/AdvanceCheck.tsx` (new)
  - `docs/research/locked-phone-advance-check.md` (new)
- **Approach:**
  1. The page answers "not found" when `VERCEL_ENV` is `production`. Its metadata asks for no index.
  2. The page loads the Wavlake album of Sources / Research through `loadShow`, and gives its first 4 songs to the client component.
  3. The client component holds one `<audio>` element, a Start button, and three choices:
     - the change of source: React state inside `flushSync` and then `play()`, which is the way of KTD14, or `element.src` and then `play()`
     - the next URL: known after a `fetch` that runs when the song starts, which is the way of KTD17, or known after a `fetch` in the `ended` handler. Each `fetch` asks the address of the check page with no cache, so it is a real request.
     - the length: each full song, or a jump to 10 seconds before the end at the start of each song
  4. The component sets the Media Session metadata and handlers of KTD19, so the lock screen shows Next and Previous.
  5. For each change of song, the component writes one log line on the page: the time of `ended`, the result of `play()` with the name of an error, and the time of the first `timeupdate` with a moved `currentTime`. A button copies the log.
  6. The document holds the steps of the check and one table. Each row has the device, the OS version, the browser version, the date, the choices, the result, and the log line of a fail.
  7. The required rows are below. A row passes when all 4 songs play with no touch, with the next URL known when the song starts, and with one of the two ways of the change of source. The document records the way that passed.
     - a Mac with Chrome, with the tab in the background
     - a Mac with Safari, with the tab in the background
     - an iPhone with Safari and a locked screen, on Wi-Fi
     - an iPhone with Safari and a locked screen, on cellular data
     - an iPhone with Safari, a locked screen, and one press of Next on the lock screen
     - an iPhone with Safari, with another app in the foreground
     - an Android phone with Chrome and the screen off
  8. The document states the result of each case:
     - Each required row passes with the `flushSync` way. Then KTD14 holds as written.
     - A required row passes only with the `element.src` way. Then one owner sets the source: `Media` gives its `<audio>` no `src` prop, and only the start function of U10 sets `element.src`. The start function sets `element.src`, calls `play()`, and then commits the state. For a closed player, and after a reload, the code sets `element.src` one time after the element mounts. The run of U10 records that change in KTD14.
     - A `src` prop and `element.src` together make the browser load the file two times, and the first `play()` rejects. Thus the second result needs one owner of the source.
     - A required row passes with no way. Then phase 2 stops, and the owner decides with the result.
     - Only the `fetch` in the `ended` handler fails. That result is expected, and KTD17 holds.
- **Execution note:** This unit is one run and one pull request. The run cannot do a device row, so it leaves each row open. The owner opens the page on the Vercel preview of the pull request, does the rows, and writes the results into the document.
- **Test scenarios:**
  - With `VERCEL_ENV` of `production`, the page answers "not found" and loads no feed.
  - With `VERCEL_ENV` of `preview`, the page shows the Start button and the titles of 4 songs.
  - With the choices of KTD14 and KTD17 and a stub of `play()`, an `ended` event calls `play()` before the handler returns.
- **Verification:** The tests pass. The owner fills in each required row of the document.

### U10. Player: one audio element and one start function

- **Goal:** Each episode starts in the audio element that the visitor started, in the task of its trigger. A visitor sees no change.
- **Requirements:** R32, R41. KTD14.
- **Dependencies:** Phase 1. The device rows of U15 check this unit on the real player.
- **Files:**
  - `components/molecules/Media/Media.tsx`, `components/molecules/Media/Media.test.tsx`
  - `components/organisms/MediaPlayer/MediaPlayer.tsx`, `components/organisms/MediaPlayer/MediaPlayer.test.tsx`
  - `contexts/MediaContext.tsx`, `contexts/MediaContext.test.tsx`
  - `hooks/usePlayEpisodeAt.ts`, `hooks/usePlayEpisodeAt.test.tsx`
  - `utils/episodeStartTime.ts` (new), `utils/episodeStartTime.test.ts` (new)
- **Approach:**
  1. `MediaContext` gets `startEpisode`. It takes the episode fields that `usePlayEpisodeAt` takes now, and an optional start time. `usePlayEpisodeAt` keeps its signature and calls it.
  2. `startEpisode` sets each field of the new episode inside one `flushSync`. Then it calls `play()` on the media element, with no `await` before that call. For a closed player, the `flushSync` mounts the element, so the first start also runs in the task of the tap.
  3. `utils/episodeStartTime.ts` holds the rule of the start time as a pure function. In this unit, the rule is the present rule: the given start time, else the saved position, else 0.
  4. The `<audio>` of `Media` has no `key`. `Media` sets `defaultPlaybackRate` together with `playbackRate`, because a load resets the rate to the default rate.
  5. The context gets the flag `isStartInFlight`. `startEpisode` sets it. The first `playing` event of the new source, an `error` event, and a rejected `play()` clear it.
  6. While the flag is set, an `abort` event does not pause the player, and a `timeupdate` event does not change `mediaPlayerCurrentTime`. Without that guard, the 0 that an emptied element reports saves as the position of the new episode.
  7. `Media` sets the start time of the element at `loadedmetadata` and at `loadeddata`, as now. Its `startTime` is the `currentTime` of the context, which only a start or a seek changes.
  8. A `play()` that rejects with `AbortError` means that a newer start replaced it. It sets no error state.
  9. A change of episode flushes the pending write of the position of the last episode, as now.
  10. The `<video>` keeps its `key` (KTD14).
  11. When a required device row of U15 fails, step 2 and step 4 follow the second result of U9 step 8, and the change goes into KTD14.
- **Execution note:** Add the tests of the present behavior first, and make them pass before any change: a start at the saved position, a start at a given time, a seek in the same episode, a retry after an error, and the save of the position at a change of episode.
- **Patterns to follow:** `hooks/usePlayEpisodeAt.test.tsx` and `contexts/MediaContext.test.tsx` for the stubs of the media element.
- **Test scenarios:**
  - Episode B starts while episode A plays. The `<audio>` node is the same DOM node, and its `src` is the file of B.
  - `play()` has a call before the start function returns its promise, for an open player and for a closed player.
  - Episode B has a saved position of 120 seconds. After `loadedmetadata`, the element is at 120, and the saved position of B is never 0.
  - The saved position of episode A after the change is the position of A at the change, not 0.
  - An `abort` event at the change of source does not pause the player. An `abort` event with no start in flight pauses it, as now.
  - A second start comes before the first one plays, and the first `play()` rejects with `AbortError`. The player shows no error, and the second episode plays.
  - After an error, a press on Play calls `load()` and `play()`, as now.
  - With a saved rate of 1.5, the element has the rate 1.5 after the change of source.
  - A video episode starts after an audio episode. A `<video>` element exists, and `play()` has a call on it.
  - The episode in the player gets a start with a new start time. The element seeks, and its source does not load again.
  - Before the hydration ends, a start does nothing, as now.
  - `isStartInFlight` is true from the start to the first `playing` event, and false after an `error` event.
  - The present reference images of the player pass.
- **Verification:** The tests pass. The owner does these manual rows on an iPhone, on the Vercel preview: a first start, a change of episode, a share link with a start time, a reload and a resume, and a retry after a load error.

### U11. Feed route: the source of a Play order

- **Goal:** The player can read the songs of an album from any page.
- **Requirements:** R26, R31, R36. KTD21.
- **Dependencies:** U7.
- **Files:**
  - `app/api/podcasts/feed/route.ts` (new), `app/api/podcasts/feed/route.node.test.ts` (new)
  - `rest/fetchPlayOrderSource.ts` (new), `rest/fetchPlayOrderSource.test.ts` (new)
  - `types/PlayOrderSource.ts` (new)
- **Approach:**
  1. The route reads the feed URL from the `url` parameter and answers through `loadShow`.
  2. An album gets `{ kind: 'album', tracks }`. The tracks are in Track order, and each track is a `Pick` of `PodcastEpisode` with the fields that `startEpisode` reads.
  3. Each other feed gets `{ kind: 'none' }` in this phase. U17 adds the answer for a list feed.
  4. The error answers and the cache headers are those of the chapters route: the shared header for a public URL, and `private, no-store` for a Private URL.
- **Patterns to follow:** `app/api/podcasts/chapters/route.ts` and `app/api/podcasts/proxyResponse.ts`.
- **Test scenarios:**
  - An album gets its tracks in Track order, and each track holds only the fields of the type.
  - A standard show gets `{ kind: 'none' }` and no episodes.
  - No `url` parameter gets 400.
  - A feed that does not exist gets 404. A URL that the Feed guard refuses also gets 404, because `loadShow` gives `not_found` for both.
  - A feed read that fails with a timeout gets the error answer with the code `timeout`.
  - A public URL gets the shared cache header. A Private URL gets `private, no-store`, and the route sends no request to Podcast Index.
  - An event of the route holds no feed URL.
- **Verification:** The route tests pass.

### U12. Play order: rules, state, and saved order of an album

- **Goal:** The player holds a Play order, and a start changes it by the start rule.
- **Requirements:** R26, R28, R29, R36, R40. KTD15.
- **Dependencies:** U10.
- **Files:**
  - `types/PlayOrder.ts` (new)
  - `utils/playOrder.ts` (new), `utils/playOrder.test.ts` (new)
  - `contexts/MediaContext.tsx`, `contexts/MediaContext.test.tsx`
  - `contexts/SettingsContext/SettingsContext.tsx`, `contexts/SettingsContext/SettingsContext.test.tsx`
- **Approach:**
  1. `types/PlayOrder.ts` holds the type of a Play order. In this phase, it has one form: an album order with the feed URL of the album. U17 adds the list form.
  2. `utils/playOrder.ts` ports the rules of an album order from `src/utils/playOrder.ts` of the app: the start rule for a music episode and for each other episode, the step to the next and to the previous song, the restart limit of 3 seconds for Previous, and the transport pair.
  3. `startEpisode` sets the new order in the same `flushSync` as the episode.
  4. `mediaPlayerSettings` gets the optional `playOrder`. The hydration checks its shape with a runtime guard, and a value of another shape gives no order.
  5. After the hydration, a music episode with no saved order gets the album order (R36).
- **Test scenarios:**
  - Start rule: a music episode that is not in the player gets the album order of its feed.
  - Start rule: a start of the episode in the player keeps the order, for a resume and for a seek.
  - Start rule: a standard episode ends an album order.
  - Next step: the album order at song 3 of 12 gives song 4, and at song 12 it gives nothing.
  - Previous step: a position above 3 seconds gives a restart. A position of 2 seconds gives the song before. At the first song, it gives a restart.
  - The transport pair is the track pair for a music episode, and the skip pair for each other episode.
  - The saved order survives a reload: the context holds the same order after a new hydration.
  - A saved `playOrder` of a wrong shape gives no order and no error.
  - A saved record of a music episode with no `playOrder` gives the album order.
  - `SETTINGS_VERSION` is 7, and the upgrade tests pass with no change.
- **Verification:** The tests pass.

### U13. The advance

- **Goal:** At the end of a song, the next song of the album starts with no touch.
- **Requirements:** R30 to R35. KTD17, KTD18. Covers F2.
- **Dependencies:** U11, U12.
- **Files:**
  - `hooks/usePlayOrderAdvance.ts` (new), `hooks/usePlayOrderAdvance.test.tsx` (new)
  - `utils/findNextPlayOrderMember.ts` (new), `utils/findNextPlayOrderMember.test.ts` (new)
  - `contexts/MediaContext.tsx`, `contexts/MediaContext.test.tsx`
  - `components/organisms/MediaPlayer/MediaPlayer.tsx`, `components/organisms/MediaPlayer/MediaPlayer.test.tsx`
- **Approach:**
  1. `MediaProvider` calls `usePlayOrderAdvance`. The hook holds the prepare step, the advance, and the give-up.
  2. Prepare step: when the episode in the player or the order changes, the hook reads the source of the order through a query, and finds the next member with a playable file. It keeps that member in a ref.
  3. At `ended`, the handler first starts the write of the end position of the member to the saved episode data. R31 orders the save before the start, and the start of the write meets that order. The handler does not wait for the write, because a wait moves `play()` out of the task of `ended`.
  4. Then the handler calls `startEpisode` with the prepared member, in the same task. It marks the start as an advance, so the order stays and the player keeps its size.
  5. With no later playable member, the player pauses, as now, and the last member stays (R31).
  6. With no prepared member yet, the advance waits for the prepare step inside the give-up time.
  7. The give-up follows KTD18: the run id, the three kinds of failure, the limit of 3 members, and the clock compare at a timer and at `visibilitychange`.
  8. An advance from a video member ends Picture in Picture and full screen.
  9. The advance calls no function of the router. The player link reads the episode of the context, so it points to the new member (R35).
- **Patterns to follow:** `src/utils/findNextPlayOrderMember.ts` of the app for the scan.
- **Test scenarios:**
  - Covers F2 and AE3. An album of 12 songs starts at song 1. After each `ended` event, the source is the next song in Track order. After song 12, the player is paused and holds song 12.
  - Covers AE5. The page of song 3 is open, and song 3 ends. The context holds song 4, the router has no call, and the player links to the page of song 4.
  - With a prepared member, `fetch` has no call between the `ended` event and the call of `play()`, and `play()` has its call before the handler returns.
  - A song with no file is not a member: the advance starts the song after it.
  - The handler starts the save of the end position before it calls `play()`, and the saved position of the song that ended is its end position.
  - Covers AE6. `play()` rejects with `NotAllowedError`. The player is paused and holds the member that did not start, and the order stays. A press on Play starts that member, and the next `ended` event starts the member after it.
  - The next source fires `error`. The member after it starts. After 3 failed members, the player is paused, holds the third one, and shows its load failure text, as for one failed episode now.
  - `currentTime` does not move. At 20 seconds, the player is paused.
  - The timer does not fire, and a `visibilitychange` to visible comes 25 seconds after the end. The player is paused at once.
  - The source answers 5 seconds after the end. The next member starts. With an answer after 25 seconds, nothing starts.
  - The visitor starts another episode while an advance waits. The late answer starts nothing.
  - A standard episode ends. The player pauses, as now (R28).
  - A video member in Picture in Picture ends, and the next member has an audio file. Picture in Picture ends, and the member plays.
- **Verification:** The tests pass. On the Vercel preview, the Wavlake album plays from song 1 to song 12 in a visible tab.

### U14. Music mode: start rules and track controls

- **Goal:** A music episode starts at 0:00, plays at 1x, and has Next and Previous in the player and on the system media controls.
- **Requirements:** R37 to R42. KTD19, KTD20.
- **Dependencies:** U13.
- **Files:**
  - `utils/episodeStartTime.ts`, `utils/episodeStartTime.test.ts`
  - `contexts/MediaContext.tsx`, `contexts/MediaContext.test.tsx`
  - `components/organisms/MediaPlayer/MediaPlayer.tsx`, `components/organisms/MediaPlayer/MediaPlayer.test.tsx`
  - `utils/mediumWords.ts`, `utils/mediumWords.test.ts`
  - `contexts/SettingsContext/SettingsContext.tsx`, `contexts/SettingsContext/SettingsContext.test.tsx`
  - `hooks/usePlayEpisodeAt.ts`, `hooks/usePlayEpisodeAt.test.tsx`
- **Approach:**
  1. Start time: with no given start time, a music episode that is not in the player starts at 0. A given start time still wins, for example from a share link.
  2. Rate: `Media` gets the rate 1 while a music episode is in the player, else the saved rate. The player hides the speed control. The saved rate does not change.
  3. The context gets `next` and `previous`. Both use the steps of U12, the source query of U13, and `startEpisode`. Next uses the prepared member, so a press on a locked phone sends no request.
  4. For a music episode, the player shows Previous and Next in the place of "Rewind 15 seconds" and "Skip 30 seconds". The icons are `icons/previous2.svg` and `icons/next2.svg`.
  5. Both buttons are disabled while `isStartInFlight` is true, and each handler also returns at once (R41). Next is disabled when the order has no later position.
  6. The context holds `feedAuthor` of the episode, and `mediaPlayerSettings` saves it as an optional field, so the artist survives a reload.
  7. The Media Session follows KTD19, for the handlers and for the metadata.
- **Test scenarios:**
  - Covers AE7. Song A is at 1:30. Next starts song B at 0. Previous, 2 seconds later, starts song A at 0.
  - Previous at 10 seconds seeks the same song to 0, and the source does not load again.
  - A music episode with a saved position of 90 seconds, which is not in the player, starts at 0. With a given start time of 30, it starts at 30.
  - A pause and a Play of the music episode in the player continue at the paused position.
  - Covers AE8, for one member. With a saved rate of 1.5, a music episode plays at the rate 1 with no speed control. A standard episode then plays at 1.5 with the speed control, and the saved rate is still 1.5.
  - The player of a music episode shows "Previous song" and "Next song", and no skip button. The player of a standard episode shows the two skip buttons.
  - Next is disabled at the last song. Previous at the first song restarts it.
  - Each later song of the album has no file. A press on Next starts nothing, the song continues, and both buttons are on again.
  - While a start is in flight, both buttons are disabled, and a call of each handler starts nothing.
  - Media Session of a music episode: handlers for `previoustrack` and `nexttrack`, and `null` for `seekbackward` and `seekforward`. A standard episode has the reverse.
  - Media Session metadata of a music episode: the song title, the author as the artist, and the show title as the album. With no author, the artist is empty.
  - New reference images: `mediaPlayer-music.png` and `mediaPlayer-music-dark.png`.
- **Verification:** The tests pass.

### U15. Documents of phase 2

- **Goal:** Phase 2 has its documents and its device proof.
- **Requirements:** R51, and the third Success Criterion.
- **Dependencies:** U14.
- **Files:** `CONCEPTS.md`, `docs/research/locked-phone-advance-check.md` (new).
- **Approach:**
  1. In `CONCEPTS.md`, check the entries "Album", "Play order", and "Track controls" against the code of phase 2.
  2. The results document holds the steps of the check and one table for the real player, with the columns of U9 step 6. Its rows are the required rows of U9 step 7, done with the Wavlake album on pod.monster after the merge. Each row stays open for the owner.
  3. The document states the result of each case, as U9 step 8 states it for the real player.
  4. The pull request body holds the table, each new reference image, and the words of phase 2 for the approval of the owner.
- **Test scenarios:** Test expectation: none -- the unit changes documents.
- **Verification:** The full checks of the Verification Contract pass. The owner fills in the table after the merge.

### Phase 3: Play rows and the list order

### U16. Play rows

- **Goal:** A tap on a play row plays its episode, and the row shows the state of the player.
- **Requirements:** R43 to R49. KTD22.
- **Dependencies:** U14.
- **Files:**
  - `components/molecules/EpisodeRow/EpisodeRow.tsx`, `components/molecules/EpisodeRow/EpisodeRow.test.tsx`
  - `components/molecules/EpisodeList.tsx`, `components/molecules/EpisodeList.test.tsx`
  - `components/organisms/ListEntryList/ListEntryList.tsx`, `components/organisms/ListEntryList/ListEntryList.test.tsx`
  - `utils/playRow.ts`, `utils/playRow.test.ts`
  - `utils/mediumWords.ts`, `utils/mediumWords.test.ts`
  - `contexts/MediaContext.tsx`, `contexts/MediaContext.test.tsx`
  - `components/molecules/EpisodeProgress/EpisodeProgress.tsx`, `components/molecules/EpisodeProgress/EpisodeProgress.test.tsx`
- **Approach:**
  1. `utils/playRow.ts` gets the rule of R43: each episode entry of a list page and each song row of an album page is a play row. Each other episode row stays a link.
  2. `EpisodeRow` gets a play form by KTD22: a button with the artwork and the text, and an info link with a target of 44 px or more. The name of the link comes from the words module (R44).
  3. A tap calls `startEpisode` with the episode of the row. A tap on the row of the episode in the player calls `playPause` (R45).
  4. The row of the episode in the player shows a mark over its artwork: a pause mark, a play mark, or a load mark while `isStartInFlight` is true (R46).
  5. A row whose episode has no playable file is a link to the episode page (R47).
  6. While a start is in flight, the handler returns at once (R48). The button stays enabled, so it keeps the keyboard focus.
  7. The button has a name with the title, the artist, and the album. The play state is text for a screen reader (R49).
  8. The provider of `MediaContext` also gives the second context of KTD22. `EpisodeRow` and `EpisodeProgress` read the player only through that context.
- **Patterns to follow:** `src/utils/playRow.ts` of the app. `components/atoms/IconButton/IconButton.tsx` for a button with a label.
- **Test scenarios:**
  - A tap on a song row of an album page starts that song, and the address does not change.
  - A tap on an episode entry of a `podcastL` list page starts that episode.
  - An episode row of a standard show page is a link to the episode page, as now.
  - The info link of a track has the name "Go to Song", and its target is the page of the song. Each other play row has "Go to Episode".
  - The info link measures 44 px or more in each dimension.
  - A tap on the row of the episode in the player pauses it, and a second tap plays it. The source does not load again.
  - The row of the episode in the player shows the pause mark while it plays, the play mark while it is paused, and the load mark while its start is in flight. Each other row shows no mark.
  - A row with no playable file has no button, and it is a link to the episode page.
  - While a start is in flight, a tap on another row starts nothing.
  - While sound plays, a `timeupdate` event causes no render of a row.
  - Keyboard: Tab moves to the button and then to the info link. Enter and Space on the button play.
  - The name of the button holds the title, the artist, and the album, and the state text reads "Playing" or "Paused".
  - New reference images: `episodeRow-play.png`, `episodeRow-play-mark-pause.png`, `episodeRow-play-mark-play.png`, `episodeRow-play-mark-load.png`, and the `-dark` form of each.
- **Verification:** The tests pass.

### U17. List order

- **Goal:** A list plays from the row that the visitor taps to its last playable member.
- **Requirements:** R27, R29 to R36, R39, R45. KTD23. Covers F3.
- **Dependencies:** U16.
- **Files:**
  - `utils/playOrder.ts`, `utils/playOrder.test.ts`
  - `utils/findNextPlayOrderMember.ts`, `utils/findNextPlayOrderMember.test.ts`
  - `hooks/usePlayOrderAdvance.ts`, `hooks/usePlayOrderAdvance.test.tsx`
  - `contexts/MediaContext.tsx`, `contexts/MediaContext.test.tsx`
  - `app/api/podcasts/feed/route.ts`, `app/api/podcasts/feed/route.node.test.ts`
  - `types/PlayOrderSource.ts`, `rest/fetchPlayOrderSource.ts`
  - `types/PlayOrder.ts`
  - `contexts/SettingsContext/SettingsContext.tsx`, `contexts/SettingsContext/SettingsContext.test.tsx`
  - `components/organisms/ListEntryList/ListEntryList.tsx`, `components/organisms/ListEntryList/ListEntryList.test.tsx`
- **Approach:**
  1. `types/PlayOrder.ts` gets the list form of a Play order: the feed URL of the list, the position, the pair, the revision, and `isMusicList`. `utils/playOrder.ts` gets the list rules of the app: the start rule for a list position, the steps of a list order, and the move of R36. The guard of the saved order accepts the list form.
  2. A tap on a play row of a list page gives `startEpisode` the list position. The start rule then gives the list order (R27).
  3. The feed route answers `{ kind: 'list', entries, revision, isMusicList }` for a list feed. The list page puts the same data into the query of the source, so a start from the page sends no request for it.
  4. Prepare step for a list order: the scan reads each later position through the query of KTD9, one request at a time. It skips by R31: a show entry, an unavailable entry, and an episode with no playable file. It gives a page with a `retry` entry one more request, and then it skips that entry.
  5. Previous scans to the earlier positions with the same rules.
  6. An advance to a member that names the episode in the player starts that episode again at 0:00 (R30). The advance gives `startEpisode` a restart mark for that case.
  7. On the list page of the order, the mark and the toggle of R45 belong to the row at the position of the order. A tap on another row of the same episode moves the position, with no pause and no restart.
  8. The track controls and the start rules follow the kind of each member (R39, KTD16). The entry answer holds `feedMediumKind`.
  9. After a reload, the prepare step reads the list through the feed route. With a new revision, the order moves by R36: the nearest position with the same pair, else the album order for a music episode, else no order. Port the rule from `src/utils/playOrder.ts` of the app.
  10. When the read of the list fails, the saved order stays, and the advance ends by the give-up of KTD18.
- **Test scenarios:**
  - Covers F3. A tap on row 3 of a list starts its episode with the list order at position 3. At each `ended` event, the next playable member starts. After the last playable member, the player is paused.
  - The scan skips a show entry, an unavailable entry, and an episode with no file.
  - A `retry` entry gets one more request. With an episode answer, it plays. With a second `retry`, the scan skips it.
  - The scan sends one request at a time, and no request for a page that the query holds.
  - Positions 7 and 8 name the same episode. At the end of position 7, the episode starts again at 0:00, and the order is at position 8.
  - Covers AE9. Episode X is at positions 5 and 40, and plays from position 5. Only row 5 shows the mark. A tap on row 40 moves the mark with no pause and no restart, and the next advance starts position 41.
  - Covers AE8. In a `mixed` list with a saved rate of 1.5, a music member plays at 1x with the track controls. The podcast member after it plays at 1.5 with the skip buttons and the speed control.
  - A podcast member of a list resumes at its saved position. A music member starts at 0.
  - Next is disabled at the last position. Previous on a music member in a list starts the playable member before it.
  - Each later entry of the list is a show entry or an unavailable entry. A press on Next starts nothing, and the member continues.
  - An episode of a podcast in a `musicL` list has a track row, and it plays with the skip buttons, the speed control, and its saved position.
  - A saved list order of a wrong shape gives no order and no error.
  - Covers AE10. The saved order is at position 60, and the list gets 3 new entries at its top. After a reload, the order is at position 63, and the next advance starts position 64.
  - After a reload with the same revision, the order keeps its position.
  - The pair of the saved position is at two places in the new list. The order takes the nearest one.
  - The pair is gone from the new list. A music episode gets the album order, and a podcast episode gets no order.
  - The read of the list fails after a reload. The order stays, and at the end of the member the player pauses at the give-up.
  - Feed route: a list feed gets its pairs and its revision. A list feed with a Private URL sends no request to Podcast Index.
  - A start from a play row of a list page gives a list order to a music episode, not the album order.
- **Verification:** The tests pass. On the Vercel preview, the list of the manual check plays through 5 members in a visible tab.

### U18. Start rule at the end, and the list link

- **Goal:** A finished episode starts at 0:00, and the player links to the list of its order.
- **Requirements:** R48, R50. KTD24.
- **Dependencies:** U17.
- **Files:**
  - `utils/episodeStartTime.ts`, `utils/episodeStartTime.test.ts`
  - `hooks/usePlayEpisodeAt.test.tsx`
  - `components/organisms/MediaPlayer/MediaPlayer.tsx`, `components/organisms/MediaPlayer/MediaPlayer.test.tsx`
  - `utils/mediumWords.ts`, `utils/mediumWords.test.ts`
- **Approach:**
  1. The start time rule gets the case of KTD24. With no given start time, a saved position that is less than 1 second before the saved duration, or past it, gives 0.
  2. While a list order plays, the player shows a link to the list page, next to its link to the episode page and under the same size rule. The player hides the link on the list page of the order.
  3. The name of the link comes from the words module, by `isMusicList` of the order (R50).
- **Test scenarios:**
  - A saved position of 0.5 seconds before the saved duration starts at 0. A saved position of 2 seconds before it resumes.
  - A saved position past the saved duration starts at 0. A saved position with no saved duration resumes.
  - A given start time wins over the rule.
  - The Play button of the episode page starts a finished episode at 0.
  - An advance to a finished podcast member starts it at 0, and it plays.
  - With a list order of a `musicL` list, the large player shows the link "Go to Playlist" to the list page. A `podcastL` list gives "Go to List".
  - The player shows no list link on the list page of the order, with an album order, and with no order.
  - New reference images: `mediaPlayer-list-link.png` and `mediaPlayer-list-link-dark.png`.
- **Verification:** The tests pass.

### U20. Play button of list pages and album pages

- **Goal:** One Play button in the header of a list page and of an album page starts, pauses, and continues the rows of its page.
- **Requirements:** R52 to R56. KTD26, KTD27.
- **Dependencies:** U16, U17.
- **Files:**
  - `utils/pagePlayControl.ts` (new), `utils/pagePlayControl.test.ts` (new)
  - `contexts/PagePlayContext.tsx` (new)
  - `components/organisms/PagePlayButton/PagePlayButton.tsx` (new), `components/organisms/PagePlayButton/PagePlayButton.test.tsx` (new), `components/organisms/PagePlayButton/index.ts` (new)
  - `components/organisms/ListEntryList/ListEntryList.tsx`, `components/organisms/ListEntryList/ListEntryList.test.tsx`
  - `components/molecules/EpisodeList.tsx`, `components/molecules/EpisodeList.test.tsx`
  - `app/feeds/[feedUrlBase64]/page.tsx`, `app/feeds/[feedUrlBase64]/page.test.tsx`
  - `utils/mediumWords.ts`, `utils/mediumWords.test.ts`
- **Approach:**
  1. Port `src/utils/pagePlayControl.ts` of the app as one pure helper. Its input is the mark kind, the marked rows, the rows in page order with their `canPlay`, the start-in-flight flag, whether the page waits for its first rows, whether the list page waits for the row at the position of its Play order, and whether the start waits for the saved positions. While a list page waits for the row of its order and the player shows a mark, the button is disabled, so a press cannot move the order to the top (native `isOrderRowPending`). Its output is the state (`play`, `pause`, or `loading`), the disabled flag, and the target row.
  2. On the site, each start waits for the hydration of the settings, so the wait for the saved positions applies to each row, a song too.
  3. `ListEntryList` reads the answers of its blocks in page order. The page waits for its first rows until the first block answers. A later block that answers first does not give the target row.
  4. `EpisodeList` gives the control only for an album. A standard show gets no provider, so its page shows no button.
  5. Each list component renders its `header` prop inside `PagePlayContext` (KTD26). The show page passes its header part as that prop.
  6. `PagePlayButton` renders nothing with no provider. It has the look of KTD27. Its name is Play "X", Pause "X", or Loading, where X is the title of the show (Words).
- **Patterns to follow:** `src/utils/pagePlayControl.ts`, `src/contexts/PagePlayContext.tsx`, and `src/components/composites/PagePlayButton.tsx` of the app. The look is the pill of KTD27, not the circle of `components/organisms/EpisodePlayButton/EpisodePlayButton.tsx`.
- **Test scenarios:**
  - Helper: no mark and the rows "not playable, playable A, playable B" give `play`, enabled, and the target A.
  - Helper: a pause mark on row C gives `pause`, enabled, and the target C. A play mark on row C gives `play`, enabled, and the target C.
  - Helper: a load mark gives `loading` and disabled.
  - Helper: two marked rows give the first marked row as the target.
  - Helper: no rows, rows with no playable row, and a page that waits for its first rows each give disabled and no target.
  - Covers native fixes AE1. Album page with an empty player: a press on Play starts track 1 in Track order at 0:00, its row shows the pause mark, and the button reads Pause.
  - Covers native fixes AE2. Track 3 of the album plays: the button reads Pause, and a press pauses. A second press continues track 3 at its position, and track 1 does not start.
  - Covers native fixes AE3. List page with a song of another album in the player: a press starts the first playable entry, with the list order at its position.
  - Covers native fixes AE4. The first entry is a show entry and the second an episode entry: a press starts the second entry. Before the first block answers, the button is disabled.
  - While a start is in flight, the button is disabled, and a press starts nothing.
  - A standard show page shows no Play button. `PagePlayButton` with no provider renders nothing.
  - After a reload, a list order at a position whose page did not answer gives a disabled button with the state of the player, and a press starts nothing.
  - New reference images: `pagePlayButton-play.png`, `pagePlayButton-pause.png`, `pagePlayButton-loading.png`, `pagePlayButton-disabled.png`, and the `-dark` form of each.
- **Verification:** The tests pass. On the Vercel preview, the Play button of the Wavlake album starts track 1, and the Play button of the list of the manual check starts its first playable entry.

### U19. Documents of phase 3

- **Goal:** Phase 3 has its documents and its proof on the largest real list.
- **Requirements:** R51, and the third and the fourth Success Criterion.
- **Dependencies:** U20.
- **Files:** `CONCEPTS.md`, `docs/research/locked-phone-advance-check.md`.
- **Approach:**
  1. `CONCEPTS.md`: check the entries "Play row", "Play order", and "List entry" against the code of phase 3, and add the Play button of a page.
  2. The results document gets a second table for a list. The owner does the rows on pod.monster after the merge, with the list of the manual check: a locked iPhone, a Mac tab in the background, and an Android phone with the screen off.
  3. The owner opens the largest real list on pod.monster after the merge, scrolls to its end, and starts a row near the end. While it loads, the owner opens a show page in a second browser, and that page loads with no error.
  4. The pull request body holds the second table, the result of step 3, each new reference image, and the words of phase 3 for the approval of the owner.
- **Test scenarios:** Test expectation: none -- the unit changes documents.
- **Verification:** The owner fills in the second table and records the result of step 3, after the merge.

---

## Verification Contract

Run each command from the project root, after each unit. Fix each failure before the next unit.

| Check                 | Command                                                         | Passes when                                                     |
| --------------------- | --------------------------------------------------------------- | --------------------------------------------------------------- |
| Format and lint fixes | `npm run format && npm run lint:fix`                            | The command ends with no error                                  |
| Lint                  | `npm run lint`                                                  | No error and no warning                                         |
| Types                 | `npm run typecheck`                                             | `tsc -b` ends with no error. CI does not run this check         |
| Tests                 | `npx vitest run`                                                | Each test of the browser project and of the node project passes |
| The measure of U1     | `node --experimental-strip-types scripts/measureListEntries.ts` | The script ends, and the document of U1 holds its results       |

- Before the first test run, do `npx playwright install chromium`.
- A change that keeps the look must pass the present reference images. Do not regenerate an image to make such a change pass.
- After an intended change of the look, do `npx vitest run -u`. Then look at each changed image, and name each one and its cause in the pull request body.
- A check on the Vercel preview and a check on a device are steps of the owner. A run records each of them as open in the pull request body, and never as done.

---

## Definition of Done

**Each phase**

- Each unit of the phase is complete, and each test scenario of those units has a test that passes.
- The first four checks of the Verification Contract pass on the final tree. The measure of U1 records results, and it is not a pass check.
- The pull request body names each requirement of the phase and its test, each new or changed reference image and its cause, each new user-facing string, and each open step of the owner.
- The change has no commented-out code and no debug output. The only new `// TODO` is the one of KTD6.
- A measure or a device result that changed a decision is in that decision, in this plan, in the same pull request.

**Phase 1**

- `docs/research/podcast-index-list-entry-measure.md` holds the results of U1.
- The list of the manual check and the largest real list open on the Vercel preview, and the Wavlake album shows its songs in the order 1 to 12.

**Phase 2**

- `docs/research/locked-phone-advance-check.md` holds a pass for each required row of U15 after the merge. An open Android row needs the word of the owner.

**Phase 3**

- The results document holds the rows of U19, and the pull request body holds the result of the largest real list.
