import type { ListEntryPair } from 'types/ListEntry';
import type {
  ListEntryOrigin,
  ListPlayOrder,
  PlayOrder,
} from 'types/PlayOrder';
import type {
  ListPlayOrderSource,
  PlayOrderSource,
  PlayOrderTrack,
} from 'types/PlayOrderSource';
import type { PodcastEpisode } from 'types/PodcastFeed';
import type { MediumKind } from 'utils/mediumKind';
import type { EpisodeReference } from 'utils/paths';

/**
 * The cause of a start, which the start rule reads: a start from a play row of
 * a list page (`listEntry`), or each other start of an episode (`episode`).
 */
type PlayOrderStart =
  | {
      episode: Pick<PodcastEpisode, 'feedMediumKind' | 'feedUrl' | 'identity'>;
      kind: 'episode';
    }
  | { kind: 'listEntry'; listEntry: ListEntryOrigin };

type PlayOrderDecision =
  | { kind: 'clear' }
  | { kind: 'keep' }
  | { kind: 'replace'; order: PlayOrder };

const KEEP: PlayOrderDecision = { kind: 'keep' };
const CLEAR: PlayOrderDecision = { kind: 'clear' };

/**
 * How the scan for the next member treats one member (R31): `play` for a
 * member that the player can start, and `skip` for each other member.
 */
type MemberVerdict = 'play' | 'skip';

type NextPlayOrderStep = { kind: 'end' } | { kind: 'member'; position: number };

type PreviousPlayOrderStep =
  | { kind: 'member'; position: number }
  | { kind: 'restart' };

const RESTART: PreviousPlayOrderStep = { kind: 'restart' };

/** Above this time, in seconds, Previous restarts the episode (R40). */
export const PREVIOUS_RESTART_SECONDS = 3;

/**
 * The pair of controls beside the play button (R39). `track` is Previous and
 * Next. `skip` is the skip back and the skip forward by seconds.
 */
type TransportPair = 'skip' | 'track';

function isOptionalString(value: unknown): value is string | undefined {
  return value === undefined || typeof value === 'string';
}

function isListEntryPair(value: unknown): value is ListEntryPair {
  return (
    typeof value === 'object' &&
    value !== null &&
    isOptionalString('feedGuid' in value ? value.feedGuid : undefined) &&
    isOptionalString('itemGuid' in value ? value.itemGuid : undefined)
  );
}

/**
 * Whether a value is a Play order of a form that this build knows. A newer
 * build can save a form that this build does not know, so the hydration of
 * the saved player state drops each other value.
 */
export function isPlayOrder(value: unknown): value is PlayOrder {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('feedUrl' in value) ||
    typeof value.feedUrl !== 'string' ||
    !('kind' in value)
  ) {
    return false;
  }

  if (value.kind === 'album') {
    return true;
  }

  return (
    value.kind === 'list' &&
    'isMusicList' in value &&
    typeof value.isMusicList === 'boolean' &&
    'pair' in value &&
    isListEntryPair(value.pair) &&
    'position' in value &&
    typeof value.position === 'number' &&
    Number.isInteger(value.position) &&
    value.position >= 0 &&
    'revision' in value &&
    typeof value.revision === 'string'
  );
}

/** The list order at the list entry `listEntry` (R27). */
export function listOrderOf({
  feedUrl,
  isMusicList,
  pair,
  position,
  revision,
}: ListEntryOrigin): ListPlayOrder {
  return { feedUrl, isMusicList, kind: 'list', pair, position, revision };
}

/**
 * The album order of a music episode: the songs of its album in Track order
 * (R26). Null for each other episode.
 */
export function albumOrderOf(
  episode: Pick<PodcastEpisode, 'feedMediumKind' | 'feedUrl'>,
): PlayOrder | null {
  return episode.feedMediumKind === 'music'
    ? { feedUrl: episode.feedUrl, kind: 'album' }
    : null;
}

/**
 * The start rule for one start (R26 to R29). `playerEpisode` is the episode in
 * the player before the start. A start from a play row of a list page always
 * gives the list order at the position of the row, also for the episode in
 * the player and for a music episode (R27, R30). Each other start of the
 * episode in the player keeps the order, for example a resume or a seek. A
 * start of a different music episode gives the album order of that episode. A
 * start of each other episode ends the order.
 */
export function playOrderOnStart(
  playerEpisode: EpisodeReference | undefined,
  start: PlayOrderStart,
): PlayOrderDecision {
  if (start.kind === 'listEntry') {
    return { kind: 'replace', order: listOrderOf(start.listEntry) };
  }

  const { episode } = start;

  if (
    playerEpisode !== undefined &&
    playerEpisode.episodeIdentity === episode.identity &&
    playerEpisode.feedUrl === episode.feedUrl
  ) {
    return KEEP;
  }

  const albumOrder = albumOrderOf(episode);

  return albumOrder === null ? CLEAR : { kind: 'replace', order: albumOrder };
}

/**
 * The position of the list order `order` on the list page of the list feed
 * `listFeedUrl`. Undefined when the order is not an order of that list. On the
 * list page that is the source of the order, only the row at this position
 * has the mark and the toggle of the episode in the player (R45).
 */
export function listOrderPositionOn(
  order: PlayOrder | null,
  listFeedUrl: string,
): number | undefined {
  return order?.kind === 'list' && order.feedUrl === listFeedUrl
    ? order.position
    : undefined;
}

function isSamePair(left: ListEntryPair, right: ListEntryPair): boolean {
  return left.feedGuid === right.feedGuid && left.itemGuid === right.itemGuid;
}

/**
 * The move of a list order to the revision of `source` (R36). The order keeps
 * its position when the source has its revision. Else the order moves to the
 * nearest position with the same pair, and the earlier position wins a tie.
 * Null when the list no longer holds the pair.
 */
export function relocateListOrder(
  order: ListPlayOrder,
  source: Pick<ListPlayOrderSource, 'entries' | 'revision'>,
): ListPlayOrder | null {
  if (source.revision === order.revision) {
    return order;
  }

  let nearestPosition: number | undefined;

  source.entries.forEach((pair, position) => {
    if (
      isSamePair(pair, order.pair) &&
      (nearestPosition === undefined ||
        Math.abs(position - order.position) <
          Math.abs(nearestPosition - order.position))
    ) {
      nearestPosition = position;
    }
  });

  return nearestPosition === undefined
    ? null
    : { ...order, position: nearestPosition, revision: source.revision };
}

/**
 * The Play order of the episode in the player after the player reads the
 * list of its list order again, for example after a reload (R36). With the
 * same revision, the order stays as it is. With a new revision, the order
 * moves to the nearest position of its pair. When the list no longer holds
 * the pair, or the feed is no longer a list, a music episode gets its album
 * order, and each other episode gets no order.
 */
export function playOrderOnListSource(
  order: ListPlayOrder,
  source: PlayOrderSource,
  episode: Pick<PodcastEpisode, 'feedMediumKind' | 'feedUrl'>,
): PlayOrder | null {
  const listOrder =
    source.kind === 'list' ? relocateListOrder(order, source) : null;

  return listOrder ?? albumOrderOf(episode);
}

/**
 * The position of an album order: the place of the episode in the player in
 * the tracks of the album. The feed route gives the tracks in Track order.
 * Undefined when the album does not hold the episode.
 */
export function albumOrderPosition(
  episodeIdentity: EpisodeReference['episodeIdentity'],
  tracks: ReadonlyArray<Pick<PlayOrderTrack, 'identity'>>,
): number | undefined {
  const position = tracks.findIndex(
    ({ identity }) => identity === episodeIdentity,
  );

  return position === -1 ? undefined : position;
}

/**
 * The step to the next member after `position`, the position of the member in
 * the player (R31, R40). The scan skips each member with the verdict `skip`.
 * With no later member to play, the order ends.
 */
export function nextPlayOrderStep<TMember>(
  { position }: { position: number },
  members: ReadonlyArray<TMember>,
  verdictOf: (member: TMember, memberPosition: number) => MemberVerdict,
): NextPlayOrderStep {
  for (let i = position + 1; i < members.length; i += 1) {
    if (verdictOf(members[i], i) === 'play') {
      return { kind: 'member', position: i };
    }
  }

  return { kind: 'end' };
}

/**
 * The step of Previous (R40). `position` is the position of the member in the
 * player, and `currentTime` is its time in seconds. Above 3 seconds, Previous
 * restarts the member. Else it goes to the nearest member before `position`
 * that can play. With no such member, Previous restarts the member.
 */
export function previousPlayOrderStep<TMember>(
  { currentTime, position }: { currentTime: number; position: number },
  members: ReadonlyArray<TMember>,
  isPlayable: (member: TMember, memberPosition: number) => boolean,
): PreviousPlayOrderStep {
  if (currentTime > PREVIOUS_RESTART_SECONDS) {
    return RESTART;
  }

  for (let i = Math.min(position, members.length) - 1; i >= 0; i -= 1) {
    if (isPlayable(members[i], i)) {
      return { kind: 'member', position: i };
    }
  }

  return RESTART;
}

/** The track pair for a music episode, else the skip pair (R39). */
export function transportPairOf(mediumKind: MediumKind): TransportPair {
  return mediumKind === 'music' ? 'track' : 'skip';
}
