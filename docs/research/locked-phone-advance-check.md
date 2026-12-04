# Device check of the advance

This document holds the device rows of U15 and U19 of `docs/plans/2026-12-03-1306-feat-list-feeds-and-music-plan.md`. The owner does each row on the real site, `https://pod.monster`, after the merge. The Vercel preview cannot reach Podcast Index (owner, 2026-12-04). Each row is open until the owner writes its result.

## Why a device check

At the end of a member, the player starts the next member with no touch (R31, R32). The player keeps one `<audio>` element. In the task of the `ended` event, the start function commits the new episode with `flushSync` and calls `play()` (KTD14). A browser can refuse that `play()`. Only a real device shows whether Safari on a locked iPhone lets it run. WebKit bug 267606 is open since iOS 17.2.

The plan first had a check page (U9) that compared two ways to change the source. The owner decided on 2026-12-03 that the three phases ship in one pull request. Thus, the check runs on the real player, which uses the `flushSync` way of KTD14.

## Pages

| Name                              | Feed URL                                                                                               | Path on the site                                                                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Wavlake album (12 songs)          | `https://wavlake.com/feed/music/9b936903-2294-4511-ade5-e09c5d405cfe`                                  | `/feeds/aHR0cHM6Ly93YXZsYWtlLmNvbS9mZWVkL211c2ljLzliOTM2OTAzLTIyOTQtNDUxMS1hZGU1LWUwOWM1ZDQwNWNmZQ`                                             |
| List of the manual check, largest | `https://raw.githubusercontent.com/ChadFarrow/chadf-musicl-playlists/main/docs/MMM-music-playlist.xml` | `/feeds/aHR0cHM6Ly9yYXcuZ2l0aHVidXNlcmNvbnRlbnQuY29tL0NoYWRGYXJyb3cvY2hhZGYtbXVzaWNsLXBsYXlsaXN0cy9tYWluL2RvY3MvTU1NLW11c2ljLXBsYXlsaXN0LnhtbA` |

## Steps of one row

1. Open the page of the row on `https://pod.monster`.
2. Press the Play button of the page, or tap the first row. The first member starts.
3. Open the large player, and seek the first member to about 10 seconds before its end.
4. Do the condition of the row: lock the phone, put the tab in the background, or turn the screen off.
5. Wait for the end of the first member and for the start of the next three members. Do not touch the device.
6. Unlock the device. Write down the member in the player and whether it plays.

A row passes when the three next members start with no touch. For a fail, write what the player shows: the member that it holds, its play state, and any error text.

## Table 1: album (U15)

The rows use the Wavlake album.

| Device | OS version | Browser version | Date | Condition                                              | Result | Notes on a fail |
| ------ | ---------- | --------------- | ---- | ------------------------------------------------------ | ------ | --------------- |
|        |            |                 |      | Mac, Chrome, tab in the background                     | open   |                 |
|        |            |                 |      | Mac, Safari, tab in the background                     | open   |                 |
|        |            |                 |      | iPhone, Safari, locked screen, Wi-Fi                   | open   |                 |
|        |            |                 |      | iPhone, Safari, locked screen, cellular data           | open   |                 |
|        |            |                 |      | iPhone, Safari, locked screen, one Next on lock screen | open   |                 |
|        |            |                 |      | iPhone, Safari, another app in the foreground          | open   |                 |
|        |            |                 |      | Android phone, Chrome, screen off                      | open   |                 |

For the row with one Next, press Next on the lock screen during the second member. The row passes when the third member starts at once and the fourth member starts at the end of the third.

## Table 2: list (U19)

The rows use the list of the manual check. Start the first row of the list, or a row near its top.

| Device | OS version | Browser version | Date | Condition                          | Result | Notes on a fail |
| ------ | ---------- | --------------- | ---- | ---------------------------------- | ------ | --------------- |
|        |            |                 |      | iPhone, Safari, locked screen      | open   |                 |
|        |            |                 |      | Mac, Chrome, tab in the background | open   |                 |
|        |            |                 |      | Android phone, Chrome, screen off  | open   |                 |

## Largest list (U19 step 3)

Open the largest list on `https://pod.monster`, scroll to its end, and start a row near the end. While it loads, open a show page in a second browser. The check passes when that show page loads with no error.

Result: open.

## Result of each case

- Each required row passes. Then KTD14 holds as written.
- A required row fails. Then the owner decides with the result, and the fix goes into a follow-up pull request. The known fix is one owner of the source: `Media` gives its `<audio>` no `src` prop, and the start function sets `element.src`, calls `play()`, and then commits the state (U9 step 8, second result). That change also updates KTD14 in the plan.
- The Android row stays open. It can stay open only when the owner says so.
