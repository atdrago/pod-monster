import type { PodcastEpisode } from 'types/PodcastFeed';

type TrackOrderEpisode = Pick<PodcastEpisode, 'episodeNumber' | 'seasonNumber'>;

// A missing disc or track number sorts after each real number. Two missing
// numbers are equal. The comparator tests for equality before it subtracts,
// because Infinity minus Infinity is NaN.
const MISSING_NUMBER = Number.POSITIVE_INFINITY;

/**
 * Sorts the songs of an album in Track order (R17): by disc (`seasonNumber`),
 * then by track (`episodeNumber`). A song with no track comes after the
 * numbered songs of its disc. The sort is stable, so the source order breaks a
 * tie. The function returns a new array.
 *
 * The publish date is not a key. Some album feeds give track 1 the newest date
 * and others the oldest, but they list their songs in album order.
 */
export function sortByTrackOrder<TEpisode extends TrackOrderEpisode>(
  episodes: ReadonlyArray<TEpisode>,
): Array<TEpisode> {
  // TODO: Use `toSorted` when each supported browser has it. #539 removed it
  // from the client code.
  return [...episodes].sort(compareTrackOrder);
}

function compareTrackOrder(
  left: TrackOrderEpisode,
  right: TrackOrderEpisode,
): number {
  const leftDisc = left.seasonNumber ?? MISSING_NUMBER;
  const rightDisc = right.seasonNumber ?? MISSING_NUMBER;

  if (leftDisc !== rightDisc) {
    return leftDisc - rightDisc;
  }

  const leftTrack = left.episodeNumber ?? MISSING_NUMBER;
  const rightTrack = right.episodeNumber ?? MISSING_NUMBER;

  if (leftTrack !== rightTrack) {
    return leftTrack - rightTrack;
  }

  return 0;
}
