import type { PodcastEpisode } from 'types/PodcastFeed';

type TrackOrderEpisode = Pick<
  PodcastEpisode,
  'datePublished' | 'episodeNumber' | 'seasonNumber'
>;

// A missing disc or track number sorts after each real number. Infinity is
// equal to itself, so two missing numbers go on to the next key.
const MISSING_NUMBER = Number.POSITIVE_INFINITY;

/**
 * Sorts the songs of an album in Track order (R17): by disc (`seasonNumber`),
 * then by track (`episodeNumber`). A song with no track comes after the
 * numbered songs of its disc, oldest first, and a missing date is 0. The sort
 * is stable, so the source order breaks a tie. The function returns a new
 * array.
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

  return (left.datePublished ?? 0) - (right.datePublished ?? 0);
}
