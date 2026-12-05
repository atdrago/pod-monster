# Concepts

Shared domain vocabulary for this project: entities, named processes, and status concepts with project-specific meaning. Seeded with core domain vocabulary, then accretes as ce-compound and ce-compound-refresh process learnings; direct edits are fine. Glossary only, not a spec or catch-all.

## Sharing

### Share link

A `pod.monster` URL for a show or an episode. Its path is the path of the same page in the Pod Monster app, so the app and the site open one link at the same place.

An episode share link can carry a start time. The path encodes the feed URL, so a share link of a Private feed carries the member token of that feed. Because of this, the site keeps the feed part of the path out of its own logs, error reports, and analytics. An older site link that names a show by its Podcast Index id redirects permanently to the share link form.

### Private feed

A podcast feed whose URL carries a member token or credentials, so that anyone who has the URL can listen.

The site and the app use one rule to decide that a feed URL is private. The rule reads only the URL, so it can miss a private feed, and every share link page gets the telemetry protection whether the rule fires or not. For a feed that the rule marks private, the site sends the URL to no third-party podcast index, reads the feed directly, and asks search engines not to index the page. For a Private feed that is a List feed, the site sends the guids of its entries to Podcast Index, and never the URL of the feed.

## Browser storage

### Saved episode data

The play position of each episode and the state of the player, which the site keeps in the browser of each visitor, with no account.

The data stays in that one browser. Its schema has one version number. A deploy that raises the number upgrades the data of each visitor at the next open, and the change is one-way: a build with a lower number cannot open the data again. That build then shows no saved position and saves none, until a deploy at the same or a higher number. Thus a fix after such a deploy rolls forward, never back. When an open tab of an older build does not let go of the data, the upgrade waits, and the site asks the visitor to close that tab.

## Server fetches

### Feed guard

The server check that every fetch of a URL from a feed or from a visitor goes through, so that a visitor cannot make the server reach a loopback or private address.

The guard allows only `http` and `https` URLs with no credentials. It blocks a loopback name by the name itself, and blocks a host when any address of that host is private or reserved. It checks each redirect the same way, connects only to the addresses that it checked, and limits the size and the time of each read. A DNS failure that can be temporary counts as a timeout, not as a block.

## Lists and music

These terms come from the plan `docs/plans/2026-12-03-1306-feat-list-feeds-and-music-plan.md`, which specifies how the site shows and plays a list feed and an album. Each term has the same meaning in the Pod Monster app, where no difference is stated.

The site has the three phases of the plan: the pages of a list and of an album, the Play order of an album with the Track controls, and the Play rows with the Play order of a list.

### Medium kind

One of three values that the site derives from the `podcast:medium` text of a feed: `list`, `music`, or `standard`. A base medium with the suffix `L`, `mixed`, and `mixedL` give `list`. The text `music` gives `music`. Each other text, and no tag, give `standard`. The compare ignores case.

### List feed

A feed with the medium kind `list`, such as a `podcastL` or a `musicL` feed. Its channel holds `podcast:remoteItem` elements in the place of its own episodes. A publisher uses a list feed for a music playlist or for a curated run of episodes.

### List entry

One `podcast:remoteItem` child of the channel of a List feed. It names a show by its `feedGuid`, and an episode of that show by its `itemGuid`. An entry keeps its position in the list, also when it repeats an earlier entry.

Podcast Index resolves an entry, and the site reads no feed that an entry names. Each entry has one of four states: `episode`, `show` for an entry with no `itemGuid`, `unavailable`, or `retry` when a failure or a limit stopped the lookup and a later lookup can succeed. The app reads the source feed of an entry, so the site and the app can show a different state for one entry.

### Album

A feed with the medium kind `music`. Each of its episodes is a song, which is also named a music episode. The site uses album words for an album, for example "Track 3" in the place of "Season 1, Episode 3".

### Track order

The order of the songs of an Album: by disc (`podcast:season`), then by track number (`podcast:episode`, else `itunes:episode`). A song with no track number comes after the numbered songs of its disc, in feed order. A feed can list its songs out of track order, so a track number wins over the feed order. The publish date is not a key, because some album feeds give track 1 the newest date and others give it the oldest date. When the server cannot read the RSS feed of an album, the songs come from Podcast Index, which gives no feed order. Podcast Index reads the track number only from `itunes:episode`, so a song with only `podcast:episode` has no track number there. On that path, the songs with no track number go oldest first, because Wavlake, the main cause of that path, gives track 1 the oldest date.

### Play order

The order in which the player plays the members of a List feed or the songs of an Album, one after the other. A list order holds a position in the list, not an episode, because one list can hold one episode at two positions. An album order follows the Track order. In a list order, only an episode entry with a media file is a member, so the player skips a show entry, an unavailable entry, and an entry with no file. An advance is the start of the next member at the end of a member. When the next member does not start, the player gives up: it pauses with that member in the player, and one tap on Play continues the order.

### Play row

An episode row that plays its episode at a tap on the row. An info link at the end of the row opens the episode page. Each episode entry of a list page and each song row of an album page is a play row, when its episode has a media file. Each other episode row opens the episode page.

### Page Play button

The one Play button in the header of a list page and of an album page. A press acts as a tap on one row of the page. That row is the row with the mark of the player, else the first Play row that can play. The button shows Pause while a row of the page shows the pause mark.

The button is disabled in these cases:

- The page has no row that it can start.
- A start is in flight.
- The page waits for its first rows.
- The page waits for the row at the position of the Play order.

The Play button of an episode page is a different control. It plays only that episode.

### Track controls

The Next and Previous controls of the player, in the page and on the system media controls. They show only while a music episode is in the player, where they take the place of the skip back and the skip forward. Each other episode keeps the skip by seconds, also inside a list.
