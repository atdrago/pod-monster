import type { PodcastEpisode } from 'types/PodcastFeed';

/**
 * An episode is at its end when less than this time is left of its saved
 * duration (KTD24).
 */
const END_TIME_LEFT_IN_SECONDS = 1;

/**
 * Returns the time, in seconds, at which an episode that is not in the player
 * starts. A given start time wins, for example the time of a share link. Else
 * a music episode starts at 0 (R37), and so does an episode at its end
 * (KTD24). Each other episode starts at its saved position, else at 0.
 */
export function getEpisodeStartTime({
  feedMediumKind,
  savedCurrentTime,
  savedDuration,
  startTime,
}: Pick<PodcastEpisode, 'feedMediumKind'> & {
  savedCurrentTime?: number;
  savedDuration?: number;
  startTime?: number;
}): number {
  if (startTime !== undefined) {
    return startTime;
  }

  if (feedMediumKind === 'music' || savedCurrentTime === undefined) {
    return 0;
  }

  // A saved duration of 0 is not a known duration, so it gives no end.
  const isAtEnd =
    savedDuration !== undefined &&
    savedDuration > 0 &&
    savedDuration - savedCurrentTime < END_TIME_LEFT_IN_SECONDS;

  return isAtEnd ? 0 : savedCurrentTime;
}
