import type { FeedList, ListEntryPair } from 'types/ListEntry';
import type { PodcastFeed } from 'types/PodcastFeed';

/**
 * An album order: the songs of the album at `feedUrl`, in Track order. The
 * order holds no position. Its position is the place of the song in the
 * player in Track order, because an album holds each song one time.
 */
type AlbumPlayOrder = { feedUrl: string; kind: 'album' };

/**
 * A list order: the entries of the list feed at `feedUrl`, in document order.
 * The order holds a position, not an episode, because a list can hold one
 * episode at two positions (R30). `pair` is the pair of the entry at
 * `position`, and `revision` is the revision of the list that `position`
 * counts in. With a new revision, the order moves to the nearest position of
 * `pair` (R36).
 */
export type ListPlayOrder = Pick<FeedList, 'revision'> &
  Pick<PodcastFeed, 'isMusicList'> & {
    feedUrl: string;
    kind: 'list';
    pair: ListEntryPair;
    position: number;
  };

/**
 * The episode entry of a list page that a start begins the list order at
 * (R27): the list order with no `kind`. A tap on a play row of a list page
 * gives it, and so does the advance for each member of a list order.
 */
export type ListEntryOrigin = Pick<
  ListPlayOrder,
  'feedUrl' | 'isMusicList' | 'pair' | 'position' | 'revision'
>;

/**
 * The Play order of the player (KTD15): the members that the player plays one
 * after the other. The `kind` tells the forms apart.
 */
export type PlayOrder = AlbumPlayOrder | ListPlayOrder;
