import type { FeedList } from 'types/ListEntry';
import type { PodcastEpisode, PodcastFeed } from 'types/PodcastFeed';

/**
 * One song of an album: the fields that the start function reads, and the
 * fields of Track order.
 */
export type PlayOrderTrack = Pick<
  PodcastEpisode,
  | 'chaptersUrl'
  | 'datePublished'
  | 'enclosureType'
  | 'enclosureUrl'
  | 'episodeNumber'
  | 'feedAuthor'
  | 'feedImage'
  | 'feedMediumKind'
  | 'feedTitle'
  | 'feedUrl'
  | 'identity'
  | 'image'
  | 'seasonNumber'
  | 'title'
>;

/**
 * The source of a list order: the pairs of the list in document order, and
 * the revision of the list (KTD23). The entry pages give the members.
 */
export type ListPlayOrderSource = Pick<FeedList, 'revision'> &
  Pick<PodcastFeed, 'isMusicList'> & {
    entries: FeedList['pairs'];
    kind: 'list';
  };

/**
 * The answer of `GET /api/podcasts/feed` (KTD21): the source of a Play order
 * for one feed. The `kind` tells the forms apart.
 *
 * - `album`: the songs of a music feed, in Track order.
 * - `list`: the pairs and the revision of a list feed.
 * - `none`: the feed gives no Play order.
 */
export type PlayOrderSource =
  | { kind: 'album'; tracks: Array<PlayOrderTrack> }
  | ListPlayOrderSource
  | { kind: 'none' };
