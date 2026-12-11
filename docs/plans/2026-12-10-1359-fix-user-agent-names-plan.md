---
title: User Agent Names - Plan
type: fix
date: 2026-12-10
topic: user-agent-names
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# User Agent Names - Plan

## Goal Capsule

- **Objective:** A podcaster who reads download stats can see that a listen came from `pod.monster`. A stats service shows our name after the public list accepts the entries of the appendix. A podcast host and Podcast Index can see which requests our server makes, and who we are.
- **Means:** One constant names the requests of the site (KTD1). The site sends its origin as the referrer, and never a path (KD2). The player requests an episode file only after Play (KD4).
- **Authority:** This plan, then `AGENTS.md`. For the value of the `Referrer-Policy` header only, KD2 supersedes KTD21 of `docs/plans/2026-10-18-2030-feat-support-native-urls-plan.md`. R12 of that plan stays in force.
- **Execution profile:** One new constant and its importers, one header value, a change to how the player restores an episode, and their tests. No new dependency, no new control, and no change to a reference image.
- **Stop conditions:**
  - Stop if a request from a `/feeds/` page carries a part of the path in its `Referer`.
  - Stop before a change to the feed guard, other than its user agent.
  - Stop before a change to the Play order or to its advance. U3 changes only the restore, the preload, and a seek before the file loads.
  - Stop before a change to a `rel` attribute of a link.
  - Do not send a burst of calls to Podcast Index. It blocks the IP address for one hour.
  - Do not open a pull request or an issue on `opawg/user-agents-v2`.
  - Do not edit a file outside this repository.
- **Tail ownership:** The `lfg` pipeline commits the work and pushes the branch `user-agent`. The owner opens the pull request. The owner does the steps of "Owner steps after the merge".
- **Open blockers:** None.

---

## Product Contract

### Summary

The site sends `PodMonsterWebFetcher/<commit> (+https://pod.monster)` on its own requests to podcast hosts and to Podcast Index. `<commit>` is the short hash of the deployed commit. The `Referrer-Policy` of each page becomes `strict-origin`, so the host of an episode file receives `https://pod.monster/`. The player requests no episode file until the visitor presses Play. The appendix holds the entries for the public list of podcast user agents, and the owner submits them.

### Problem Frame

Podcast hosts and stats services identify an app by its user agent. They identify a web player by its referrer, because a web page cannot change the user agent of an `<audio>` element. Many of them use the public list `opawg/user-agents-v2`.

The site has four faults today:

- **A listen has no source.** The site sends `Referrer-Policy: no-referrer`, so a listen on `pod.monster` looks like a listen in an unknown web page.
- **A visit looks like a listen.** The player restores the last episode at each visit, and its element has `preload="metadata"`. Chromium then requests `bytes=0-` of the file with no play. OP3 counts that request as a download.
- **The version is not true.** `utils/getPodcastIndexConfig.ts` reads `process.env.npm_package_version`. The live browser bundle has no such value, so the code there builds `pod.monster/undefined`.
- **The names are not consistent.** The feed guard sends `pod.monster (+https://pod.monster)`, and the Podcast Index client sends `pod.monster/<version>`.

### Key Decisions

- KD1. **The site has its own fetcher name, `PodMonsterWebFetcher`.** (session-settled: user-approved. Chosen over the current `pod.monster` strings: the iPhone app and its server send `PodMonster` and `PodMonsterFetcher`, and one form makes the three senders easy to recognize.) Governs R1, R2.
- KD2. **The site sends its origin as the referrer.** (session-settled: user-approved. Chosen over `no-referrer`: a stats service can then name the site.) The cost is that each host learns that the visitor uses `pod.monster`. The owner accepted that cost. Governs R4, R5.
- KD3. **The owner submits the list entries.** (session-settled: user-approved. Chosen over a pull request from the pipeline: the owner answers the maintainer.) Governs R6.
- KD4. **The player requests no episode file before the visitor presses Play.** (session-settled: user-approved. Chosen over the referrer change alone: OP3 ignores each browser download of some sites that request a file before play, real plays included, and the referrer makes `pod.monster` visible to such a rule.) Governs R7, R8, R9, R10.
- KD5. **The version of the site string is the deployed commit.** (session-settled: user-approved on 2026-12-10. Chosen over a fixed `1.0` that a person raises, and over no version: the global rule of the owner asks for a true version, and a number set by hand stays true only when a person remembers to change it.) The cost: a reader that groups by the full string sees a new row after each deploy, and a hash does not show which deploy is newer. Readers that match a pattern, such as OP3 and the list, see no change. Governs R1, R2.

### Requirements

**Requests of the site**

- R1. The requests below send `PodMonsterWebFetcher/<commit> (+https://pod.monster)`. `<commit>` is the first 7 characters of the deployed git commit, and `dev` when the code knows no commit. The requests are:
  - each request of the feed guard: feeds, chapters, transcripts, and image probes
  - each Podcast Index request of the server
  - each Podcast Index request of `scripts/measureListEntries.ts`
- R2. The code of the search box sets the same `User-Agent` header. A browser can ignore that header, and the site accepts that.
- R3. The repository holds the string in one place.

**Referrer**

- R4. Each page of the site sends `Referrer-Policy: strict-origin`.
- R5. No request from the site carries a path, a query, or a fragment of a page in its `Referer`. This keeps R12 of the native URLs plan, because the path of a `/feeds/` page can hold the token of a private feed.

**Player**

- R7. A visit to the site makes no request for an episode file until the visitor starts playback.
- R8. A restored episode is paused, also when the last visit ended during playback.
- R9. A restored episode shows its saved position and the remaining time before its file loads. An episode with no saved duration shows "..." until Play.
- R10. A seek before the file loads sets the time at which Play starts. This applies to the progress bar, the skip buttons, a chapter, and a transcript line.

**List entries**

- R6. The plan holds the list entries as a draft that passes the rules of the list.

### Acceptance Examples

- AE1. **Covers R1.** Given a deploy of commit `3f2a9c1…` and a visitor who opens a `/feeds/` page, when the server reads the feed, then the host receives `PodMonsterWebFetcher/3f2a9c1 (+https://pod.monster)`.
- AE2. **Covers R4, R5.** Given a visitor on an episode page under `/feeds/`, when the visitor plays the episode, then the host of the file receives the `Referer` value `https://pod.monster/`.
- AE3. **Covers R5.** Given the same page, when the page calls `/api/podcasts/*`, then the `Referer` is the origin with no path.
- AE4. **Covers R7, R9.** Given a visitor who paused an episode at 10:00, when the visitor opens the site again and does not press Play, then the player shows 10:00 and the remaining time, and the host of the file receives no request.
- AE5. **Covers R8.** Given a visitor who reloads the page during playback, when the page opens, then the player is paused and shows Play, with no loading state.
- AE6. **Covers R10.** Given the restored episode of AE4, when the visitor drags the progress bar to 20:00 and presses Play, then playback starts at 20:00.

### Scope Boundaries

- An external link keeps `rel="noreferrer noopener"`. A site that a visitor opens from a link receives no referrer.
- An `http` host receives no referrer from the `https` site, because `strict-origin` sends none on a downgrade.
- The user agent of the `<audio>` and `<video>` elements stays the string of the browser.

#### Deferred to Follow-Up Work

- **The iPhone app and its server.** The repository `pod-monster-native` has its own plan for the same convention. Neither plan needs the other.

### Sources / Research

- The list: `https://github.com/opawg/user-agents-v2`. Its `referrers` file identifies a web app by the `Referer` when the user agent is a browser.
- The maintainer suggested a separate prefix for a server: `https://github.com/opawg/user-agents-v2/pull/112#issuecomment-6804080781`.
- The OP3 rules, read in source on 2026-12-10: `worker/backend/bots.ts` of `https://github.com/skymethod/op3`. The rules for `podverse-web-preload` and `referrer-preload` are the reason for KD4.
- `docs/solutions/integration-issues/podcast-index-blocks-the-ip-address-after-a-burst-of-calls.md` gives the limit of the index.
- A local test in Chromium on 2026-12-10, with a page outside the repository. With `preload="metadata"`, the page load sent `bytes=0-`, and a seek sent one more request. With `preload="none"`, the page load and the seek sent nothing. `play()` then started at the time of the seek, and a new `src` with `play()` also played. Safari and Firefox took no part in the test.
- `docs/solutions/best-practices/keep-secret-url-path-segment-out-of-sentry.md` gives the reason for R5.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **A new file `utils/userAgent.ts` owns the string.** The feed guard has `server-only`, and the search box runs in the browser. So the constant needs a file with no server import. Governs R1, R2, R3.
- KTD2. **The version comes from `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA`.** The site has no other release number: `package.json` stays at `0.1.0`.
  - Vercel sets this variable for a Next.js project, at build and at run time. Its value is "The git SHA of the commit the deployment was triggered by" (`https://vercel.com/docs/environment-variables/framework-environment-variables`). Vercel sets it on production and preview deploys, and not on a local run.
  - Next.js writes the value of a `NEXT_PUBLIC_` variable into the code at build. So the search box in the browser gets the same value as the server, where `npm_package_version` failed. Read it with the full name, `process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA`, because Next.js replaces only that exact form.
  - A pure function takes the value. A hexadecimal hash of 7 to 40 characters gives its first 7 characters in lowercase. Each other value, and no value, gives `dev`. Local runs, the tests, and the measure script have no value, so they send `dev`.
  - `utils/userAgent.ts` has no server import (KTD1), so it cannot log. `utils/server/safeFetchFeed.ts` reports one Sentry warning `user_agent_commit_missing` for each server instance when `VERCEL_ENV` is `production` or `preview` and the version is `dev`. A `.env.local` from `vercel env pull` sets `VERCEL_ENV` to `development`, so a check for any value also reports each local run. `utils/userAgent.ts` exports the version as well as the string, so the guard does not parse the string.
  - Governs R1, R2, R3. KD5.
- KTD3. **The measure script imports the constant with its `.ts` extension.** Node runs the script with no bundler, so the import needs the extension. `tsconfig.json` then needs `allowImportingTsExtensions`, which TypeScript permits because `noEmit` is on. Governs R3.
- KTD4. **`strict-origin`, not `strict-origin-when-cross-origin`.** The second value sends the full URL on a same-origin request, and a log drain records that header. `strict-origin` sends only the origin on each request. Governs R4, R5.
- KTD5. **`headers()` in `next.config.mjs` keeps the header on every path.** A client navigation keeps the policy of the first document. The comment there gives this reason, and it stays true. Governs R4.
- KTD6. **Both media elements have `preload="none"` at all times.** Each start of an episode, and each advance of the Play order, calls `play()`, and `play()` loads the file. So the value needs no condition and no new state. Governs R7.
- KTD7. **The restore ignores the saved play state.** The player now restores `isPaused: false` after a reload during playback, and it plays when the file loads. With KTD6 the file does not load, so that state shows a loading icon with no end. A browser can also refuse that play, and the request is then a false listen. Governs R7, R8.
- KTD8. **A drag of the progress bar also sets the start position.** At the load of the metadata, `Media` sets the element to the `currentTime` of the context. The skip buttons, a chapter, and a transcript line set that value. A drag sets only the element, so the load after Play cancels a drag that came before it. Governs R10.

### Risks

| Risk                                                                                           | Treatment                                                                                                                                                                                                                    |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A host refuses the new name, and a show page fails.                                            | The Sentry messages of the feed guard show it. To undo the change, revert the commit of U1.                                                                                                                                  |
| Vercel does not give the commit to a deploy, and the site sends `dev`.                         | The Sentry warning `user_agent_commit_missing` of KTD2. The owner looks for it after the deploy. The Vercel documents name a project setting, "Enable access to System Environment Variables", and do not state its default. |
| An image host or an audio host refuses a request with a foreign referrer (hotlink protection). | The owner opens a few shows from different hosts after the deploy. To undo the change, revert the commit of U2.                                                                                                              |
| Safari on a locked iPhone does not start the next episode with `preload="none"`.               | The advance calls `play()` in the same way as before. The owner checks one advance on a locked iPhone. To undo the change, revert U3 and U2 together.                                                                        |

### Sequencing

Commit U1, then U3, then U2. Each one is its own commit. U2 must not ship without U3, because U2 makes a request before Play visible as a request of `pod.monster`.

---

## Implementation Units

### U1. One user agent for the site

- **Goal:** Each request of R1 and R2 uses one true string.
- **Requirements:** R1, R2, R3, AE1. KD1, KD5, KTD1, KTD2, KTD3.
- **Dependencies:** None.
- **Files:**
  - Create `utils/userAgent.ts`.
  - Modify `utils/getPodcastIndexConfig.ts`, `utils/server/safeFetchFeed.ts`, `scripts/measureListEntries.ts`, and `tsconfig.json`.
  - Modify `declarations/ProcessEnv.d.ts`: declare `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA` as optional, with a link to its Vercel document, as the file does for `VERCEL_ENV`.
  - Test: create `utils/userAgent.test.ts` and `utils/getPodcastIndexConfig.test.ts`, and modify `utils/server/safeFetchFeed.node.test.ts`.
- **Approach:**
  1. Add the pure function and the constant of KTD2. A comment at the constant states the source of the version.
  2. Import the constant in the feed guard and in `getPodcastIndexConfig`.
  3. Add the Sentry warning of KTD2 to the feed guard.
  4. In the measure script, replace the string that it builds from `package.json`. Remove the read of `package.json`, and each import that nothing else uses.
  5. The script sends the string only to a Podcast Index host. Keep that rule.
- **Patterns to follow:** The `baseUrl` imports of the app, for example `utils/getPodcastIndexConfig`. The other `captureMessage` warnings of `utils/server/safeFetchFeed.ts`.
- **Test scenarios:**
  - Covers AE1. The pure function gives `PodMonsterWebFetcher/3f2a9c1 (+https://pod.monster)` for a 40-character hash that starts with `3f2a9c1`.
  - The pure function gives the lowercase form for an uppercase hash.
  - The pure function gives `dev` for no value, for an empty value, and for a value that is not a hash.
  - `getPodcastIndexConfig` returns `PodMonsterWebFetcher/dev (+https://pod.monster)`. The test runs in the browser project, where `process.env` is empty, so it proves that the browser code gets a defined string.
  - `safeFetchFeed` sends only `accept` and `user-agent`, and the second one is `PodMonsterWebFetcher/dev (+https://pod.monster)`.
  - With `VERCEL_ENV` set to `production` and no commit, the feed guard reports `user_agent_commit_missing` one time across two fetches. With `VERCEL_ENV` set to `development`, or with no `VERCEL_ENV`, it reports nothing.
  - The strings `pod.monster/test` in `packages/podcast-index/` are test data of the package. They do not change.
- **Verification:**
  - No file outside `docs/` and `packages/podcast-index/` contains `npm_package_version` or `'pod.monster (+`.
  - `npm run typecheck` passes with the new option.
  - Node loads the import of the script. Prove it with empty values for the two key variables, so that the script stops at its key check and sends no call. A shell value wins over `.env.local`.

### U2. The origin as the referrer

- **Goal:** A host sees the site, and no host and no log sees a path.
- **Requirements:** R4, R5, AE2, AE3. KD2, KTD4, KTD5.
- **Dependencies:** None.
- **Files:**
  - Modify `next.config.mjs`.
  - Test: `nextConfig.node.test.ts`. Add a test to the file. It came from `main` in #556 and already tests the `/monitoring` rewrite. Keep that test.
- **Approach:** Change the value of the header. Extend the comment with two facts: a stats service names a web player by this header, and `strict-origin` never sends a path. Keep the reason for every path.
- **Execution note:** The unit test proves only the configuration. The browser check proves R5, so do it before the commit.
- **Test scenarios:**
  - `headers()` of the default export returns one rule for `/:path*` with `Referrer-Policy` and `strict-origin`. A plain import of `next.config.mjs` in Node works today and gives an object with that function.
  - Covers AE2. In a browser, from an episode page under `/feeds/`, the request for the episode file has a `Referer` that is the origin and one slash.
  - Covers AE3. From the same page, a call to `/api/podcasts/*` has a `Referer` with no path.
- **Verification:** The browser check below passes, and the old value `no-referrer` is not in `next.config.mjs`.

### U3. No request for a restored episode before Play

- **Goal:** A visit with no play makes no request to the host of an episode file.
- **Requirements:** R7, R8, R9, R10, AE4, AE5, AE6. KD4, KTD6, KTD7, KTD8.
- **Dependencies:** None. Commit it before U2.
- **Files:**
  - Modify `components/molecules/Media/Media.tsx`, `components/organisms/MediaPlayer/MediaPlayer.tsx`, `contexts/MediaContext.tsx`, and `contexts/SettingsContext/SettingsContext.tsx`.
  - Test: `components/molecules/Media/Media.test.tsx`, `components/organisms/MediaPlayer/MediaPlayer.test.tsx`, `contexts/MediaContext.test.tsx`, `contexts/SettingsContext/SettingsContext.test.tsx`, and `hooks/usePlayOrderAdvance.test.tsx`.
- **Approach:**
  1. Set `preload="none"` on the `<audio>` element and on the `<video>` element. A comment gives the reason of KD4.
  2. In the hydration block of `MediaContext`, set the duration from the saved settings of the episode, and leave the player paused. Remove `isPaused` from the saved player record, because nothing reads it then. An old record can still hold the field.
  3. Pass the duration of the context to `Media`. `Media` uses it for the two time labels and for the maximum of the progress bar, until the element reports its own duration.
  4. Make a drag of the progress bar also set the start position (KTD8).
- **Patterns to follow:** `seekForward` in `contexts/MediaContext.tsx` already sets the start position through `setCurrentTime`.
- **Execution note:** Two test files replace `play()` with a stub, and then wait for the metadata of the file: `MediaPlayer.test.tsx` and `usePlayOrderAdvance.test.tsx`. A real `play()` starts the load, but the stub does not. Make each stub set `preload` to `auto` on its element. In Chromium, that starts the load with no `emptied` event and no `loadstart` event. Do not call `load()` in the stub, because some tests count those calls.
- **Test scenarios:**
  - Covers AE4. After hydration of a saved episode, the element has `preload="none"`, and its `readyState` is still `HAVE_NOTHING` after a wait.
  - Covers AE4. The time labels show the saved position and the remaining time before the file loads.
  - A saved episode with no saved duration shows "..." until the visitor presses Play.
  - Covers AE5. A saved record with `isPaused: false` restores a paused player. The button reads "Play podcast" and shows no loading state.
  - Covers AE6. A drag of the progress bar before the file loads, and then Play, starts at the new time and not at the saved time.
  - A press on the skip button before the file loads, and then Play, starts at the new time.
  - A start of a new episode still calls `play()` before the start function returns, and the file loads.
  - A hydration and a wait do not change the saved position or the saved duration.
- **Verification:** The browser check passes for a return visit. No reference image changes.

---

## Verification Contract

| Gate                       | Command or check                                                                            | Applies to |
| -------------------------- | ------------------------------------------------------------------------------------------- | ---------- |
| Format, lint, types, tests | `npm run format && npm run lint:fix && npm run lint && npm run typecheck && npx vitest run` | U1, U2, U3 |
| Production build           | `npm run build`                                                                             | U1, U2, U3 |
| Header                     | `npm start`, then `curl -sI http://localhost:3000/` shows `referrer-policy: strict-origin`  | U2         |
| Browser check              | See below.                                                                                  | U2, U3     |

`npm run build` writes the tracked file `next-env.d.ts` again. Run `git restore next-env.d.ts` after the build, so that the change does not enter a commit.

**Browser check.** Run the production build on `localhost`. Open one public episode page under `/feeds/` in Chromium through Playwright, which the repository already has. Choose an episode that has chapters or a transcript, because the page calls `/api/podcasts/*` only for those. Its file, its artwork, and each redirect must use `https`. Start the episode, and read the `Referer` of these requests:

- the episode file
- one image from another host
- one call to `/api/podcasts/*`

Each value must be `http://localhost:3000/`. An absent value is a failure, because the old policy also gives an absent value. Then pause, load the page again, and wait five seconds. The host of the episode file must receive no request. Press Play. Playback must start at the saved position, with one new load of the file. Do the same after a reload during playback. Record the three `Referer` values and the request counts in the pull request body, with no feed URL. Use one page, because each page load can call Podcast Index.

The check needs the Podcast Index keys in `.env.local`. If this worktree has no such file, report the browser check as not done. Do not copy a key into a command.

---

## Definition of Done

- R1 to R10 are true, and each gate that applies passes.
- U1, U3, and U2 are separate commits. The owner can revert U1 alone, or U2 alone.
- No reference image changes.
- The diff contains no abandoned code and no temporary check script.
- The pull request body names the cost of KD2: each host learns that the visitor uses `pod.monster`.
- The pull request body names the effect of R8: a reload during playback no longer tries to play on.
- The pull request body asks the owner to make sure, before the merge, that "Enable access to System Environment Variables" is on in the settings of the Vercel project.

### Owner steps after the merge

1. Open a few shows from different hosts on `https://pod.monster`. Make sure that the artwork loads and that an episode plays.
2. On an iPhone in Safari, open the site again after a pause, and press Play. Make sure that playback starts at the saved position. Then start an album, lock the phone, and make sure that the next song starts.
3. Submit the two entries of the appendix to `opawg/user-agents-v2`, after the deploy. The site is public, so they do not need an App Store link.
4. On the day after the deploy, make sure that Sentry has no `user_agent_commit_missing` warning. If it has one, the site sends `dev` as its version.

---

## Appendix

### Draft entries for `opawg/user-agents-v2`

A local check on 2026-12-10 added these entries to a copy of the list. Each new example matched its own entry, and each existing example kept its match. Before a pull request, run `.github/workflows/test-all-patterns.sh` in a clone of the list. The entries are in alphabetical order by name.

`src/bots.json`, after "Podmon Bot", and after "PodMonsterFetcher" when that entry exists. The second part of the pattern matches the strings that the site sent before.

```json
{
  "name": "PodMonsterWebFetcher",
  "pattern": "^PodMonsterWebFetcher/|^pod\\.monster( |/)",
  "description": "Server-side feed, chapter, transcript and artwork fetcher of the pod.monster web player",
  "comments": "Reads public feeds, and the chapters, transcripts and artwork they name. It never fetches episode audio: plays come from the listener's browser, with the referrer https://pod.monster/. The version of this agent is the short hash of the deployed git commit.",
  "examples": [
    "PodMonsterWebFetcher/3f2a9c1 (+https://pod.monster)",
    "pod.monster (+https://pod.monster)"
  ],
  "urls": ["https://pod.monster"]
}
```

`src/referrers.json`, after "PodMatch".

```json
{
  "name": "Pod Monster",
  "pattern": "^https://pod\\.monster/",
  "examples": ["https://pod.monster/"],
  "urls": ["https://pod.monster"],
  "category": "app"
}
```
