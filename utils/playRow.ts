import type { MediaPlaybackContextValue } from 'contexts/MediaContext';
import type { ListEntryOrigin } from 'types/PlayOrder';
import type { PodcastEpisode } from 'types/PodcastFeed';
import type { MediumKind } from 'utils/mediumKind';
import { listOrderPositionOn } from 'utils/playOrder';

/**
 * The mark over the artwork of a play row (R46): `pause` while the episode in
 * the player plays, `play` while it is paused, and `load` while its start is
 * in flight. Each other row has `none`.
 */
export type PlayRowMark = 'load' | 'none' | 'pause' | 'play';

/**
 * What a tap on a play row does (R45, R48): `toggle` plays or pauses the
 * episode in the player, `move` moves the list order to the position of the
 * row with no pause and no restart, `start` starts the episode of the row, and
 * `ignore` does nothing.
 */
type PlayRowPress = 'ignore' | 'move' | 'start' | 'toggle';

type PlayRowPlayer = Pick<
  MediaPlaybackContextValue,
  'episodeIdentity' | 'feedUrl' | 'isPaused' | 'isStartInFlight' | 'playOrder'
>;

/** The list entry of a play row of a list page. A song row has none. */
type PlayRowListEntry = Pick<ListEntryOrigin, 'feedUrl' | 'position'>;

type PlayRowEpisode = Pick<
  PodcastEpisode,
  'enclosureUrl' | 'feedUrl' | 'identity'
>;

/**
 * A play row plays its episode at a tap, and its info link opens the episode
 * page (R43). A play row is each episode entry of a list page, and each song
 * row of an album page. Each other episode row is a link to the episode page.
 */
export function isPlayRow({
  isListEntry,
  showMediumKind,
}: {
  isListEntry: boolean;
  showMediumKind: MediumKind | undefined;
}): boolean {
  return isListEntry || showMediumKind === 'music';
}

/**
 * A track is an episode of a music show, or an episode entry of a `musicL`
 * list (R11). A track row has no publish date, no time left, and no played
 * mark.
 */
export function isTrackRow({
  isMusicList = false,
  showMediumKind,
}: {
  isMusicList?: boolean;
  showMediumKind: MediumKind | undefined;
}): boolean {
  return isMusicList || showMediumKind === 'music';
}

/**
 * Whether the player can start the episode. A play row with no playable file
 * is a link to the episode page (R47).
 */
export function hasPlayableFile({
  enclosureUrl,
}: Pick<PodcastEpisode, 'enclosureUrl'>): boolean {
  return enclosureUrl !== undefined;
}

function isEpisodeInPlayer({
  episode,
  player,
}: {
  episode: Pick<PlayRowEpisode, 'feedUrl' | 'identity'>;
  player: Pick<PlayRowPlayer, 'episodeIdentity' | 'feedUrl'>;
}): boolean {
  return (
    episode.identity === player.episodeIdentity &&
    episode.feedUrl === player.feedUrl
  );
}

/**
 * Whether the row is another row of the episode in the player, on the list
 * page that is the source of the Play order (R45). The row at the position of
 * the order is the row of the player on that page.
 */
function isOtherRowOfOrderList({
  listEntry,
  player,
}: {
  listEntry: PlayRowListEntry | undefined;
  player: Pick<PlayRowPlayer, 'playOrder'>;
}): boolean {
  if (listEntry === undefined) {
    return false;
  }

  const orderPosition = listOrderPositionOn(
    player.playOrder,
    listEntry.feedUrl,
  );

  return orderPosition !== undefined && orderPosition !== listEntry.position;
}

/**
 * The mark of the episode in the player (R46), which each marked row shows.
 * `none` while the player holds no episode. The Play button of a list page
 * reads it while the row of the episode is not on the page.
 */
export function getPlayerMark(
  player: Pick<
    PlayRowPlayer,
    'episodeIdentity' | 'isPaused' | 'isStartInFlight'
  >,
): PlayRowMark {
  if (player.episodeIdentity === null) {
    return 'none';
  }

  if (player.isStartInFlight) {
    return 'load';
  }

  return player.isPaused ? 'play' : 'pause';
}

/**
 * The mark of one play row (R46). On the list page that is the source of the
 * Play order, only the row at the position of the order has the mark, also
 * when the list holds the episode at more positions (R45). On each other page,
 * each row of the episode in the player has the mark.
 */
export function getPlayRowMark({
  episode,
  listEntry,
  player,
}: {
  episode: Pick<PlayRowEpisode, 'feedUrl' | 'identity'>;
  listEntry?: PlayRowListEntry;
  player: PlayRowPlayer;
}): PlayRowMark {
  if (
    !isEpisodeInPlayer({ episode, player }) ||
    isOtherRowOfOrderList({ listEntry, player })
  ) {
    return 'none';
  }

  return getPlayerMark(player);
}

/**
 * What a tap on one play row does. While a start is in flight, a tap does
 * nothing (R48). A tap on the row of the episode in the player plays or
 * pauses it (R45). On the list page that is the source of the Play order, a
 * tap on another row of the episode in the player moves the order to that
 * row (R30, R45). A tap on another row starts its episode, when the episode
 * has a playable file (R47).
 */
export function getPlayRowPress({
  episode,
  listEntry,
  player,
}: {
  episode: PlayRowEpisode;
  listEntry?: PlayRowListEntry;
  player: PlayRowPlayer;
}): PlayRowPress {
  if (player.isStartInFlight) {
    return 'ignore';
  }

  if (isEpisodeInPlayer({ episode, player })) {
    return isOtherRowOfOrderList({ listEntry, player }) ? 'move' : 'toggle';
  }

  return hasPlayableFile(episode) ? 'start' : 'ignore';
}
