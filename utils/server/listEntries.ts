import 'server-only';

import { createHash } from 'node:crypto';

import { captureMessage } from '@sentry/nextjs';
import type { PodcastNs } from 'feedsmith';

import type { ListEntryPair } from 'types/ListEntry';

// R3. The largest real list of the research of the native app holds 2,085
// entries.
const MAX_LIST_ENTRIES = 5000;

// A guid is an identity, so a cut guid names another item. A longer guid makes
// the entry malformed.
const MAX_ITEM_GUID_LENGTH = 512;

// `podcast:guid` is a UUIDv5. A `feedGuid` of another shape can never resolve.
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Applies the malformed rule of KTD2 to the guids of one entry. The `feedGuid`
 * must be a UUID after a trim and a change to lower case. The trimmed
 * `itemGuid` must have 512 characters or fewer. A malformed entry gives an
 * empty pair.
 */
export function toListEntryPair(
  feedGuid: unknown,
  itemGuid: unknown,
): ListEntryPair {
  const normalizedFeedGuid =
    typeof feedGuid === 'string' ? feedGuid.trim().toLowerCase() : '';
  const trimmedItemGuid = typeof itemGuid === 'string' ? itemGuid.trim() : '';

  if (
    !UUID_PATTERN.test(normalizedFeedGuid) ||
    trimmedItemGuid.length > MAX_ITEM_GUID_LENGTH
  ) {
    return {};
  }

  return trimmedItemGuid === ''
    ? { feedGuid: normalizedFeedGuid }
    : { feedGuid: normalizedFeedGuid, itemGuid: trimmedItemGuid };
}

/**
 * Gives the pairs of the `podcast:remoteItem` children of `<channel>` (R2,
 * R3). feedsmith gives only the direct children of the channel, so a remote
 * item of a podroll is never an entry. Each item up to the limit gives one
 * pair, so a repeat and a malformed item keep their positions.
 */
export function toListEntryPairs(
  remoteItems:
    | ReadonlyArray<Pick<PodcastNs.RemoteItem, 'feedGuid' | 'itemGuid'>>
    | undefined,
): Array<ListEntryPair> {
  if (remoteItems === undefined) {
    return [];
  }

  const pairs = remoteItems
    .slice(0, MAX_LIST_ENTRIES)
    .map(({ feedGuid, itemGuid }) => toListEntryPair(feedGuid, itemGuid));

  // A list feed URL can hold a subscriber token, so the event holds no URL.
  if (remoteItems.length > MAX_LIST_ENTRIES) {
    captureMessage('list_entries_truncated', {
      extra: { keptCount: pairs.length, rawCount: remoteItems.length },
      level: 'warning',
    });
  }

  return pairs;
}

/**
 * The list revision of KTD3: the SHA-256 hex of the ordered `feedGuid` and
 * `itemGuid` of each pair. A JSON array for each pair keeps an absent field
 * apart from the next field.
 */
export function computeListRevision(
  pairs: ReadonlyArray<ListEntryPair>,
): string {
  const hash = createHash('sha256');

  for (const { feedGuid, itemGuid } of pairs) {
    hash.update(`${JSON.stringify([feedGuid ?? null, itemGuid ?? null])}\n`);
  }

  return hash.digest('hex');
}
