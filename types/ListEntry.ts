import type { PodcastEpisode, PodcastFeed } from 'types/PodcastFeed';

/**
 * The guids of one entry of a list feed. A pair with no `feedGuid` is a
 * malformed entry. A pair with no `itemGuid` names a show.
 */
export interface ListEntryPair {
  feedGuid?: string;
  itemGuid?: string;
}

/**
 * The entries of a list feed, in document order, with their repeats.
 */
export interface FeedList {
  pairs: Array<ListEntryPair>;
  /** The SHA-256 hex of the ordered pairs. */
  revision: string;
}

/**
 * The show of a show entry, from the feed row of Podcast Index. The `url` is
 * the normalized feed URL of the row, the same as in the show page address.
 */
export type ListEntryShow = Pick<
  PodcastFeed,
  'author' | 'image' | 'mediumKind' | 'title' | 'url'
>;

/**
 * The episode of an episode entry: the fields that an episode row shows and
 * that the start of play reads.
 */
export type ListEntryEpisode = Pick<
  PodcastEpisode,
  | 'chaptersUrl'
  | 'datePublished'
  | 'duration'
  | 'enclosureType'
  | 'enclosureUrl'
  | 'episodeType'
  | 'explicit'
  | 'feedAuthor'
  | 'feedImage'
  | 'feedMediumKind'
  | 'feedTitle'
  | 'feedUrl'
  | 'identity'
  | 'image'
  | 'title'
>;

/**
 * The answer for one entry (R5). An `unavailable` answer is final. A `retry`
 * answer means that the lookup failed or did not end, and the entry can ask
 * again.
 */
export type ListEntryAnswer =
  | { episode: ListEntryEpisode; state: 'episode' }
  | { show: ListEntryShow; state: 'show' }
  | { state: 'unavailable' }
  | { state: 'retry' };

/**
 * The answer of `POST /api/podcasts/list-entries`: one answer for each pair,
 * in the order of the pairs.
 */
export interface ListEntriesResponse {
  entries: Array<ListEntryAnswer>;
}
