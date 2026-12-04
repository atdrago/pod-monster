import type { PlayOrder } from 'types/PlayOrder';

import {
  getPlayerMark,
  getPlayRowMark,
  getPlayRowPress,
  hasPlayableFile,
  isPlayRow,
  isTrackRow,
} from './playRow';

const FEED_URL = 'https://example.com/feed.xml';
const LIST_FEED_URL = 'https://example.com/list.xml';
const OTHER_LIST_FEED_URL = 'https://example.com/other-list.xml';
const EPISODE = {
  enclosureUrl: 'https://example.com/episode-1.mp3',
  feedUrl: FEED_URL,
  identity: 'episode-1',
};
const PLAYER = {
  episodeIdentity: EPISODE.identity,
  feedUrl: FEED_URL,
  isPaused: false,
  isStartInFlight: false,
  playOrder: null,
};
// Episode 1 plays from position 5 of the list, and the list holds it at
// position 40 too.
const LIST_ORDER: PlayOrder = {
  feedUrl: LIST_FEED_URL,
  isMusicList: false,
  kind: 'list',
  pair: { feedGuid: 'feed-guid-1', itemGuid: 'episode-1' },
  position: 5,
  revision: 'revision-1',
};
const LIST_PLAYER = { ...PLAYER, playOrder: LIST_ORDER };
const ROW_5 = { feedUrl: LIST_FEED_URL, position: 5 };
const ROW_40 = { feedUrl: LIST_FEED_URL, position: 40 };

describe('playRow', () => {
  describe('isPlayRow', () => {
    it('should make each episode entry of a list page a play row, for each medium of its show', () => {
      expect(isPlayRow({ isListEntry: true, showMediumKind: 'standard' })).toBe(
        true,
      );
      expect(isPlayRow({ isListEntry: true, showMediumKind: 'music' })).toBe(
        true,
      );
      expect(isPlayRow({ isListEntry: true, showMediumKind: undefined })).toBe(
        true,
      );
    });

    it('should make each song row of an album page a play row, and no row of another show', () => {
      expect(isPlayRow({ isListEntry: false, showMediumKind: 'music' })).toBe(
        true,
      );
      expect(
        isPlayRow({ isListEntry: false, showMediumKind: 'standard' }),
      ).toBe(false);
      expect(isPlayRow({ isListEntry: false, showMediumKind: 'list' })).toBe(
        false,
      );
      expect(isPlayRow({ isListEntry: false, showMediumKind: undefined })).toBe(
        false,
      );
    });
  });

  describe('isTrackRow', () => {
    it('should make a row a track when its show is a music show', () => {
      expect(isTrackRow({ isMusicList: false, showMediumKind: 'music' })).toBe(
        true,
      );
      expect(isTrackRow({ showMediumKind: 'music' })).toBe(true);
    });

    it('should make a row a track when its list is a music list', () => {
      expect(
        isTrackRow({ isMusicList: true, showMediumKind: 'standard' }),
      ).toBe(true);
      expect(isTrackRow({ isMusicList: true, showMediumKind: undefined })).toBe(
        true,
      );
    });

    it('should not make a row a track in each other case', () => {
      expect(
        isTrackRow({ isMusicList: false, showMediumKind: 'standard' }),
      ).toBe(false);
      expect(isTrackRow({ isMusicList: false, showMediumKind: 'list' })).toBe(
        false,
      );
      expect(isTrackRow({ showMediumKind: undefined })).toBe(false);
    });
  });

  describe('hasPlayableFile', () => {
    it('should give true for an episode with an enclosure, and false for an episode with none', () => {
      expect(hasPlayableFile(EPISODE)).toBe(true);
      expect(hasPlayableFile({ enclosureUrl: undefined })).toBe(false);
    });
  });

  describe('getPlayRowMark', () => {
    it('should give the pause mark while the episode in the player plays', () => {
      expect(getPlayRowMark({ episode: EPISODE, player: PLAYER })).toBe(
        'pause',
      );
    });

    it('should give the play mark while the episode in the player is paused', () => {
      expect(
        getPlayRowMark({
          episode: EPISODE,
          player: { ...PLAYER, isPaused: true },
        }),
      ).toBe('play');
    });

    it('should give the load mark while a start is in flight, also when the player is paused', () => {
      expect(
        getPlayRowMark({
          episode: EPISODE,
          player: { ...PLAYER, isPaused: true, isStartInFlight: true },
        }),
      ).toBe('load');
    });

    it('should give no mark to a row of another episode, or of the same guid in another feed', () => {
      expect(
        getPlayRowMark({
          episode: { ...EPISODE, identity: 'episode-2' },
          player: PLAYER,
        }),
      ).toBe('none');
      expect(
        getPlayRowMark({
          episode: { ...EPISODE, feedUrl: 'https://example.com/other.xml' },
          player: PLAYER,
        }),
      ).toBe('none');
      expect(
        getPlayRowMark({
          episode: EPISODE,
          player: {
            ...PLAYER,
            episodeIdentity: null,
            feedUrl: null,
            isStartInFlight: true,
          },
        }),
      ).toBe('none');
    });

    it('should give the mark only to the row at the position of the order, on the list page of the order', () => {
      expect(
        getPlayRowMark({
          episode: EPISODE,
          listEntry: ROW_5,
          player: LIST_PLAYER,
        }),
      ).toBe('pause');
      expect(
        getPlayRowMark({
          episode: EPISODE,
          listEntry: ROW_40,
          player: LIST_PLAYER,
        }),
      ).toBe('none');
    });

    it('should give the mark to each row of the episode in the player on another list page, and with no list order', () => {
      expect(
        getPlayRowMark({
          episode: EPISODE,
          listEntry: { ...ROW_40, feedUrl: OTHER_LIST_FEED_URL },
          player: LIST_PLAYER,
        }),
      ).toBe('pause');
      expect(
        getPlayRowMark({ episode: EPISODE, listEntry: ROW_40, player: PLAYER }),
      ).toBe('pause');
      expect(
        getPlayRowMark({
          episode: EPISODE,
          listEntry: ROW_40,
          player: {
            ...PLAYER,
            playOrder: { feedUrl: LIST_FEED_URL, kind: 'album' },
          },
        }),
      ).toBe('pause');
    });
  });

  describe('getPlayerMark', () => {
    it('should give the pause mark while the episode plays, and the play mark while it is paused', () => {
      expect(getPlayerMark(PLAYER)).toBe('pause');
      expect(getPlayerMark({ ...PLAYER, isPaused: true })).toBe('play');
    });

    it('should give the load mark while a start is in flight', () => {
      expect(
        getPlayerMark({ ...PLAYER, isPaused: true, isStartInFlight: true }),
      ).toBe('load');
    });

    it('should give no mark while the player holds no episode', () => {
      expect(
        getPlayerMark({
          ...PLAYER,
          episodeIdentity: null,
          isStartInFlight: true,
        }),
      ).toBe('none');
    });
  });

  describe('getPlayRowPress', () => {
    it('should toggle the episode in the player, while it plays and while it is paused', () => {
      expect(getPlayRowPress({ episode: EPISODE, player: PLAYER })).toBe(
        'toggle',
      );
      expect(
        getPlayRowPress({
          episode: EPISODE,
          player: { ...PLAYER, isPaused: true },
        }),
      ).toBe('toggle');
    });

    it('should start the episode of a row that is not in the player', () => {
      expect(
        getPlayRowPress({
          episode: { ...EPISODE, identity: 'episode-2' },
          player: PLAYER,
        }),
      ).toBe('start');
      expect(
        getPlayRowPress({
          episode: EPISODE,
          player: { ...PLAYER, episodeIdentity: null, feedUrl: null },
        }),
      ).toBe('start');
    });

    it('should do nothing while a start is in flight, for the row in the player and for each other row', () => {
      const player = { ...PLAYER, isStartInFlight: true };

      expect(getPlayRowPress({ episode: EPISODE, player })).toBe('ignore');
      expect(
        getPlayRowPress({
          episode: { ...EPISODE, identity: 'episode-2' },
          player,
        }),
      ).toBe('ignore');
    });

    it('should toggle the row at the position of the order, and move the order at another row of the episode in the player, on the list page of the order', () => {
      expect(
        getPlayRowPress({
          episode: EPISODE,
          listEntry: ROW_5,
          player: LIST_PLAYER,
        }),
      ).toBe('toggle');
      expect(
        getPlayRowPress({
          episode: EPISODE,
          listEntry: ROW_40,
          player: LIST_PLAYER,
        }),
      ).toBe('move');
      expect(
        getPlayRowPress({
          episode: EPISODE,
          listEntry: ROW_40,
          player: { ...LIST_PLAYER, isPaused: true },
        }),
      ).toBe('move');
    });

    it('should toggle a row of the episode in the player on another list page', () => {
      expect(
        getPlayRowPress({
          episode: EPISODE,
          listEntry: { ...ROW_40, feedUrl: OTHER_LIST_FEED_URL },
          player: LIST_PLAYER,
        }),
      ).toBe('toggle');
    });

    it('should not start an episode with no playable file', () => {
      expect(
        getPlayRowPress({
          episode: {
            ...EPISODE,
            enclosureUrl: undefined,
            identity: 'episode-2',
          },
          player: PLAYER,
        }),
      ).toBe('ignore');
    });
  });
});
