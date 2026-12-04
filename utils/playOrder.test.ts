import type { ListEntryPair } from 'types/ListEntry';
import type { ListPlayOrder } from 'types/PlayOrder';
import type { PlayOrderTrack } from 'types/PlayOrderSource';

import {
  albumOrderOf,
  albumOrderPosition,
  isPlayOrder,
  listOrderOf,
  listOrderPositionOn,
  nextPlayOrderStep,
  playOrderOnListSource,
  playOrderOnStart,
  previousPlayOrderStep,
  relocateListOrder,
  transportPairOf,
} from './playOrder';

type Track = Pick<PlayOrderTrack, 'enclosureUrl' | 'identity'>;

const ALBUM_URL = 'https://music.example.com/album.xml';
const OTHER_ALBUM_URL = 'https://music.example.com/other-album.xml';
const SHOW_URL = 'https://shows.example.com/rss.xml';

const SONG_ONE = {
  feedMediumKind: 'music' as const,
  feedUrl: ALBUM_URL,
  identity: 'song-1',
};
const SONG_TWO = { ...SONG_ONE, identity: 'song-2' };
const PODCAST_EPISODE = {
  feedMediumKind: 'standard' as const,
  feedUrl: SHOW_URL,
  identity: 'episode-1',
};

function toEpisodeReference({
  feedUrl,
  identity,
}: {
  feedUrl: string;
  identity: string;
}) {
  return { episodeIdentity: identity, feedUrl };
}

function track(number: number, { hasFile = true } = {}): Track {
  return {
    enclosureUrl: hasFile
      ? `https://media.example.com/${number}.mp3`
      : undefined,
    identity: `song-${number}`,
  };
}

// The 12 songs of an album in Track order. The song at position 2 is song 3.
const ALBUM_TRACKS: Array<Track> = Array.from({ length: 12 }, (_, index) =>
  track(index + 1),
);

const LIST_URL = 'https://lists.example.com/list.xml';
const PAIR_X: ListEntryPair = { feedGuid: 'feed-guid-x', itemGuid: 'item-x' };

function pairAt(position: number): ListEntryPair {
  return { feedGuid: `feed-guid-${position}`, itemGuid: `item-${position}` };
}

// A list of 100 entries whose entry at position 60 is the pair X.
const LIST_PAIRS: Array<ListEntryPair> = Array.from(
  { length: 100 },
  (_, position) => (position === 60 ? PAIR_X : pairAt(position)),
);
const LIST_ORDER: ListPlayOrder = {
  feedUrl: LIST_URL,
  isMusicList: true,
  kind: 'list',
  pair: PAIR_X,
  position: 60,
  revision: 'revision-1',
};
const { kind: _kind, ...LIST_ENTRY } = LIST_ORDER;

const verdictOf = (member: Track) =>
  member.enclosureUrl === undefined ? 'skip' : 'play';
const isPlayable = (member: Track) => member.enclosureUrl !== undefined;

describe('playOrder', () => {
  describe('isPlayOrder', () => {
    it('should accept an album order with a feed URL', () => {
      expect(isPlayOrder({ feedUrl: ALBUM_URL, kind: 'album' })).toBe(true);
    });

    it('should accept a list order with each of its fields', () => {
      expect(isPlayOrder(LIST_ORDER)).toBe(true);
      expect(isPlayOrder({ ...LIST_ORDER, pair: {} })).toBe(true);
      expect(
        isPlayOrder({ ...LIST_ORDER, pair: { feedGuid: 'feed-guid-x' } }),
      ).toBe(true);
    });

    it.each([
      ['no value', undefined],
      ['null', null],
      ['a string', 'album'],
      ['an album order with no feed URL', { kind: 'album' }],
      ['an album order with a numeric feed URL', { feedUrl: 7, kind: 'album' }],
      [
        'a form that this build does not know',
        { feedUrl: ALBUM_URL, kind: 'queue', position: 3 },
      ],
      [
        'a list order with no pair, revision, or music flag',
        { feedUrl: LIST_URL, kind: 'list', position: 3 },
      ],
      ['a list order with no feed URL', { ...LIST_ORDER, feedUrl: undefined }],
      [
        'a list order with a negative position',
        { ...LIST_ORDER, position: -1 },
      ],
      [
        'a list order with a position that is not a whole number',
        { ...LIST_ORDER, position: 1.5 },
      ],
      [
        'a list order with a numeric item guid',
        { ...LIST_ORDER, pair: { feedGuid: 'feed-guid-x', itemGuid: 7 } },
      ],
      ['a list order with a pair of null', { ...LIST_ORDER, pair: null }],
      ['a list order with a numeric revision', { ...LIST_ORDER, revision: 1 }],
      [
        'a list order with a music flag of a string',
        { ...LIST_ORDER, isMusicList: 'true' },
      ],
    ])('should reject %s', (_, value) => {
      expect(isPlayOrder(value)).toBe(false);
    });
  });

  describe('albumOrderOf', () => {
    it('should give a music episode the album order of its feed', () => {
      expect(albumOrderOf(SONG_ONE)).toEqual({
        feedUrl: ALBUM_URL,
        kind: 'album',
      });
    });

    it('should give no order to each other episode', () => {
      expect(albumOrderOf(PODCAST_EPISODE)).toBeNull();
      expect(
        albumOrderOf({ feedMediumKind: 'list', feedUrl: SHOW_URL }),
      ).toBeNull();
    });
  });

  describe('playOrderOnStart', () => {
    it('should give a music episode that is not in the player the album order of its feed', () => {
      const expectedDecision = {
        kind: 'replace',
        order: { feedUrl: ALBUM_URL, kind: 'album' },
      };

      expect(
        playOrderOnStart(undefined, { episode: SONG_TWO, kind: 'episode' }),
      ).toEqual(expectedDecision);
      expect(
        playOrderOnStart(toEpisodeReference(PODCAST_EPISODE), {
          episode: SONG_TWO,
          kind: 'episode',
        }),
      ).toEqual(expectedDecision);
      expect(
        playOrderOnStart(toEpisodeReference(SONG_ONE), {
          episode: SONG_TWO,
          kind: 'episode',
        }),
      ).toEqual(expectedDecision);
    });

    it('should keep the order for a start of the episode in the player', () => {
      expect(
        playOrderOnStart(toEpisodeReference(SONG_ONE), {
          episode: SONG_ONE,
          kind: 'episode',
        }),
      ).toEqual({ kind: 'keep' });
      expect(
        playOrderOnStart(toEpisodeReference(PODCAST_EPISODE), {
          episode: PODCAST_EPISODE,
          kind: 'episode',
        }),
      ).toEqual({ kind: 'keep' });
    });

    it('should not keep the order for an episode with the same identity in another feed', () => {
      expect(
        playOrderOnStart(
          toEpisodeReference({ ...SONG_ONE, feedUrl: OTHER_ALBUM_URL }),
          { episode: SONG_ONE, kind: 'episode' },
        ),
      ).toEqual({
        kind: 'replace',
        order: { feedUrl: ALBUM_URL, kind: 'album' },
      });
    });

    it('should give the list order at the position of a row of a list page, also for a music episode and for the episode in the player', () => {
      const expectedDecision = { kind: 'replace', order: LIST_ORDER };

      expect(
        playOrderOnStart(undefined, {
          kind: 'listEntry',
          listEntry: LIST_ENTRY,
        }),
      ).toEqual(expectedDecision);
      expect(
        playOrderOnStart(toEpisodeReference(SONG_ONE), {
          kind: 'listEntry',
          listEntry: LIST_ENTRY,
        }),
      ).toEqual(expectedDecision);
    });

    it('should end the order at a start of a standard episode', () => {
      expect(
        playOrderOnStart(toEpisodeReference(SONG_ONE), {
          episode: PODCAST_EPISODE,
          kind: 'episode',
        }),
      ).toEqual({ kind: 'clear' });
      expect(
        playOrderOnStart(undefined, {
          episode: PODCAST_EPISODE,
          kind: 'episode',
        }),
      ).toEqual({ kind: 'clear' });
    });
  });

  describe('listOrderOf', () => {
    it('should give the list order at the list entry', () => {
      expect(listOrderOf(LIST_ENTRY)).toEqual(LIST_ORDER);
    });
  });

  describe('listOrderPositionOn', () => {
    it('should give the position of a list order on the page of its list', () => {
      expect(listOrderPositionOn(LIST_ORDER, LIST_URL)).toBe(60);
    });

    it('should give no position on the page of another list, for an album order, and for no order', () => {
      expect(
        listOrderPositionOn(LIST_ORDER, 'https://lists.example.com/other.xml'),
      ).toBeUndefined();
      expect(
        listOrderPositionOn({ feedUrl: LIST_URL, kind: 'album' }, LIST_URL),
      ).toBeUndefined();
      expect(listOrderPositionOn(null, LIST_URL)).toBeUndefined();
    });
  });

  describe('relocateListOrder', () => {
    it('should keep the order when the list has its revision', () => {
      expect(
        relocateListOrder(LIST_ORDER, {
          entries: LIST_PAIRS,
          revision: LIST_ORDER.revision,
        }),
      ).toBe(LIST_ORDER);
    });

    it('should move the order to position 63 after 3 entries at the top of the list', () => {
      const newPairs = [
        pairAt(1000),
        pairAt(1001),
        pairAt(1002),
        ...LIST_PAIRS,
      ];

      expect(
        relocateListOrder(LIST_ORDER, {
          entries: newPairs,
          revision: 'revision-2',
        }),
      ).toEqual({ ...LIST_ORDER, position: 63, revision: 'revision-2' });
    });

    it('should move the order to the nearest position of the pair, and to the earlier one at a tie', () => {
      const nearAfter = LIST_PAIRS.map((pair, position) =>
        position === 10 || position === 62 ? PAIR_X : pair,
      ).toSpliced(60, 1, pairAt(60));
      const tie = nearAfter.toSpliced(58, 1, PAIR_X);

      expect(
        relocateListOrder(LIST_ORDER, {
          entries: nearAfter,
          revision: 'revision-2',
        })?.position,
      ).toBe(62);
      expect(
        relocateListOrder(LIST_ORDER, { entries: tie, revision: 'revision-2' })
          ?.position,
      ).toBe(58);
    });

    it('should give no order when the new list does not hold the pair', () => {
      expect(
        relocateListOrder(LIST_ORDER, {
          entries: LIST_PAIRS.toSpliced(60, 1, pairAt(60)),
          revision: 'revision-2',
        }),
      ).toBeNull();
    });

    it('should tell a pair with no item guid apart from a pair with one', () => {
      const showPair = { feedGuid: PAIR_X.feedGuid };

      expect(
        relocateListOrder(LIST_ORDER, {
          entries: LIST_PAIRS.toSpliced(60, 1, showPair),
          revision: 'revision-2',
        }),
      ).toBeNull();
    });
  });

  describe('playOrderOnListSource', () => {
    const NEW_LIST_WITHOUT_PAIR = {
      entries: LIST_PAIRS.toSpliced(60, 1, pairAt(60)),
      isMusicList: true,
      kind: 'list' as const,
      revision: 'revision-2',
    };

    it('should keep the same order object for a list with the revision of the order', () => {
      expect(
        playOrderOnListSource(
          LIST_ORDER,
          {
            entries: LIST_PAIRS,
            isMusicList: true,
            kind: 'list',
            revision: LIST_ORDER.revision,
          },
          SONG_ONE,
        ),
      ).toBe(LIST_ORDER);
    });

    it('should give a music episode its album order, and a podcast episode no order, when the list no longer holds the pair', () => {
      expect(
        playOrderOnListSource(LIST_ORDER, NEW_LIST_WITHOUT_PAIR, SONG_ONE),
      ).toEqual({ feedUrl: ALBUM_URL, kind: 'album' });
      expect(
        playOrderOnListSource(
          LIST_ORDER,
          NEW_LIST_WITHOUT_PAIR,
          PODCAST_EPISODE,
        ),
      ).toBeNull();
    });

    it('should give the album order or no order when the feed is no longer a list', () => {
      expect(
        playOrderOnListSource(LIST_ORDER, { kind: 'none' }, SONG_ONE),
      ).toEqual({ feedUrl: ALBUM_URL, kind: 'album' });
      expect(
        playOrderOnListSource(LIST_ORDER, { kind: 'none' }, PODCAST_EPISODE),
      ).toBeNull();
    });
  });

  describe('albumOrderPosition', () => {
    it('should give the place of the episode in the tracks', () => {
      expect(albumOrderPosition('song-1', ALBUM_TRACKS)).toBe(0);
      expect(albumOrderPosition('song-3', ALBUM_TRACKS)).toBe(2);
      expect(albumOrderPosition('song-12', ALBUM_TRACKS)).toBe(11);
    });

    it('should give no position when the album does not hold the episode', () => {
      expect(albumOrderPosition('song-13', ALBUM_TRACKS)).toBeUndefined();
      expect(albumOrderPosition('song-1', [])).toBeUndefined();
    });
  });

  describe('nextPlayOrderStep', () => {
    it('should give song 4 after song 3 of 12', () => {
      expect(
        nextPlayOrderStep({ position: 2 }, ALBUM_TRACKS, verdictOf),
      ).toEqual({ kind: 'member', position: 3 });
    });

    it('should give the end after song 12 of 12', () => {
      expect(
        nextPlayOrderStep({ position: 11 }, ALBUM_TRACKS, verdictOf),
      ).toEqual({ kind: 'end' });
    });

    it('should skip each song with no file', () => {
      const tracks = [
        track(1),
        track(2, { hasFile: false }),
        track(3, { hasFile: false }),
      ];

      expect(nextPlayOrderStep({ position: 0 }, tracks, verdictOf)).toEqual({
        kind: 'end',
      });
      expect(
        nextPlayOrderStep({ position: 0 }, [...tracks, track(4)], verdictOf),
      ).toEqual({ kind: 'member', position: 3 });
    });
  });

  describe('previousPlayOrderStep', () => {
    it('should restart the song at a time above 3 seconds', () => {
      expect(
        previousPlayOrderStep(
          { currentTime: 10, position: 2 },
          ALBUM_TRACKS,
          isPlayable,
        ),
      ).toEqual({ kind: 'restart' });
      expect(
        previousPlayOrderStep(
          { currentTime: 3.5, position: 2 },
          ALBUM_TRACKS,
          isPlayable,
        ),
      ).toEqual({ kind: 'restart' });
    });

    it('should give the song before at a time of 3 seconds or less', () => {
      expect(
        previousPlayOrderStep(
          { currentTime: 2, position: 2 },
          ALBUM_TRACKS,
          isPlayable,
        ),
      ).toEqual({ kind: 'member', position: 1 });
      expect(
        previousPlayOrderStep(
          { currentTime: 3, position: 2 },
          ALBUM_TRACKS,
          isPlayable,
        ),
      ).toEqual({ kind: 'member', position: 1 });
    });

    it('should restart the first song', () => {
      expect(
        previousPlayOrderStep(
          { currentTime: 2, position: 0 },
          ALBUM_TRACKS,
          isPlayable,
        ),
      ).toEqual({ kind: 'restart' });
    });

    it('should skip each song with no file before the song in the player', () => {
      const tracks = [track(1), track(2, { hasFile: false }), track(3)];

      expect(
        previousPlayOrderStep(
          { currentTime: 0, position: 2 },
          tracks,
          isPlayable,
        ),
      ).toEqual({ kind: 'member', position: 0 });
      expect(
        previousPlayOrderStep(
          { currentTime: 0, position: 1 },
          [track(1, { hasFile: false }), ...tracks.slice(1)],
          isPlayable,
        ),
      ).toEqual({ kind: 'restart' });
    });
  });

  describe('transportPairOf', () => {
    it('should give the track pair to a music episode', () => {
      expect(transportPairOf('music')).toBe('track');
    });

    it('should give the skip pair to each other episode', () => {
      expect(transportPairOf('standard')).toBe('skip');
      expect(transportPairOf('list')).toBe('skip');
    });
  });
});
