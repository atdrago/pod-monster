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
