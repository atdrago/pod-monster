import { createHash } from 'node:crypto';

import { captureMessage } from '@sentry/nextjs';
import type { PodcastNs } from 'feedsmith';

import {
  computeListRevision,
  toListEntryPair,
  toListEntryPairs,
} from './listEntries';

vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }));

const FEED_GUID_A = '917393e3-1b1e-5cef-ace4-edaa54e1f810';
const FEED_GUID_B = 'c3b51d93-52b8-5a1c-a9b4-03c3b5e2f6b0';
const ITEM_GUID = 'episode-1';

describe('listEntries', () => {
  afterEach(() => {
    vi.mocked(captureMessage).mockClear();
  });

  describe('toListEntryPair', () => {
    it('should keep a UUID feedGuid and an itemGuid', () => {
      expect(toListEntryPair(FEED_GUID_A, ITEM_GUID)).toEqual({
        feedGuid: FEED_GUID_A,
        itemGuid: ITEM_GUID,
      });
    });

    it('should trim the feedGuid and change it to lower case', () => {
      expect(
        toListEntryPair(` ${FEED_GUID_A.toUpperCase()}\n`, undefined),
      ).toEqual({ feedGuid: FEED_GUID_A });
    });

    it('should trim the itemGuid, with no change of case', () => {
      expect(toListEntryPair(FEED_GUID_A, '  Episode-ABC ')).toEqual({
        feedGuid: FEED_GUID_A,
        itemGuid: 'Episode-ABC',
      });
    });

    it('should give a pair with no itemGuid for a blank itemGuid', () => {
      expect(toListEntryPair(FEED_GUID_A, '   ')).toStrictEqual({
        feedGuid: FEED_GUID_A,
      });
    });

    it.each([
      ['a feedGuid that is not a UUID', 'not-a-uuid', ITEM_GUID],
      ['a feedGuid with no dashes', FEED_GUID_A.replaceAll('-', ''), ITEM_GUID],
      ['an empty feedGuid', '', ITEM_GUID],
      ['no feedGuid', undefined, ITEM_GUID],
      ['a feedGuid that is not text', 42, ITEM_GUID],
      ['an itemGuid with 513 characters', FEED_GUID_A, 'x'.repeat(513)],
    ])('should give an empty pair for %s', (_, feedGuid, itemGuid) => {
      expect(toListEntryPair(feedGuid, itemGuid)).toStrictEqual({});
    });

    it('should keep an itemGuid with 512 characters', () => {
      expect(toListEntryPair(FEED_GUID_A, 'x'.repeat(512))).toEqual({
        feedGuid: FEED_GUID_A,
        itemGuid: 'x'.repeat(512),
      });
    });
  });

  describe('toListEntryPairs', () => {
    it('should give one pair for each item in document order, with its repeats', () => {
      expect(
        toListEntryPairs([
          { feedGuid: FEED_GUID_A, itemGuid: ITEM_GUID },
          { feedGuid: FEED_GUID_B },
          { feedGuid: FEED_GUID_A, itemGuid: ITEM_GUID },
        ]),
      ).toEqual([
        { feedGuid: FEED_GUID_A, itemGuid: ITEM_GUID },
        { feedGuid: FEED_GUID_B },
        { feedGuid: FEED_GUID_A, itemGuid: ITEM_GUID },
      ]);
    });

    it('should give an empty pair at the position of a malformed item', () => {
      expect(
        toListEntryPairs([
          { feedGuid: FEED_GUID_A, itemGuid: ITEM_GUID },
          { feedGuid: 'not-a-uuid', itemGuid: ITEM_GUID },
          { feedGuid: FEED_GUID_B, itemGuid: 'x'.repeat(513) },
          { feedGuid: FEED_GUID_B },
        ]),
      ).toStrictEqual([
        { feedGuid: FEED_GUID_A, itemGuid: ITEM_GUID },
        {},
        {},
        { feedGuid: FEED_GUID_B },
      ]);
    });

    it('should give no pairs for no items', () => {
      expect(toListEntryPairs(undefined)).toEqual([]);
      expect(toListEntryPairs([])).toEqual([]);
    });

    it('should keep the first 5,000 of 5,001 items and log list_entries_truncated with the two counts', () => {
      const items = Array.from({ length: 5001 }, (_, i) => ({
        feedGuid: FEED_GUID_A,
        itemGuid: `episode-${i}`,
      }));

      const pairs = toListEntryPairs(items);

      expect(pairs).toHaveLength(5000);
      expect(pairs[4999]).toEqual({
        feedGuid: FEED_GUID_A,
        itemGuid: 'episode-4999',
      });
      expect(captureMessage).toHaveBeenCalledTimes(1);
      expect(captureMessage).toHaveBeenCalledWith('list_entries_truncated', {
        extra: { keptCount: 5000, rawCount: 5001 },
        level: 'warning',
      });
    });

    it('should log nothing for 5,000 items', () => {
      const items = Array.from({ length: 5000 }, () => ({
        feedGuid: FEED_GUID_A,
      }));

      expect(toListEntryPairs(items)).toHaveLength(5000);
      expect(captureMessage).not.toHaveBeenCalled();
    });
  });

  describe('computeListRevision', () => {
    const PAIRS = [
      { feedGuid: FEED_GUID_A, itemGuid: ITEM_GUID },
      { feedGuid: FEED_GUID_B },
      {},
    ];

    it('should give the SHA-256 hex of no pairs for an empty list', () => {
      expect(computeListRevision([])).toBe(
        createHash('sha256').update('').digest('hex'),
      );
    });

    it('should give a 64-character hex revision', () => {
      expect(computeListRevision(PAIRS)).toMatch(/^[0-9a-f]{64}$/);
    });

    it('should give one revision for two equal lists', () => {
      expect(computeListRevision(PAIRS)).toBe(
        computeListRevision(PAIRS.map((pair) => ({ ...pair }))),
      );
    });

    it('should give another revision for another order', () => {
      expect(computeListRevision(PAIRS)).not.toBe(
        computeListRevision(PAIRS.toReversed()),
      );
    });

    it('should give another revision when an itemGuid moves to the next pair', () => {
      expect(
        computeListRevision([
          { feedGuid: FEED_GUID_A, itemGuid: ITEM_GUID },
          { feedGuid: FEED_GUID_B },
        ]),
      ).not.toBe(
        computeListRevision([
          { feedGuid: FEED_GUID_A },
          { feedGuid: FEED_GUID_B, itemGuid: ITEM_GUID },
        ]),
      );
    });

    it('should give the same revision when only a feedUrl or a title of an item changes', () => {
      const firstItems: Array<PodcastNs.RemoteItem> = [
        {
          feedGuid: FEED_GUID_A,
          feedUrl: 'https://example.com/a.xml',
          itemGuid: ITEM_GUID,
          title: 'First title',
        },
      ];
      const changedItems: Array<PodcastNs.RemoteItem> = [
        {
          feedGuid: FEED_GUID_A,
          feedUrl: 'https://example.com/moved.xml',
          itemGuid: ITEM_GUID,
          title: 'Second title',
        },
      ];

      expect(computeListRevision(toListEntryPairs(changedItems))).toBe(
        computeListRevision(toListEntryPairs(firstItems)),
      );
    });
  });
});
