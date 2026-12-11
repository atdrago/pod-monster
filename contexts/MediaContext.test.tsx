import { captureMessage } from '@sentry/nextjs';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { openDB } from 'idb';
import type { PropsWithChildren } from 'react';
import type { MockInstance } from 'vitest';

import { SettingsProvider, useSettingsContext } from 'contexts/SettingsContext';
import { fetchPodcastEpisodeChapters } from 'rest/fetchPodcastEpisodeChapters';
import type { PodcastEpisode } from 'types/PodcastFeed';

import {
  MediaProvider,
  useMediaContext,
  useMediaPlaybackContext,
} from './MediaContext';

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));

vi.mock('rest/fetchPodcastEpisodeChapters', () => ({
  fetchPodcastEpisodeChapters: vi.fn(),
}));

const DATABASE_NAME = 'pod.monster';
const FEED_URL = 'https://example.com/feed.xml';
const OTHER_FEED_URL = 'https://example.com/other-feed.xml';
const ALBUM_ORDER = { feedUrl: FEED_URL, kind: 'album' as const };
const OTHER_ALBUM_ORDER = { feedUrl: OTHER_FEED_URL, kind: 'album' as const };
const EPISODE: PodcastEpisode = {
  chaptersUrl: 'https://example.com/chapters.json',
  enclosureType: 'audio/mpeg',
  enclosureUrl: 'https://example.com/episode-1.mp3',
  feedAuthor: 'Example Artist',
  feedImage: 'https://example.com/feed.jpg',
  feedMediumKind: 'music',
  feedTitle: 'Example Show',
  feedUrl: FEED_URL,
  identity: 'episode-1',
  image: 'https://example.com/episode-1.jpg',
  title: 'Episode 1',
};
const STANDARD_EPISODE: PodcastEpisode = {
  enclosureType: 'audio/mpeg',
  enclosureUrl: 'https://example.com/podcast-episode-1.mp3',
  feedMediumKind: 'standard',
  feedTitle: 'Other Show',
  feedUrl: OTHER_FEED_URL,
  identity: 'podcast-episode-1',
  title: 'Podcast Episode 1',
};
const SAVED_MEDIA_PLAYER_SETTINGS: Parameters<
  ReturnType<typeof useSettingsContext>['setMediaPlayerSettings']
>[0] = {
  chaptersUrl: null,
  episodeIdentity: 'episode-1',
  episodeImage: null,
  episodeImageDimensions: null,
  episodeTitle: 'Episode 1',
  feedImage: null,
  feedTitle: 'Example Show',
  feedUrl: FEED_URL,
  isMuted: false,
  isTranscriptVisibleAsSubtitle: true,
  playbackRate: 1,
  size: 1,
  src: 'https://example.com/episode-1.mp3',
  srcType: 'audio/mpeg',
  volume: 1,
};
const VERSION_5_MEDIA_PLAYER_SETTINGS = {
  chaptersUrl: null,
  currentTime: 120,
  dateCrawled: 1760000000,
  episodeId: 1234,
  episodeImage: null,
  episodeImageDimensions: null,
  episodeTitle: 'Episode 1',
  feedId: 920666,
  feedImage: null,
  feedTitle: 'Example Show',
  isMuted: false,
  isPaused: true,
  isTranscriptVisibleAsSubtitle: true,
  playbackRate: 1,
  size: 1,
  src: 'https://example.com/episode-1.mp3',
  srcType: 'audio/mpeg',
  volume: 1,
};

function deleteDatabase() {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE_NAME);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

async function createDatabaseWithVersion5PlayerRecord(version: 5 | 6) {
  const database = await openDB(DATABASE_NAME, version, {
    upgrade(upgradeDatabase) {
      upgradeDatabase.createObjectStore('episodeSettings');
      upgradeDatabase.createObjectStore('feedSettings');
      upgradeDatabase.createObjectStore('mediaPlayerSettings');
    },
  });

  await database.put(
    'mediaPlayerSettings',
    VERSION_5_MEDIA_PLAYER_SETTINGS,
    'mediaPlayerSettings',
  );
  await database.put('episodeSettings', { currentTime: 120 }, '1234');
  database.close();
}

/**
 * Saves a player record through the settings, as an earlier visit does. The
 * fields replace the fields of `SAVED_MEDIA_PLAYER_SETTINGS`. With an episode
 * settings item, the function also saves the position of the episode.
 */
async function seedMediaPlayerSettings(
  fields: object,
  episodeSettingsItem?: Parameters<
    ReturnType<typeof useSettingsContext>['setEpisodeSettingsItem']
  >[1],
) {
  const seeded = renderHook(() => useSettingsContext(), {
    wrapper: SettingsProvider,
  });

  await waitFor(() =>
    expect(seeded.result.current.isDoneHydratingFromIdb).toBe(true),
  );

  if (episodeSettingsItem !== undefined) {
    await act(() =>
      seeded.result.current.setEpisodeSettingsItem(
        { episodeIdentity: 'episode-1', feedUrl: FEED_URL },
        episodeSettingsItem,
      ),
    );
  }

  await act(() =>
    seeded.result.current.setMediaPlayerSettings({
      ...SAVED_MEDIA_PLAYER_SETTINGS,
      ...fields,
    }),
  );
  seeded.unmount();
}

async function readEpisodeSettingsKeys() {
  const database = await openDB(DATABASE_NAME);
  const keys = await database.getAllKeys('episodeSettings');

  database.close();

  return keys.map(String);
}

function Providers({ children }: PropsWithChildren) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <SettingsProvider>
        <MediaProvider>{children}</MediaProvider>
      </SettingsProvider>
    </QueryClientProvider>
  );
}

async function renderHydratedContexts() {
  const rendered = renderHook(
    () => ({ media: useMediaContext(), settings: useSettingsContext() }),
    { wrapper: Providers },
  );

  await waitFor(() =>
    expect(rendered.result.current.settings.isDoneHydratingFromIdb).toBe(true),
  );

  return rendered;
}

function waitForDebounce() {
  return act(() => new Promise((resolve) => setTimeout(resolve, 700)));
}

/** The newest handler that the player gave to an action of the Media Session. */
function lastActionHandlerOf(
  setActionHandler: MockInstance<MediaSession['setActionHandler']>,
  action: MediaSessionAction,
) {
  return setActionHandler.mock.calls
    .filter(([callAction]) => callAction === action)
    .at(-1)?.[1];
}

describe('MediaContext', () => {
  beforeEach(async () => {
    await deleteDatabase();
  });

  describe('hydration', () => {
    it('should hydrate the episode and its saved position after a new render', async () => {
      const firstRender = await renderHydratedContexts();

      act(() => {
        firstRender.result.current.media.setFeedUrl(FEED_URL);
        firstRender.result.current.media.setEpisodeIdentity('episode-1');
        firstRender.result.current.media.setEpisodeTitle('Episode 1');
        firstRender.result.current.media.setSrc(
          'https://example.com/episode-1.mp3',
        );
      });
      act(() => {
        firstRender.result.current.media.setMediaPlayerCurrentTime(120);
      });
      await waitForDebounce();
      firstRender.unmount();

      const { result } = await renderHydratedContexts();

      expect(result.current.media.feedUrl).toBe(FEED_URL);
      expect(result.current.media.episodeIdentity).toBe('episode-1');
      expect(result.current.media.episodeTitle).toBe('Episode 1');
      expect(result.current.media.src).toBe(
        'https://example.com/episode-1.mp3',
      );
      expect(result.current.media.currentTime).toBe(120);
      expect(result.current.media.mediaPlayerCurrentTime).toBe(120);
    });

    it('should restore the saved duration of the episode', async () => {
      await seedMediaPlayerSettings({}, { currentTime: 120, duration: 3600 });

      const { result } = await renderHydratedContexts();

      expect(result.current.media.currentTime).toBe(120);
      expect(result.current.media.mediaPlayerCurrentTime).toBe(120);
      expect(result.current.media.duration).toBe(3600);
    });

    it('should restore a duration of 0 for an episode with no saved duration', async () => {
      await seedMediaPlayerSettings({}, { currentTime: 120 });

      const { result } = await renderHydratedContexts();

      expect(result.current.media.mediaPlayerCurrentTime).toBe(120);
      expect(result.current.media.duration).toBe(0);
    });

    it('should restore a paused player from a record that holds `isPaused: false`', async () => {
      // A record of an older build holds the play state.
      await seedMediaPlayerSettings({ isPaused: false });

      const { result } = await renderHydratedContexts();

      expect(result.current.media.episodeIdentity).toBe('episode-1');
      expect(result.current.media.isPaused).toBe(true);
    });

    it('should save no play state in the player record', async () => {
      const firstRender = await renderHydratedContexts();

      await act(() =>
        firstRender.result.current.media.startEpisode({
          episode: STANDARD_EPISODE,
        }),
      );
      await waitForDebounce();
      firstRender.unmount();

      const { result } = await renderHydratedContexts();

      expect(result.current.media.episodeIdentity).toBe(
        STANDARD_EPISODE.identity,
      );
      expect(
        result.current.settings.hydratedMediaPlayerSettings,
      ).not.toHaveProperty('isPaused');
    });

    it('should keep an episode that the visitor chose before hydration ends', async () => {
      const firstRender = await renderHydratedContexts();

      act(() => {
        firstRender.result.current.media.setFeedUrl(FEED_URL);
        firstRender.result.current.media.setEpisodeIdentity('episode-1');
        firstRender.result.current.media.setSrc(
          'https://example.com/episode-1.mp3',
        );
      });
      await waitForDebounce();
      firstRender.unmount();

      const { result } = renderHook(
        () => ({ media: useMediaContext(), settings: useSettingsContext() }),
        { wrapper: Providers },
      );

      expect(result.current.settings.isDoneHydratingFromIdb).toBe(false);

      act(() => {
        result.current.media.setFeedUrl(FEED_URL);
        result.current.media.setEpisodeIdentity('episode-2');
        result.current.media.setSrc('https://example.com/episode-2.mp3');
      });
      await waitFor(() =>
        expect(result.current.settings.isDoneHydratingFromIdb).toBe(true),
      );

      expect(result.current.media.episodeIdentity).toBe('episode-2');
      expect(result.current.media.src).toBe(
        'https://example.com/episode-2.mp3',
      );
    });

    it('should save the medium kind of the episode in the player, and restore it after a new render', async () => {
      const firstRender = await renderHydratedContexts();

      expect(firstRender.result.current.media.mediumKind).toBe('standard');

      act(() => {
        firstRender.result.current.media.setFeedUrl(FEED_URL);
        firstRender.result.current.media.setEpisodeIdentity('song-1');
        firstRender.result.current.media.setMediumKind('music');
        firstRender.result.current.media.setSrc(
          'https://example.com/song-1.mp3',
        );
      });
      await waitForDebounce();
      firstRender.unmount();

      const { result } = await renderHydratedContexts();

      expect(result.current.media.episodeIdentity).toBe('song-1');
      expect(result.current.media.mediumKind).toBe('music');
    });

    it.each([
      ['no medium kind', {}],
      ['a medium kind that this build does not know', { mediumKind: 'video' }],
    ])(
      'should restore a saved player record with %s as standard',
      async (_, mediumKindField) => {
        await seedMediaPlayerSettings(mediumKindField);

        const { result } = await renderHydratedContexts();

        expect(result.current.media.episodeIdentity).toBe('episode-1');
        expect(result.current.media.mediumKind).toBe('standard');
      },
    );

    it('should save the author of the episode in the player, and restore it after a new render', async () => {
      const firstRender = await renderHydratedContexts();

      await act(() =>
        firstRender.result.current.media.startEpisode({ episode: EPISODE }),
      );
      await waitForDebounce();
      firstRender.unmount();

      const { result } = await renderHydratedContexts();

      expect(
        result.current.settings.hydratedMediaPlayerSettings?.feedAuthor,
      ).toBe('Example Artist');
      expect(result.current.media.feedAuthor).toBe('Example Artist');
    });

    it('should save no author for an episode of a show with no author', async () => {
      const firstRender = await renderHydratedContexts();

      await act(() =>
        firstRender.result.current.media.startEpisode({
          episode: STANDARD_EPISODE,
        }),
      );
      await waitForDebounce();
      firstRender.unmount();

      const { result } = await renderHydratedContexts();

      expect(
        result.current.settings.hydratedMediaPlayerSettings,
      ).not.toHaveProperty('feedAuthor');
      expect(result.current.media.feedAuthor).toBeNull();
    });

    it('should hydrate no episode from a version 5 database with a player record', async () => {
      await createDatabaseWithVersion5PlayerRecord(5);

      const { result } = await renderHydratedContexts();

      expect(result.current.media.feedUrl).toBeNull();
      expect(result.current.media.episodeIdentity).toBeNull();
      expect(result.current.media.src).toBeNull();
    });

    it('should hydrate no episode and write no position from a player record with numeric ids', async () => {
      await createDatabaseWithVersion5PlayerRecord(6);

      const { result } = await renderHydratedContexts();

      expect(result.current.media.feedUrl).toBeNull();
      expect(result.current.media.episodeIdentity).toBeNull();

      act(() => {
        result.current.media.setMediaPlayerCurrentTime(50);
      });
      await waitForDebounce();

      const keys = await readEpisodeSettingsKeys();

      expect(keys).toEqual(['1234']);
      expect(
        keys.some((key) => key.includes('undefined') || key.includes('null')),
      ).toBe(false);
    });
  });

  describe('position writes', () => {
    it('should write the position of the episode in the player after the debounce', async () => {
      const { result } = await renderHydratedContexts();

      act(() => {
        result.current.media.setFeedUrl(FEED_URL);
        result.current.media.setEpisodeIdentity('episode-a');
      });
      act(() => {
        result.current.media.setMediaPlayerCurrentTime(42);
      });
      await waitForDebounce();

      expect(
        result.current.settings.getEpisodeSettingsItem({
          episodeIdentity: 'episode-a',
          feedUrl: FEED_URL,
        })?.currentTime,
      ).toBe(42);
    });

    it('should not save the time of episode A under episode B after a switch inside the debounce window', async () => {
      const { result } = await renderHydratedContexts();

      act(() => {
        result.current.media.setFeedUrl(FEED_URL);
        result.current.media.setEpisodeIdentity('episode-a');
      });
      act(() => {
        result.current.media.setMediaPlayerCurrentTime(100);
      });
      act(() => {
        result.current.media.setEpisodeIdentity('episode-b');
      });
      await waitForDebounce();

      expect(
        result.current.settings.getEpisodeSettingsItem({
          episodeIdentity: 'episode-b',
          feedUrl: FEED_URL,
        }),
      ).toBeUndefined();
      expect(
        result.current.settings.getEpisodeSettingsItem({
          episodeIdentity: 'episode-a',
          feedUrl: FEED_URL,
        })?.currentTime,
      ).toBe(100);

      act(() => {
        result.current.media.setCurrentTime(30);
      });
      await waitForDebounce();

      expect(
        result.current.settings.getEpisodeSettingsItem({
          episodeIdentity: 'episode-b',
          feedUrl: FEED_URL,
        })?.currentTime,
      ).toBe(30);
      expect(
        result.current.settings.getEpisodeSettingsItem({
          episodeIdentity: 'episode-a',
          feedUrl: FEED_URL,
        })?.currentTime,
      ).toBe(100);
    });

    it('should write no position when no episode is in the player', async () => {
      const { result } = await renderHydratedContexts();

      act(() => {
        result.current.media.setMediaPlayerCurrentTime(50);
      });
      await waitForDebounce();

      expect(await readEpisodeSettingsKeys()).toEqual([]);
    });
  });

  describe('startEpisode', () => {
    it('should commit the episode to the context before it returns', async () => {
      const { result } = await renderHydratedContexts();
      let mediaAtReturn: ReturnType<typeof useMediaContext> | undefined;

      act(() => {
        result.current.media.startEpisode({
          episode: EPISODE,
          episodeImageDimensions: { height: 600, width: 600 },
          startTime: 42,
        });
        mediaAtReturn = result.current.media;
      });

      expect(mediaAtReturn).toMatchObject({
        chaptersUrl: EPISODE.chaptersUrl,
        currentTime: 42,
        episodeIdentity: EPISODE.identity,
        episodeImage: EPISODE.image,
        episodeImageDimensions: { height: 600, width: 600 },
        episodeTitle: EPISODE.title,
        feedAuthor: EPISODE.feedAuthor,
        feedImage: EPISODE.feedImage,
        feedTitle: EPISODE.feedTitle,
        feedUrl: EPISODE.feedUrl,
        isPaused: false,
        mediaPlayerCurrentTime: 42,
        mediumKind: 'music',
        size: 1,
        src: EPISODE.enclosureUrl,
        srcType: EPISODE.enclosureType,
      });
    });

    it('should fail and clear isStartInFlight when the player has no media element', async () => {
      const { result } = await renderHydratedContexts();
      let startResult:
        | Awaited<ReturnType<typeof result.current.media.startEpisode>>
        | undefined;

      await act(async () => {
        startResult = await result.current.media.startEpisode({
          episode: EPISODE,
        });
      });

      expect(startResult).toMatchObject({ status: 'failed' });
      expect(result.current.media.src).toBe(EPISODE.enclosureUrl);
      expect(result.current.media.isStartInFlight).toBe(false);
    });

    it('should do nothing for an episode with no enclosure URL', async () => {
      const { result } = await renderHydratedContexts();
      let startResult:
        | Awaited<ReturnType<typeof result.current.media.startEpisode>>
        | undefined;

      await act(async () => {
        startResult = await result.current.media.startEpisode({
          episode: { ...EPISODE, enclosureUrl: undefined },
        });
      });

      expect(startResult).toEqual({ status: 'ignored' });
      expect(result.current.media.src).toBeNull();
      expect(result.current.media.isPaused).toBe(true);
    });
  });

  describe('Play order', () => {
    beforeEach(() => {
      vi.mocked(fetchPodcastEpisodeChapters).mockResolvedValue([]);
    });

    it('should give a music episode that is not in the player the album order of its feed before startEpisode returns', async () => {
      const { result } = await renderHydratedContexts();
      let playOrderAtReturn: ReturnType<typeof useMediaContext>['playOrder'] =
        null;

      expect(result.current.media.playOrder).toBeNull();

      act(() => {
        result.current.media.startEpisode({ episode: EPISODE });
        playOrderAtReturn = result.current.media.playOrder;
      });

      expect(playOrderAtReturn).toEqual(ALBUM_ORDER);
    });

    it('should keep the Play order for a resume and for a seek of the episode in the player', async () => {
      const { result } = await renderHydratedContexts();

      await act(() => result.current.media.startEpisode({ episode: EPISODE }));
      // An order that the start rule does not give shows that the start keeps
      // the order.
      act(() => result.current.media.setPlayOrder(OTHER_ALBUM_ORDER));
      await act(() => result.current.media.startEpisode({ episode: EPISODE }));

      expect(result.current.media.playOrder).toEqual(OTHER_ALBUM_ORDER);

      await act(() =>
        result.current.media.startEpisode({ episode: EPISODE, startTime: 30 }),
      );

      expect(result.current.media.currentTime).toBe(30);
      expect(result.current.media.playOrder).toEqual(OTHER_ALBUM_ORDER);
    });

    it('should keep the Play order and the size of the player at a start by the advance', async () => {
      const { result } = await renderHydratedContexts();
      const nextSong: PodcastEpisode = {
        ...EPISODE,
        enclosureUrl: 'https://example.com/episode-2.mp3',
        identity: 'episode-2',
        title: 'Episode 2',
      };

      await act(() => result.current.media.startEpisode({ episode: EPISODE }));
      // An order that the start rule does not give shows that the start keeps
      // the order.
      act(() => {
        result.current.media.setPlayOrder(OTHER_ALBUM_ORDER);
        result.current.media.setSize(2);
      });
      await act(() =>
        result.current.media.startEpisode({
          episode: nextSong,
          isAdvance: true,
        }),
      );

      expect(result.current.media.episodeIdentity).toBe(nextSong.identity);
      expect(result.current.media.src).toBe(nextSong.enclosureUrl);
      expect(result.current.media.playOrder).toEqual(OTHER_ALBUM_ORDER);
      expect(result.current.media.size).toBe(2);
    });

    it('should end an album order at a start of a standard episode', async () => {
      const { result } = await renderHydratedContexts();

      await act(() => result.current.media.startEpisode({ episode: EPISODE }));

      expect(result.current.media.playOrder).toEqual(ALBUM_ORDER);

      await act(() =>
        result.current.media.startEpisode({ episode: STANDARD_EPISODE }),
      );

      expect(result.current.media.episodeIdentity).toBe(
        STANDARD_EPISODE.identity,
      );
      expect(result.current.media.playOrder).toBeNull();
    });

    it('should change no Play order at a start that does nothing', async () => {
      const { result } = await renderHydratedContexts();

      await act(() =>
        result.current.media.startEpisode({
          episode: { ...EPISODE, enclosureUrl: undefined },
        }),
      );

      expect(result.current.media.playOrder).toBeNull();
    });

    it('should end the Play order at a reset', async () => {
      const { result } = await renderHydratedContexts();

      await act(() => result.current.media.startEpisode({ episode: EPISODE }));
      act(() => result.current.media.resetMediaContext());

      expect(result.current.media.playOrder).toBeNull();
    });

    it('should save the Play order, and restore it after a new render', async () => {
      const firstRender = await renderHydratedContexts();

      await act(() =>
        firstRender.result.current.media.startEpisode({ episode: EPISODE }),
      );
      await waitForDebounce();
      firstRender.unmount();

      const { result } = await renderHydratedContexts();

      expect(
        result.current.settings.hydratedMediaPlayerSettings?.playOrder,
      ).toEqual(ALBUM_ORDER);
      expect(result.current.media.episodeIdentity).toBe(EPISODE.identity);
      expect(result.current.media.playOrder).toEqual(ALBUM_ORDER);
    });

    it('should restore a saved Play order over the album order', async () => {
      await seedMediaPlayerSettings({
        mediumKind: 'music',
        playOrder: OTHER_ALBUM_ORDER,
      });

      const { result } = await renderHydratedContexts();

      expect(result.current.media.playOrder).toEqual(OTHER_ALBUM_ORDER);
    });

    it('should save no Play order for a standard episode', async () => {
      const firstRender = await renderHydratedContexts();

      await act(() =>
        firstRender.result.current.media.startEpisode({
          episode: STANDARD_EPISODE,
        }),
      );
      await waitForDebounce();
      firstRender.unmount();

      const { result } = await renderHydratedContexts();

      expect(result.current.media.episodeIdentity).toBe(
        STANDARD_EPISODE.identity,
      );
      expect(
        result.current.settings.hydratedMediaPlayerSettings,
      ).not.toHaveProperty('playOrder');
      expect(result.current.media.playOrder).toBeNull();
    });

    it.each([
      ['null', null],
      ['a string', 'album'],
      ['an album order with no feed URL', { kind: 'album' }],
      [
        'a form that this build does not know',
        { feedUrl: FEED_URL, kind: 'queue', position: 3 },
      ],
      [
        'a list order with no pair, revision, or music flag',
        { feedUrl: FEED_URL, kind: 'list', position: 3 },
      ],
    ])(
      'should restore no Play order and log no event for a saved Play order of %s',
      async (_, playOrder) => {
        await seedMediaPlayerSettings({ playOrder });
        vi.mocked(captureMessage).mockClear();

        const { result } = await renderHydratedContexts();

        expect(result.current.media.episodeIdentity).toBe('episode-1');
        expect(result.current.media.playOrder).toBeNull();
        expect(captureMessage).not.toHaveBeenCalled();
      },
    );

    it('should give a saved music episode with no Play order the album order of its feed', async () => {
      await seedMediaPlayerSettings({ mediumKind: 'music' });

      const { result } = await renderHydratedContexts();

      expect(result.current.media.mediumKind).toBe('music');
      expect(result.current.media.playOrder).toEqual(ALBUM_ORDER);
    });
  });

  describe('playback context', () => {
    beforeEach(() => {
      vi.mocked(fetchPodcastEpisodeChapters).mockResolvedValue([]);
    });

    async function renderPlaybackContexts() {
      const rendered = renderHook(
        () => ({
          media: useMediaContext(),
          playback: useMediaPlaybackContext(),
          settings: useSettingsContext(),
        }),
        { wrapper: Providers },
      );

      await waitFor(() =>
        expect(rendered.result.current.settings.isDoneHydratingFromIdb).toBe(
          true,
        ),
      );

      return rendered;
    }

    function attachAudioElement(
      media: ReturnType<typeof useMediaContext>,
      play: () => Promise<void> = () => Promise.resolve(),
    ) {
      const audioElement = document.createElement('audio');

      vi.spyOn(audioElement, 'play').mockImplementation(play);
      media.audioRef.current = audioElement;

      return audioElement;
    }

    it('should give the episode in the player, its play state, and its Play order', async () => {
      const { result } = await renderPlaybackContexts();

      attachAudioElement(result.current.media);

      await act(async () => {
        await result.current.playback.startEpisode({ episode: EPISODE });
      });

      expect(result.current.playback).toMatchObject({
        episodeIdentity: EPISODE.identity,
        feedUrl: EPISODE.feedUrl,
        isPaused: false,
        isStartInFlight: false,
        playOrder: ALBUM_ORDER,
      });
    });

    it('should give the start flag while a start is in flight', async () => {
      const { result } = await renderPlaybackContexts();

      attachAudioElement(result.current.media, () => new Promise(() => {}));

      act(() => {
        result.current.playback.startEpisode({ episode: STANDARD_EPISODE });
      });

      expect(result.current.playback).toMatchObject({
        episodeIdentity: STANDARD_EPISODE.identity,
        isStartInFlight: true,
      });
    });

    it('should keep the same value when the position of the player changes', async () => {
      const { result } = await renderPlaybackContexts();
      const playbackBefore = result.current.playback;

      act(() => {
        result.current.media.setMediaPlayerCurrentTime(42);
      });

      expect(result.current.media.mediaPlayerCurrentTime).toBe(42);
      expect(result.current.playback).toBe(playbackBefore);
    });

    it('should keep the same value at a save of a position, and start with the newest saved position', async () => {
      const { result } = await renderPlaybackContexts();

      attachAudioElement(result.current.media);

      const { media: mediaBefore, playback: playbackBefore } = result.current;

      await act(() =>
        result.current.settings.setEpisodeSettingsItem(
          {
            episodeIdentity: STANDARD_EPISODE.identity,
            feedUrl: STANDARD_EPISODE.feedUrl,
          },
          { currentTime: 120, duration: 600 },
        ),
      );

      expect(result.current.media.startEpisode).not.toBe(
        mediaBefore.startEpisode,
      );
      expect(result.current.playback).toBe(playbackBefore);

      await act(async () => {
        await playbackBefore.startEpisode({ episode: STANDARD_EPISODE });
      });

      expect(result.current.media.currentTime).toBe(120);
    });

    it('should pause and play with the newest play state through one playPause function', async () => {
      const { result } = await renderPlaybackContexts();
      const audioElement = attachAudioElement(result.current.media);
      const pause = vi.spyOn(audioElement, 'pause');
      const { playPause } = result.current.playback;

      await act(async () => {
        await result.current.playback.startEpisode({
          episode: STANDARD_EPISODE,
        });
      });
      await act(() => playPause());

      expect(result.current.playback.isPaused).toBe(true);
      expect(pause).toHaveBeenCalledOnce();

      await act(() => playPause());

      expect(result.current.playback.isPaused).toBe(false);
      expect(result.current.playback.playPause).toBe(playPause);
    });

    it('should give an empty player with no provider', async () => {
      const { result } = renderHook(() => useMediaPlaybackContext());

      expect(result.current).toMatchObject({
        episodeIdentity: null,
        feedUrl: null,
        isPaused: true,
        isStartInFlight: false,
        playOrder: null,
      });
      await expect(
        result.current.startEpisode({ episode: EPISODE }),
      ).resolves.toEqual({ status: 'ignored' });
    });
  });

  describe('reset', () => {
    it('should clear isStartInFlight with the rest of the player', async () => {
      const { result } = await renderHydratedContexts();

      act(() => result.current.media.setIsStartInFlight(true));
      act(() => result.current.media.resetMediaContext());

      expect(result.current.media.isStartInFlight).toBe(false);
    });

    it('should reset the duration with the rest of the player', async () => {
      const { result } = await renderHydratedContexts();

      act(() => {
        result.current.media.setFeedUrl(FEED_URL);
        result.current.media.setEpisodeIdentity('episode-a');
        result.current.media.setSrc('https://example.com/episode-a.mp3');
        result.current.media.setDuration(3600);
      });
      act(() => result.current.media.resetMediaContext());

      expect(result.current.media.src).toBeNull();
      expect(result.current.media.duration).toBe(0);
    });

    it('should reset the author with the rest of the player', async () => {
      const { result } = await renderHydratedContexts();

      await act(() => result.current.media.startEpisode({ episode: EPISODE }));
      act(() => result.current.media.resetMediaContext());

      expect(result.current.media.feedAuthor).toBeNull();
    });

    it('should reset the medium kind with the rest of the player', async () => {
      const { result } = await renderHydratedContexts();

      act(() => {
        result.current.media.setFeedUrl(FEED_URL);
        result.current.media.setEpisodeIdentity('song-1');
        result.current.media.setMediumKind('music');
        result.current.media.setSrc('https://example.com/song-1.mp3');
      });
      act(() => result.current.media.resetMediaContext());

      expect(result.current.media.mediumKind).toBe('standard');
    });
  });

  describe('Media Session', () => {
    beforeEach(() => {
      vi.mocked(fetchPodcastEpisodeChapters).mockResolvedValue([]);
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('should give a music episode handlers for previoustrack and nexttrack, and null for seekbackward and seekforward', async () => {
      const setActionHandler = vi.spyOn(
        navigator.mediaSession,
        'setActionHandler',
      );
      const { result } = await renderHydratedContexts();

      await act(() => result.current.media.startEpisode({ episode: EPISODE }));

      expect(lastActionHandlerOf(setActionHandler, 'previoustrack')).toEqual(
        expect.any(Function),
      );
      expect(lastActionHandlerOf(setActionHandler, 'nexttrack')).toEqual(
        expect.any(Function),
      );
      expect(lastActionHandlerOf(setActionHandler, 'seekbackward')).toBeNull();
      expect(lastActionHandlerOf(setActionHandler, 'seekforward')).toBeNull();
    });

    it('should give a standard episode handlers for seekbackward and seekforward, and null for previoustrack and nexttrack', async () => {
      const setActionHandler = vi.spyOn(
        navigator.mediaSession,
        'setActionHandler',
      );
      const { result } = await renderHydratedContexts();

      await act(() => result.current.media.startEpisode({ episode: EPISODE }));
      await act(() =>
        result.current.media.startEpisode({ episode: STANDARD_EPISODE }),
      );

      expect(lastActionHandlerOf(setActionHandler, 'seekbackward')).toEqual(
        expect.any(Function),
      );
      expect(lastActionHandlerOf(setActionHandler, 'seekforward')).toEqual(
        expect.any(Function),
      );
      expect(lastActionHandlerOf(setActionHandler, 'previoustrack')).toBeNull();
      expect(lastActionHandlerOf(setActionHandler, 'nexttrack')).toBeNull();
    });

    it('should show the song title, the author as the artist, and the show title as the album for a music episode', async () => {
      const { result } = await renderHydratedContexts();

      await act(() => result.current.media.startEpisode({ episode: EPISODE }));

      await waitFor(() =>
        expect(navigator.mediaSession.metadata?.title).toBe(EPISODE.title),
      );
      expect(navigator.mediaSession.metadata?.artist).toBe('Example Artist');
      expect(navigator.mediaSession.metadata?.album).toBe(EPISODE.feedTitle);
    });

    it('should show an empty artist for a music episode with no author', async () => {
      const { result } = await renderHydratedContexts();

      await act(() =>
        result.current.media.startEpisode({
          episode: { ...EPISODE, feedAuthor: undefined },
        }),
      );

      await waitFor(() =>
        expect(navigator.mediaSession.metadata?.title).toBe(EPISODE.title),
      );
      expect(navigator.mediaSession.metadata?.artist).toBe('');
      expect(navigator.mediaSession.metadata?.album).toBe(EPISODE.feedTitle);
    });

    it('should keep the show title as the title and the episode title as the artist for a standard episode', async () => {
      const { result } = await renderHydratedContexts();

      await act(() =>
        result.current.media.startEpisode({ episode: STANDARD_EPISODE }),
      );

      await waitFor(() =>
        expect(navigator.mediaSession.metadata?.title).toBe(
          STANDARD_EPISODE.feedTitle,
        ),
      );
      expect(navigator.mediaSession.metadata?.artist).toBe(
        STANDARD_EPISODE.title,
      );
    });
  });

  describe('chapters', () => {
    it('should load the chapters of an episode with a chapters URL and no `dateCrawled`', async () => {
      vi.mocked(fetchPodcastEpisodeChapters).mockResolvedValue([
        { startTime: 0, title: 'Introduction' },
      ]);

      const { result } = await renderHydratedContexts();

      act(() => {
        result.current.media.setChaptersUrl(
          'https://example.com/chapters.json',
        );
      });

      await waitFor(() =>
        expect(result.current.media.chapters).toEqual([
          { startTime: 0, title: 'Introduction' },
        ]),
      );
      expect(fetchPodcastEpisodeChapters).toHaveBeenCalledWith(
        'https://example.com/chapters.json',
      );
    });
  });
});
