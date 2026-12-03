import type { PodcastEpisode, PodcastFeed } from 'types/PodcastFeed';
import type { MediumKind } from 'utils/mediumKind';

/**
 * The part of a feed that the words of a show page or a list page read
 * (KTD12). A feed with no `isMusicList` is not a `musicL` list.
 */
type WordsFeed = Pick<PodcastFeed, 'mediumKind'> &
  Partial<Pick<PodcastFeed, 'isMusicList'>>;

/** The words of an episode, by the medium kind of its show (KTD12). */
interface EpisodeWords {
  artworkAltText: string;
  loadFailureText: string;
  pauseLabel: string;
  playLabel: string;
}

const PODCAST_EPISODE_WORDS: EpisodeWords = {
  artworkAltText: 'Podcast episode or chapter artwork',
  loadFailureText: 'Failed to load episode. Press play to retry.',
  pauseLabel: 'Pause podcast',
  playLabel: 'Play podcast',
};

const SONG_WORDS: EpisodeWords = {
  artworkAltText: 'Song or chapter artwork',
  loadFailureText: 'Failed to load song. Press play to retry.',
  pauseLabel: 'Pause song',
  playLabel: 'Play song',
};

/** The words of a list page that have no podcast form. */
export const LIST_WORDS = {
  emptyList: 'This list has no entries yet.',
  retryRow: "Couldn't load this one. Press to try again.",
  unavailableRow: 'Unavailable',
};

/** The heading of the rows of a show page or a list page. */
export function getRowsHeading({ isMusicList, mediumKind }: WordsFeed): string {
  return mediumKind === 'music' || (mediumKind === 'list' && isMusicList)
    ? 'Songs'
    : 'Episodes';
}

/** The alt text of the cover of a show page or a list page. */
export function getCoverAltText({
  isMusicList,
  mediumKind,
  title,
}: WordsFeed & Pick<PodcastFeed, 'title'>): string {
  switch (mediumKind) {
    case 'music':
      return `Album artwork for "${title}"`;
    case 'list':
      return isMusicList
        ? `Playlist artwork for "${title}"`
        : `List artwork for "${title}"`;
    default:
      return `Podcast artwork for "${title}"`;
  }
}

/**
 * The number line of an episode page. A song shows its track and no disc. A
 * number of 0 does not show. Returns `undefined` when no number shows.
 */
export function getEpisodeNumberText({
  episodeNumber,
  feedMediumKind,
  seasonNumber,
}: Pick<PodcastEpisode, 'episodeNumber' | 'feedMediumKind' | 'seasonNumber'>):
  | string
  | undefined {
  if (feedMediumKind === 'music') {
    return episodeNumber ? `Track ${episodeNumber}` : undefined;
  }

  const parts = [
    seasonNumber ? `Season ${seasonNumber}` : undefined,
    episodeNumber ? `Episode ${episodeNumber}` : undefined,
  ].filter((part) => part !== undefined);

  return parts.length > 0 ? parts.join(', ') : undefined;
}

/**
 * The words of an episode. An episode of a `music` show is a song (KTD16).
 * Each other episode keeps the podcast words.
 */
export function getEpisodeWords(mediumKind: MediumKind): EpisodeWords {
  return mediumKind === 'music' ? SONG_WORDS : PODCAST_EPISODE_WORDS;
}
