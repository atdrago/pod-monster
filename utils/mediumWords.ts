import type { PodcastEpisode, PodcastFeed } from 'types/PodcastFeed';
import type { MediumKind } from 'utils/mediumKind';
import type { PagePlayState } from 'utils/pagePlayControl';
import type { PlayRowMark } from 'utils/playRow';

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

/**
 * The names of the track controls of the player. Only a music episode has
 * these controls (R39).
 */
export const TRACK_CONTROL_WORDS = {
  nextLabel: 'Next song',
  previousLabel: 'Previous song',
};

/**
 * The play state of a play row, for a screen reader (R49). The mark shows
 * the control, so the pause mark means that the episode plays. A row with no
 * mark has no state.
 */
const PLAY_ROW_STATE_WORDS: Record<PlayRowMark, string | undefined> = {
  load: 'Loading',
  none: undefined,
  pause: 'Playing',
  play: 'Paused',
};

/**
 * The name of the info link of a play row, which opens the episode page
 * (R44).
 */
export function getPlayRowInfoLabel({ isTrack }: { isTrack: boolean }): string {
  return isTrack ? 'Go to Song' : 'Go to Episode';
}

/** The play state of a play row with this mark (R49). */
export function getPlayRowStateText(mark: PlayRowMark): string | undefined {
  return PLAY_ROW_STATE_WORDS[mark];
}

/** The heading of the rows of a show page or a list page. */
export function getRowsHeading({
  isMusicList,
  mediumKind,
}: WordsFeed): string | undefined {
  // The owner removed the heading of an album and of a playlist (2026-12-03).
  return mediumKind === 'music' || (mediumKind === 'list' && isMusicList)
    ? undefined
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

const TRACK_COUNT_FORMAT = new Intl.NumberFormat('en-US');

/**
 * The first line of the share preview of a `musicL` list: the author and the
 * number of tracks. A share card shows no author and no count by itself. Each
 * other page gives no line.
 */
export function getShareSummary({
  author,
  isMusicList,
  mediumKind,
  trackCount,
}: WordsFeed & Pick<PodcastFeed, 'author'> & { trackCount: number }):
  | string
  | undefined {
  if (mediumKind !== 'list' || isMusicList !== true) {
    return undefined;
  }

  const trackCountText = `${TRACK_COUNT_FORMAT.format(trackCount)} ${trackCount === 1 ? 'track' : 'tracks'}`;

  return author
    ? `${getAuthorLine({ author, isMusicList, mediumKind })} · ${trackCountText}`
    : trackCountText;
}

/**
 * The author line of the header of a show page. The page of a list names its
 * author as the maker of a playlist or a list. Each other page shows the
 * author alone.
 */
export function getAuthorLine({
  author,
  isMusicList,
  mediumKind,
}: WordsFeed & Required<Pick<PodcastFeed, 'author'>>): string {
  if (mediumKind !== 'list') {
    return author;
  }

  return isMusicList === true
    ? `A Playlist by ${author}`
    : `A List by ${author}`;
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

/**
 * The name of the link of the player to the list page of its list order
 * (R50).
 */
export function getListLinkText({
  isMusicList,
}: Pick<PodcastFeed, 'isMusicList'>): string {
  return isMusicList ? 'Go to Playlist' : 'Go to List';
}

/**
 * The word on the Play button of a list page or an album page. A start that
 * loads keeps the word "Play" next to the spinner.
 */
export function getPagePlayButtonText(state: PagePlayState): string {
  return state === 'pause' ? 'Pause' : 'Play';
}

/**
 * The name of the Play button of a list page or an album page. The name adds
 * the title of the show to the word on the button.
 */
export function getPagePlayButtonLabel({
  state,
  title,
}: Pick<PodcastFeed, 'title'> & { state: PagePlayState }): string {
  switch (state) {
    case 'loading':
      return 'Loading';
    case 'pause':
      return `Pause "${title}"`;
    default:
      return `Play "${title}"`;
  }
}
