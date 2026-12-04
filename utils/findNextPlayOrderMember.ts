import { isCancelledError, type QueryClient } from '@tanstack/react-query';

import type { StartEpisodeOptions } from 'contexts/MediaContext';
import {
  listEntryPageOffset,
  listEntryPageQueryOptions,
} from 'hooks/useListEntryPage';
import type { ListEntryAnswer } from 'types/ListEntry';
import type { ListEntryOrigin, ListPlayOrder } from 'types/PlayOrder';
import type {
  ListPlayOrderSource,
  PlayOrderSource,
} from 'types/PlayOrderSource';
import { LIST_ENTRY_PAGE_SIZE } from 'utils/listEntryPageSize';
import type { EpisodeReference } from 'utils/paths';
import {
  albumOrderPosition,
  nextPlayOrderStep,
  previousPlayOrderStep,
  PREVIOUS_RESTART_SECONDS,
  relocateListOrder,
} from 'utils/playOrder';

/**
 * One member of a Play order: the episode that the start function starts, and
 * its position in the order. A member of a list order also has its list
 * entry, which moves the list order to it (R27).
 */
type PlayOrderMember = {
  episode: StartEpisodeOptions['episode'];
  kind: 'member';
  listEntry?: ListEntryOrigin;
  position: number;
};

/**
 * The next member of a Play order after a member (R31).
 *
 * - `end`: the source holds no playable member after the member, or the
 *   source does not hold the member.
 * - `unknown`: the scan of a list did not get the data that it needs. A page
 *   request failed, the scan used its limit of requests, or the list no longer
 *   holds the pair of the order.
 */
export type NextPlayOrderMember =
  | { kind: 'end' }
  | PlayOrderMember
  | UnknownMember;

/**
 * The member that Previous starts (R40). `restart` means that Previous starts
 * the member in the player again at 0:00.
 */
export type PreviousPlayOrderMember =
  | { kind: 'restart' }
  | PlayOrderMember
  | UnknownMember;

/**
 * The pages of one revision of a list whose `retry` entries had their one more
 * request (R31). The scan skips a `retry` entry of such a page. The advance
 * keeps one value for the life of the player.
 */
export interface SettledRetryPages {
  offsets: Set<number>;
  revision: string | undefined;
}

/** One scan of a list order for a member (KTD23). */
interface ListScan {
  /**
   * False when the run that asked for the scan is stale. The scan checks it
   * after each request, so a late answer sends no more requests.
   */
  isCurrent: () => boolean;
  /** The list order whose position the scan starts from. */
  order: ListPlayOrder;
  queryClient: QueryClient;
  settledRetryPages: SettledRetryPages;
  source: ListPlayOrderSource;
}

/** The result of a scan that a stale run stopped. */
type StaleScan = { kind: 'stale' };

type UnknownMember = { kind: 'unknown' };

const END: NextPlayOrderMember = { kind: 'end' };
const RESTART: PreviousPlayOrderMember = { kind: 'restart' };
const STALE: StaleScan = { kind: 'stale' };
const UNKNOWN: UnknownMember = { kind: 'unknown' };

/**
 * One scan sends at most this many page requests, one at a time. A run of
 * pages with no playable member stops the scan, and the next scan goes on from
 * the pages that the cache then holds.
 */
const MAX_SCAN_REQUESTS = 4;

/** A song or an entry with no playable file is not a member (R31). */
function isPlayableTrack({
  enclosureUrl,
}: Pick<StartEpisodeOptions['episode'], 'enclosureUrl'>) {
  return enclosureUrl !== undefined && enclosureUrl !== '';
}

/**
 * Finds the next playable member after the episode `episodeIdentity` in the
 * source of its Play order (KTD17). The scan skips a song with no playable
 * file (R31). The function reads only the source that it gets, so a caller
 * that holds the source sends no request.
 */
export function findNextPlayOrderMember(
  source: PlayOrderSource,
  episodeIdentity: EpisodeReference['episodeIdentity'],
): NextPlayOrderMember {
  if (source.kind !== 'album') {
    return END;
  }

  const position = albumOrderPosition(episodeIdentity, source.tracks);

  if (position === undefined) {
    return END;
  }

  const step = nextPlayOrderStep({ position }, source.tracks, isPlayableTrack);

  return step.kind === 'member'
    ? {
        episode: source.tracks[step.position],
        kind: 'member',
        position: step.position,
      }
    : END;
}

/**
 * Finds the member that Previous starts, for the episode `episodeIdentity` at
 * `currentTime` seconds (R40). Above 3 seconds, Previous restarts the episode.
 * Else it starts the nearest playable song before the episode. At the first
 * playable song, and when the source does not hold the episode, Previous
 * restarts the episode.
 */
export function findPreviousPlayOrderMember(
  source: PlayOrderSource,
  episodeIdentity: EpisodeReference['episodeIdentity'],
  currentTime: number,
): PreviousPlayOrderMember {
  if (source.kind !== 'album') {
    return RESTART;
  }

  const position = albumOrderPosition(episodeIdentity, source.tracks);

  if (position === undefined) {
    return RESTART;
  }

  const step = previousPlayOrderStep(
    { currentTime, position },
    source.tracks,
    isPlayableTrack,
  );

  return step.kind === 'member'
    ? {
        episode: source.tracks[step.position],
        kind: 'member',
        position: step.position,
      }
    : RESTART;
}

/**
 * Whether the source holds a position after the episode `episodeIdentity`
 * (R40). A later song with no playable file counts, because only the scan
 * skips it. False when the source does not hold the episode.
 */
export function hasLaterPlayOrderPosition(
  source: PlayOrderSource,
  episodeIdentity: EpisodeReference['episodeIdentity'],
): boolean {
  if (source.kind !== 'album') {
    return false;
  }

  const position = albumOrderPosition(episodeIdentity, source.tracks);

  return position !== undefined && position < source.tracks.length - 1;
}

function isRetrySettled(
  { offsets, revision }: SettledRetryPages,
  order: Pick<ListPlayOrder, 'revision'>,
  offset: number,
): boolean {
  return revision === order.revision && offsets.has(offset);
}

function settleRetryPage(
  settledRetryPages: SettledRetryPages,
  order: Pick<ListPlayOrder, 'revision'>,
  offset: number,
): void {
  if (settledRetryPages.revision !== order.revision) {
    settledRetryPages.revision = order.revision;
    settledRetryPages.offsets.clear();
  }

  settledRetryPages.offsets.add(offset);
}

/**
 * The scan of a list order from its position in the direction `step` (KTD23).
 * The scan reads each later position through the query of its page, so the
 * list page and the player share each answer. It skips a show entry, an
 * unavailable entry, and an episode with no playable file (R31). A page with a
 * `retry` entry gets one more request, and the scan then skips each `retry`
 * entry of that page.
 *
 * The scan sends no request for a page that the cache holds. It sends one
 * request at a time, and at most `MAX_SCAN_REQUESTS` requests.
 */
async function scanListOrder(
  { isCurrent, order, queryClient, settledRetryPages, source }: ListScan,
  step: -1 | 1,
): Promise<{ kind: 'none' } | PlayOrderMember | StaleScan | UnknownMember> {
  // The list page and a reload can give a newer list than the list of the
  // order. The scan then counts from the position of the pair in that list.
  const scanOrder = relocateListOrder(order, source);

  if (scanOrder === null) {
    return UNKNOWN;
  }

  let requestCount = 0;
  let position = scanOrder.position + step;

  while (position >= 0 && position < source.entries.length) {
    const offset = listEntryPageOffset(position);
    const pageQueryOptions = listEntryPageQueryOptions({
      offset,
      pairs: source.entries.slice(offset, offset + LIST_ENTRY_PAGE_SIZE),
      revision: scanOrder.revision,
    });
    const answers: Array<ListEntryAnswer> | undefined =
      queryClient.getQueryData(pageQueryOptions.queryKey);
    const answer = answers?.at(position - offset);
    const isRecheck =
      answer?.state === 'retry' &&
      !isRetrySettled(settledRetryPages, scanOrder, offset);

    if (answers === undefined || isRecheck) {
      if (requestCount >= MAX_SCAN_REQUESTS) {
        return UNKNOWN;
      }

      requestCount += 1;

      try {
        // The scan sends one request at a time, and each answer decides the
        // next request. A recheck asks again for a page that the cache holds.
        await queryClient.fetchQuery(
          isRecheck ? { ...pageQueryOptions, staleTime: 0 } : pageQueryOptions,
        );
      } catch (error) {
        // A page request stops when the visitor leaves the list page, also a
        // request that the scan waits for. The scan then asks again, and the
        // new request counts.
        if (isCancelledError(error) && isCurrent()) {
          continue;
        }

        // A failed recheck counts as the one more request. A page that did not
        // load leaves the scan with no data.
        if (!isRecheck) {
          return isCurrent() ? UNKNOWN : STALE;
        }
      }

      if (isRecheck) {
        settleRetryPage(settledRetryPages, scanOrder, offset);
      }

      if (!isCurrent()) {
        return STALE;
      }

      continue;
    }

    if (answer?.state === 'episode' && isPlayableTrack(answer.episode)) {
      return {
        episode: answer.episode,
        kind: 'member',
        listEntry: {
          feedUrl: scanOrder.feedUrl,
          isMusicList: scanOrder.isMusicList,
          pair: source.entries[position],
          position,
          revision: scanOrder.revision,
        },
        position,
      };
    }

    position += step;
  }

  return { kind: 'none' };
}

/**
 * Finds the next playable member after the position of a list order (R31,
 * KTD23). `stale` means that the run that asked for the scan became stale
 * before the scan ended.
 */
export async function findNextListMember(
  scan: ListScan,
): Promise<NextPlayOrderMember | StaleScan> {
  const result = await scanListOrder(scan, 1);

  return result.kind === 'none' ? END : result;
}

/**
 * Finds the member that Previous starts in a list order, at `currentTime`
 * seconds of the member in the player (R40). Above 3 seconds, Previous
 * restarts the member. Else it starts the nearest playable member before the
 * position, by the rules of the next member. With no such member, Previous
 * restarts the member.
 */
export async function findPreviousListMember(
  scan: ListScan,
  currentTime: number,
): Promise<PreviousPlayOrderMember | StaleScan> {
  if (currentTime > PREVIOUS_RESTART_SECONDS) {
    return RESTART;
  }

  const result = await scanListOrder(scan, -1);

  return result.kind === 'none' ? RESTART : result;
}

/**
 * Whether a list order has a position after its position (R40). True while
 * the source does not tell, for example before the move to a new revision.
 */
export function hasLaterListPosition(
  source: PlayOrderSource,
  order: Pick<ListPlayOrder, 'position' | 'revision'>,
): boolean {
  if (source.kind !== 'list' || source.revision !== order.revision) {
    return true;
  }

  return order.position < source.entries.length - 1;
}
