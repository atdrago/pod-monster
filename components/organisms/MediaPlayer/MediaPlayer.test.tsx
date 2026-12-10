import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { LazyMotion, MotionGlobalConfig, domAnimation } from 'framer-motion';
import { usePathname } from 'next/navigation';
import type { PropsWithChildren } from 'react';
import { commands, page, userEvent } from 'vitest/browser';

import { MediaProvider, useMediaContext } from 'contexts/MediaContext';
import { SettingsProvider, useSettingsContext } from 'contexts/SettingsContext';
import { usePlayEpisodeAt } from 'hooks/usePlayEpisodeAt';
import { playOrderSourceQueryOptions } from 'rest/fetchPlayOrderSource';
import type { ListPlayOrder, PlayOrder } from 'types/PlayOrder';
import type { PlayOrderSource } from 'types/PlayOrderSource';
import type { PodcastEpisode } from 'types/PodcastFeed';
import { decodeBase64UrlSegment, decodeFeedUrlSegment } from 'utils/base64Url';
import type { MediumKind } from 'utils/mediumKind';
import { getEpisodePath, getPodcastPath } from 'utils/paths';

import { MediaPlayer } from './MediaPlayer';

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: vi.fn(),
}));

const DATABASE_NAME = 'pod.monster';
const FEED_URL = 'https://example.com/members/feed.xml?token=Secret123';
const EPISODE_IDENTITY = 'tag:example.com,2026:episode/1?part=a&lang=fr ü';
const EPISODE_TITLE = 'Episode 1';
const FEED_TITLE = 'Example Show';
const SILENT_AUDIO_DURATION_IN_SECONDS = 30;
const LIST_FEED_URL = 'https://example.com/lists/list.xml?token=Secret123';
const LIST_PAIR = { feedGuid: 'feed-guid-1', itemGuid: EPISODE_IDENTITY };
const LIST_REVISION = 'revision-1';

/** A list order at the one entry of the list, the episode in the player. */
function createListOrder({
  isMusicList,
}: Pick<ListPlayOrder, 'isMusicList'>): ListPlayOrder {
  return {
    feedUrl: LIST_FEED_URL,
    isMusicList,
    kind: 'list',
    pair: LIST_PAIR,
    position: 0,
    revision: LIST_REVISION,
  };
}

function deleteDatabase() {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE_NAME);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

function Providers({ children }: PropsWithChildren) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <SettingsProvider>
        <MediaProvider>
          {children}
          <MediaPlayer />
        </MediaProvider>
      </SettingsProvider>
    </QueryClientProvider>
  );
}

async function renderMediaPlayerWithEpisode(
  pathname: string,
  episodeIdentity = EPISODE_IDENTITY,
) {
  vi.mocked(usePathname).mockReturnValue(pathname);

  const rendered = renderHook(
    () => ({ media: useMediaContext(), settings: useSettingsContext() }),
    { wrapper: Providers },
  );

  await waitFor(() =>
    expect(rendered.result.current.settings.isDoneHydratingFromIdb).toBe(true),
  );

  act(() => {
    const { media } = rendered.result.current;

    media.setFeedUrl(FEED_URL);
    media.setEpisodeIdentity(episodeIdentity);
    media.setEpisodeTitle(EPISODE_TITLE);
    media.setSrc('data:audio/mpeg;base64,');
    media.setSize(2);
  });

  return rendered;
}

/**
 * Returns a silent 8-bit mono WAV file. With this file, the player shows a
 * duration and the feed title, and not the title of a load error.
 */
function createSilentWavBuffer(durationInSeconds: number) {
  const sampleRate = 8000;
  const dataSize = sampleRate * durationInSeconds;
  const view = new DataView(new ArrayBuffer(44 + dataSize));

  const writeText = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeText(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  writeText(36, 'data');
  view.setUint32(40, dataSize, true);

  return view.buffer;
}

function createSilentWavUrl(durationInSeconds: number) {
  return URL.createObjectURL(
    new Blob([createSilentWavBuffer(durationInSeconds)], { type: 'audio/wav' }),
  );
}

/**
 * Chromium loads a `blob:` URL also with `preload="none"`, but it loads a
 * `data:` URL only at Play, as it does an `https:` URL. Thus, a test of the
 * requests before Play uses this URL.
 */
function createSilentWavDataUrl(durationInSeconds: number) {
  return `data:audio/wav;base64,${createSilentWavBase64(durationInSeconds)}`;
}

function createSilentWavBase64(durationInSeconds: number) {
  const binary = Array.from(
    new Uint8Array(createSilentWavBuffer(durationInSeconds)),
    (byte) => String.fromCharCode(byte),
  ).join('');

  return btoa(binary);
}

const START_FEED_URL = 'https://example.com/feed.xml';

interface PendingPlay {
  element: HTMLMediaElement;
  reject: (reason: unknown) => void;
  resolve: () => void;
}

/**
 * Replaces `play()` of each media element. The file does not really start in
 * the test browser, so each call stays pending until the test settles it.
 *
 * A real `play()` loads the file of an element with `preload="none"`. The stub
 * sets `preload` to `auto`, and Chromium then starts the load with no
 * `emptied` event and no `loadstart` event. The stub does not call `load()`,
 * because some tests count those calls.
 */
function stubMediaElementPlay() {
  const pendingPlays: Array<PendingPlay> = [];
  const play = vi
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockImplementation(function (this: HTMLMediaElement) {
      this.preload = 'auto';

      return new Promise<void>((resolve, reject) => {
        pendingPlays.push({ element: this, reject, resolve });
      });
    });

  return { pendingPlays, play };
}

/** Fires `playing` and resolves each pending `play()` of the element. */
async function startPlayback(
  element: HTMLMediaElement,
  pendingPlays: Array<PendingPlay>,
) {
  await act(async () => {
    element.dispatchEvent(new Event('playing'));

    for (const pendingPlay of pendingPlays) {
      if (pendingPlay.element === element) {
        pendingPlay.resolve();
      }
    }
  });
}

function createEpisode(identity: string) {
  return {
    enclosureType: 'audio/wav',
    enclosureUrl: createSilentWavUrl(SILENT_AUDIO_DURATION_IN_SECONDS),
    feedMediumKind: 'standard',
    feedTitle: FEED_TITLE,
    feedUrl: START_FEED_URL,
    identity,
    title: `Title of ${identity}`,
  } satisfies PodcastEpisode;
}

function getAudioElement() {
  return document.querySelector('audio')!;
}

async function waitForMetadata(enclosureUrl: string) {
  await waitFor(() => {
    const audioElement = getAudioElement();

    expect(audioElement.src).toBe(enclosureUrl);
    expect(audioElement.readyState).toBeGreaterThanOrEqual(
      HTMLMediaElement.HAVE_METADATA,
    );
  });

  return getAudioElement();
}

type MediaContextValue = ReturnType<typeof useMediaContext>;

type StartEpisodePromise = ReturnType<MediaContextValue['startEpisode']>;

type RenderedPosition = Pick<
  MediaContextValue,
  'episodeIdentity' | 'mediaPlayerCurrentTime'
>;

async function renderPlayerWithTwoEpisodes({
  renderedPositions,
}: { renderedPositions?: Array<RenderedPosition> } = {}) {
  vi.mocked(usePathname).mockReturnValue('/');

  const episodeA = createEpisode('episode-a');
  const episodeB = createEpisode('episode-b');
  const rendered = renderHook(
    () => {
      const media = useMediaContext();

      renderedPositions?.push({
        episodeIdentity: media.episodeIdentity,
        mediaPlayerCurrentTime: media.mediaPlayerCurrentTime,
      });

      return {
        media,
        playEpisodeA: usePlayEpisodeAt({ episode: episodeA }),
        playEpisodeB: usePlayEpisodeAt({ episode: episodeB }),
        settings: useSettingsContext(),
      };
    },
    { wrapper: Providers },
  );

  await waitFor(() =>
    expect(rendered.result.current.settings.isDoneHydratingFromIdb).toBe(true),
  );

  return { ...rendered, episodeA, episodeB };
}

function toEpisodeReference({
  feedUrl,
  identity,
}: Pick<PodcastEpisode, 'feedUrl' | 'identity'>) {
  return { episodeIdentity: identity, feedUrl };
}

function waitForDebounce() {
  return act(() => new Promise((resolve) => setTimeout(resolve, 700)));
}

/**
 * The screenshot takes this frame and not the root of the player, because the
 * shadow of the player falls outside the root.
 *
 * The sentinel of the player sits 17px below the player. In the pinned frame,
 * the short scroll container clips the sentinel, so the player pins to the
 * bottom of the container.
 */
function PlayerFrame({
  className,
  isPinned,
}: {
  className?: string;
  isPinned: boolean;
}) {
  if (isPinned) {
    return (
      <div style={{ height: 240, overflowY: 'auto', scrollbarWidth: 'none' }}>
        <div style={{ height: 1000 }} />
        <MediaPlayer className={className} />
      </div>
    );
  }

  return (
    <div style={{ paddingBottom: 32 }}>
      <MediaPlayer className={className} />
    </div>
  );
}

/**
 * The source of the list of the list order in the frame. The list holds one
 * entry, so the player sends no request for the entries.
 */
const FRAME_LIST_SOURCE: PlayOrderSource = {
  entries: [LIST_PAIR],
  isMusicList: true,
  kind: 'list',
  revision: LIST_REVISION,
};

/**
 * The source of the album of the song in the frame. The song is not the last
 * song, so Next is on.
 */
const FRAME_ALBUM_SOURCE: PlayOrderSource = {
  kind: 'album',
  tracks: [
    {
      feedMediumKind: 'music',
      feedTitle: FEED_TITLE,
      feedUrl: FEED_URL,
      identity: EPISODE_IDENTITY,
      title: EPISODE_TITLE,
    },
    {
      feedMediumKind: 'music',
      feedTitle: FEED_TITLE,
      feedUrl: FEED_URL,
      identity: 'song-2',
      title: 'Song 2',
    },
  ],
};

async function renderMediaPlayerFrame({
  className,
  isPinned = false,
  mediumKind = 'standard',
  playOrder,
  size,
}: {
  className?: string;
  isPinned?: boolean;
  mediumKind?: MediumKind;
  playOrder?: PlayOrder;
  size: 1 | 2;
}) {
  vi.mocked(usePathname).mockReturnValue('/');

  const queryClient = new QueryClient();

  // The cache holds the source of the album and of the list, so the player
  // sends no request.
  queryClient.setQueryData(
    playOrderSourceQueryOptions(FEED_URL).queryKey,
    FRAME_ALBUM_SOURCE,
  );
  queryClient.setQueryData(
    playOrderSourceQueryOptions(LIST_FEED_URL).queryKey,
    FRAME_LIST_SOURCE,
  );

  const rendered = renderHook(
    () => ({ media: useMediaContext(), settings: useSettingsContext() }),
    {
      wrapper: ({ children }: PropsWithChildren) => (
        <QueryClientProvider client={queryClient}>
          <SettingsProvider>
            <LazyMotion features={domAnimation}>
              <MediaProvider>
                {children}
                <PlayerFrame className={className} isPinned={isPinned} />
              </MediaProvider>
            </LazyMotion>
          </SettingsProvider>
        </QueryClientProvider>
      ),
    },
  );

  await waitFor(() =>
    expect(rendered.result.current.settings.isDoneHydratingFromIdb).toBe(true),
  );

  act(() => {
    const { media } = rendered.result.current;

    media.setFeedTitle(FEED_TITLE);
    media.setFeedUrl(FEED_URL);
    media.setEpisodeIdentity(EPISODE_IDENTITY);
    media.setEpisodeTitle(EPISODE_TITLE);
    media.setSrc(createSilentWavUrl(SILENT_AUDIO_DURATION_IN_SECONDS));
    // The player loads no file before Play. As after a restore, the duration
    // of the context gives the time labels and the range their values.
    media.setDuration(SILENT_AUDIO_DURATION_IN_SECONDS);
    media.setSize(size);
    media.setMediumKind(mediumKind);

    if (mediumKind === 'music') {
      media.setPlayOrder({ feedUrl: FEED_URL, kind: 'album' });
    }

    if (playOrder !== undefined) {
      media.setPlayOrder(playOrder);
    }
  });

  expect(await screen.findByText('00:00:30')).toBeInTheDocument();
  expect(screen.getByText(FEED_TITLE)).toBeInTheDocument();

  return screen.getByRole('complementary').parentElement;
}

describe('MediaPlayer', () => {
  beforeEach(async () => {
    await deleteDatabase();
  });

  it('should give back the feed URL and the identity after the route decode of the episode path', () => {
    const [, feeds, feedSegment, episodes, episodeSegment] = getEpisodePath({
      episodeIdentity: EPISODE_IDENTITY,
      feedUrl: FEED_URL,
    }).split('/');

    expect([feeds, episodes]).toEqual(['feeds', 'episodes']);
    expect(decodeFeedUrlSegment(feedSegment)).toBe(FEED_URL);
    expect(decodeBase64UrlSegment(episodeSegment)).toBe(EPISODE_IDENTITY);
  });

  it('should mark the episode in the player as the episode of the page on its episode path', async () => {
    await renderMediaPlayerWithEpisode(
      getEpisodePath({ episodeIdentity: EPISODE_IDENTITY, feedUrl: FEED_URL }),
    );

    expect(await screen.findByText(EPISODE_TITLE)).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: EPISODE_TITLE }),
    ).not.toBeInTheDocument();
  });

  it('should link to the episode in the player from another page', async () => {
    await renderMediaPlayerWithEpisode('/');

    expect(
      await screen.findByRole('link', { name: EPISODE_TITLE }),
    ).toHaveAttribute(
      'href',
      getEpisodePath({ episodeIdentity: EPISODE_IDENTITY, feedUrl: FEED_URL }),
    );
  });

  it('should link to the episode in the player from the page of an episode whose path starts with its path', async () => {
    const playerEpisodePath = getEpisodePath({
      episodeIdentity: 'abc',
      feedUrl: FEED_URL,
    });
    const pageEpisodePath = getEpisodePath({
      episodeIdentity: 'abcd',
      feedUrl: FEED_URL,
    });

    expect(pageEpisodePath.startsWith(playerEpisodePath)).toBe(true);

    await renderMediaPlayerWithEpisode(pageEpisodePath, 'abc');

    expect(
      await screen.findByRole('link', { name: EPISODE_TITLE }),
    ).toHaveAttribute('href', playerEpisodePath);
  });

  describe('list link', () => {
    const listPath = getPodcastPath({ feedUrl: LIST_FEED_URL });

    beforeEach(() => {
      // Each request of the player stays pending, so no request leaves the
      // test.
      vi.stubGlobal(
        'fetch',
        vi.fn(() => new Promise<Response>(() => {})),
      );
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    async function renderMediaPlayerWithPlayOrder(
      pathname: string,
      playOrder: PlayOrder | null,
    ) {
      const rendered = await renderMediaPlayerWithEpisode(pathname);

      act(() => rendered.result.current.media.setPlayOrder(playOrder));

      expect(await screen.findByText(EPISODE_TITLE)).toBeInTheDocument();

      return rendered;
    }

    it('should link to the list page with "Go to Playlist" for the list order of a musicL list', async () => {
      await renderMediaPlayerWithPlayOrder(
        '/',
        createListOrder({ isMusicList: true }),
      );

      expect(
        screen.getByRole('link', { name: 'Go to Playlist' }),
      ).toHaveAttribute('href', listPath);
      expect(
        screen.queryByRole('link', { name: 'Go to List' }),
      ).not.toBeInTheDocument();
    });

    it('should link to the list page with "Go to List" for the list order of each other list', async () => {
      await renderMediaPlayerWithPlayOrder(
        '/',
        createListOrder({ isMusicList: false }),
      );

      expect(screen.getByRole('link', { name: 'Go to List' })).toHaveAttribute(
        'href',
        listPath,
      );
      expect(
        screen.queryByRole('link', { name: 'Go to Playlist' }),
      ).not.toBeInTheDocument();
    });

    it('should show the list link and no episode link on the page of the episode in the player', async () => {
      await renderMediaPlayerWithPlayOrder(
        getEpisodePath({
          episodeIdentity: EPISODE_IDENTITY,
          feedUrl: FEED_URL,
        }),
        createListOrder({ isMusicList: true }),
      );

      expect(
        screen.getByRole('link', { name: 'Go to Playlist' }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('link', { name: EPISODE_TITLE }),
      ).not.toBeInTheDocument();
    });

    it('should show no list link on the list page of the order', async () => {
      await renderMediaPlayerWithPlayOrder(
        listPath,
        createListOrder({ isMusicList: true }),
      );

      expect(
        screen.getByRole('link', { name: EPISODE_TITLE }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('link', { name: /^Go to/ }),
      ).not.toBeInTheDocument();
    });

    it('should show the list link on the list page of another list', async () => {
      await renderMediaPlayerWithPlayOrder(
        getPodcastPath({ feedUrl: 'https://example.com/lists/other.xml' }),
        createListOrder({ isMusicList: true }),
      );

      expect(
        screen.getByRole('link', { name: 'Go to Playlist' }),
      ).toHaveAttribute('href', listPath);
    });

    it('should show no list link with an album order', async () => {
      await renderMediaPlayerWithPlayOrder('/', {
        feedUrl: FEED_URL,
        kind: 'album',
      });

      expect(
        screen.queryByRole('link', { name: /^Go to/ }),
      ).not.toBeInTheDocument();
    });

    it('should show no list link with no order', async () => {
      await renderMediaPlayerWithPlayOrder('/', null);

      expect(
        screen.queryByRole('link', { name: /^Go to/ }),
      ).not.toBeInTheDocument();
    });

    it('should show no list link in the small player', async () => {
      const { result } = await renderMediaPlayerWithPlayOrder(
        '/',
        createListOrder({ isMusicList: true }),
      );

      act(() => result.current.media.setSize(1));

      await waitFor(() =>
        expect(
          screen.queryByRole('link', { name: 'Go to Playlist' }),
        ).not.toBeInTheDocument(),
      );
    });
  });

  describe('medium words', () => {
    it('should read "Play podcast" for an episode of a standard show', async () => {
      await renderMediaPlayerWithEpisode('/');

      expect(await screen.findByLabelText('Play podcast')).toBeInTheDocument();
    });

    it('should read "Play song" for a song', async () => {
      const { result } = await renderMediaPlayerWithEpisode('/');

      act(() => result.current.media.setMediumKind('music'));

      expect(await screen.findByLabelText('Play song')).toBeInTheDocument();
      expect(screen.queryByLabelText('Play podcast')).not.toBeInTheDocument();
    });

    it('should read "Play song" for a song that a new render restores', async () => {
      const firstRender = await renderMediaPlayerWithEpisode('/');

      act(() => firstRender.result.current.media.setMediumKind('music'));
      await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
      firstRender.unmount();

      const { result } = renderHook(() => useSettingsContext(), {
        wrapper: Providers,
      });

      await waitFor(() =>
        expect(result.current.isDoneHydratingFromIdb).toBe(true),
      );

      expect(await screen.findByLabelText('Play song')).toBeInTheDocument();
    });

    it.each([
      ['standard', '⚠️ Failed to load episode. Press play to retry.'],
      ['music', '⚠️ Failed to load song. Press play to retry.'],
    ] as const)(
      'should show the load failure of the medium kind %s',
      async (mediumKind, loadFailureText) => {
        const { result } = await renderMediaPlayerWithEpisode('/');

        act(() => {
          result.current.media.setFeedTitle(FEED_TITLE);
          result.current.media.setMediumKind(mediumKind);
          result.current.media.setDidError(true);
        });

        expect(await screen.findByText(loadFailureText)).toBeInTheDocument();
      },
    );
  });

  describe('track controls', () => {
    it('should show "Previous song" and "Next song", and no skip button and no speed control, for a song', async () => {
      const { result } = await renderMediaPlayerWithEpisode('/');

      act(() => result.current.media.setMediumKind('music'));

      expect(
        await screen.findByRole('button', { name: 'Previous song' }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Next song' }),
      ).toBeInTheDocument();
      expect(screen.queryByLabelText('Rewind 15 seconds')).toBeNull();
      expect(screen.queryByLabelText('Skip 30 seconds')).toBeNull();
      expect(screen.queryByRole('combobox')).toBeNull();
    });

    it('should show the two skip buttons and the speed control, and no track control, for a standard episode', async () => {
      await renderMediaPlayerWithEpisode('/');

      expect(
        await screen.findByRole('button', { name: 'Rewind 15 seconds' }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Skip 30 seconds' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('combobox')).toBeInTheDocument();
      expect(screen.queryByLabelText('Previous song')).toBeNull();
      expect(screen.queryByLabelText('Next song')).toBeNull();
    });

    it('should turn Next and Previous off for a song with no Play order', async () => {
      const { result } = await renderMediaPlayerWithEpisode('/');

      act(() => {
        result.current.media.setFeedTitle(FEED_TITLE);
        result.current.media.setMediumKind('music');
      });

      expect(
        await screen.findByRole('button', { name: 'Previous song' }),
      ).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Next song' })).toBeDisabled();
    });
  });

  describe('start of an episode', () => {
    let playStub: ReturnType<typeof stubMediaElementPlay>;

    beforeEach(() => {
      playStub = stubMediaElementPlay();
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('should start an episode at its saved position', async () => {
      const { episodeB, result } = await renderPlayerWithTwoEpisodes();

      await act(() =>
        result.current.settings.setEpisodeSettingsItem(
          toEpisodeReference(episodeB),
          { currentTime: 12, duration: 30 },
        ),
      );
      act(() => {
        result.current.playEpisodeB();
      });

      const audioElement = await waitForMetadata(episodeB.enclosureUrl);

      await waitFor(() => expect(audioElement.currentTime).toBe(12));
      expect(result.current.media.currentTime).toBe(12);
      expect(result.current.media.mediaPlayerCurrentTime).toBe(12);
    });

    it('should start an episode at a given time', async () => {
      const { episodeB, result } = await renderPlayerWithTwoEpisodes();

      await act(() =>
        result.current.settings.setEpisodeSettingsItem(
          toEpisodeReference(episodeB),
          { currentTime: 12, duration: 30 },
        ),
      );
      act(() => {
        result.current.playEpisodeB(5);
      });

      const audioElement = await waitForMetadata(episodeB.enclosureUrl);

      await waitFor(() => expect(audioElement.currentTime).toBe(5));
      expect(result.current.media.currentTime).toBe(5);
      expect(result.current.media.mediaPlayerCurrentTime).toBe(5);
    });

    it('should seek the episode in the player and not load its file again', async () => {
      const { episodeA, result } = await renderPlayerWithTwoEpisodes();

      act(() => {
        result.current.playEpisodeA();
      });

      const audioElement = await waitForMetadata(episodeA.enclosureUrl);

      await startPlayback(audioElement, playStub.pendingPlays);

      const loadEvents: Array<string> = [];

      audioElement.addEventListener('emptied', () =>
        loadEvents.push('emptied'),
      );
      audioElement.addEventListener('loadstart', () =>
        loadEvents.push('loadstart'),
      );
      act(() => {
        result.current.playEpisodeA(7);
      });
      await act(() => new Promise((resolve) => setTimeout(resolve, 100)));

      expect(getAudioElement()).toBe(audioElement);
      expect(audioElement.src).toBe(episodeA.enclosureUrl);
      expect(audioElement.currentTime).toBe(7);
      expect(result.current.media.mediaPlayerCurrentTime).toBe(7);
      expect(loadEvents).toEqual([]);
    });

    it('should load the file again and play it at a press on Play after an error', async () => {
      const load = vi.spyOn(HTMLMediaElement.prototype, 'load');
      const { episodeA, result } = await renderPlayerWithTwoEpisodes();

      act(() => {
        result.current.playEpisodeA();
      });

      const audioElement = await waitForMetadata(episodeA.enclosureUrl);

      act(() => {
        audioElement.dispatchEvent(new Event('error'));
      });

      expect(
        await screen.findByText(
          '⚠️ Failed to load episode. Press play to retry.',
        ),
      ).toBeInTheDocument();

      const playCallCount = playStub.play.mock.calls.length;

      fireEvent.click(screen.getByLabelText('Play podcast'));

      expect(load).toHaveBeenCalledOnce();
      expect(playStub.play.mock.calls.length).toBeGreaterThan(playCallCount);
      expect(load.mock.invocationCallOrder[0]).toBeLessThan(
        playStub.play.mock.invocationCallOrder.at(-1)!,
      );
      await waitFor(() => expect(result.current.media.didError).toBe(false));
    });

    it('should save the position of the last episode at a change of episode', async () => {
      const { episodeA, episodeB, result } =
        await renderPlayerWithTwoEpisodes();

      await act(() =>
        result.current.settings.setEpisodeSettingsItem(
          toEpisodeReference(episodeB),
          { currentTime: 12, duration: 30 },
        ),
      );
      act(() => {
        result.current.playEpisodeA();
      });

      const audioElementOfA = await waitForMetadata(episodeA.enclosureUrl);

      await startPlayback(audioElementOfA, playStub.pendingPlays);
      act(() => {
        audioElementOfA.currentTime = 10;
      });
      await waitFor(() =>
        expect(result.current.media.mediaPlayerCurrentTime).toBe(10),
      );
      act(() => {
        result.current.playEpisodeB();
      });

      const audioElementOfB = await waitForMetadata(episodeB.enclosureUrl);

      await waitFor(() => expect(audioElementOfB.currentTime).toBe(12));
      await waitForDebounce();

      expect(
        result.current.settings.getEpisodeSettingsItem(
          toEpisodeReference(episodeA),
        )?.currentTime,
      ).toBe(10);
      expect(
        result.current.settings.getEpisodeSettingsItem(
          toEpisodeReference(episodeB),
        )?.currentTime,
      ).toBe(12);
    });

    it('should load a new episode in the same audio element', async () => {
      const { episodeA, episodeB, result } =
        await renderPlayerWithTwoEpisodes();

      act(() => {
        result.current.media.startEpisode({ episode: episodeA });
      });

      const audioElementOfA = await waitForMetadata(episodeA.enclosureUrl);

      await startPlayback(audioElementOfA, playStub.pendingPlays);
      act(() => {
        result.current.media.startEpisode({ episode: episodeB });
      });

      expect(await waitForMetadata(episodeB.enclosureUrl)).toBe(
        audioElementOfA,
      );
      expect(result.current.media.episodeIdentity).toBe(episodeB.identity);
    });

    it('should call play() before the start function returns, when the player is closed', async () => {
      const { episodeA, result } = await renderPlayerWithTwoEpisodes();

      expect(document.querySelector('audio')).toBeNull();

      let playContextsAtReturn: Array<unknown> = [];

      act(() => {
        result.current.media.startEpisode({ episode: episodeA });
        playContextsAtReturn = [...playStub.play.mock.contexts];
      });

      expect(playContextsAtReturn).toEqual([getAudioElement()]);
    });

    it('should call play() before the start function returns, when the player is open', async () => {
      const { episodeA, episodeB, result } =
        await renderPlayerWithTwoEpisodes();

      act(() => {
        result.current.media.startEpisode({ episode: episodeA });
      });

      const audioElement = await waitForMetadata(episodeA.enclosureUrl);

      await startPlayback(audioElement, playStub.pendingPlays);

      const playCallCount = playStub.play.mock.calls.length;
      let playContextsAtReturn: Array<unknown> = [];

      act(() => {
        result.current.media.startEpisode({ episode: episodeB });
        playContextsAtReturn = playStub.play.mock.contexts.slice(playCallCount);
      });

      expect(playContextsAtReturn).toEqual([audioElement]);
      expect(audioElement.src).toBe(episodeB.enclosureUrl);
    });

    it('should not take the time 0 of the emptied element as the position of the new episode', async () => {
      const renderedPositions: Array<RenderedPosition> = [];
      const { episodeA, episodeB, result } = await renderPlayerWithTwoEpisodes({
        renderedPositions,
      });

      await act(() =>
        result.current.settings.setEpisodeSettingsItem(
          toEpisodeReference(episodeB),
          { currentTime: 12, duration: 30 },
        ),
      );
      act(() => {
        result.current.media.startEpisode({ episode: episodeA });
      });

      const audioElement = await waitForMetadata(episodeA.enclosureUrl);

      await startPlayback(audioElement, playStub.pendingPlays);
      act(() => {
        audioElement.currentTime = 10;
      });
      await waitFor(() =>
        expect(result.current.media.mediaPlayerCurrentTime).toBe(10),
      );

      act(() => {
        result.current.media.startEpisode({ episode: episodeB });
      });
      await waitForMetadata(episodeB.enclosureUrl);
      await waitFor(() => expect(audioElement.currentTime).toBe(12));

      // Chromium reports the start position of the new file here. Another
      // browser can report 0 before the file loads (KTD14).
      Object.defineProperty(audioElement, 'currentTime', {
        configurable: true,
        get: () => 0,
      });
      act(() => {
        audioElement.dispatchEvent(new Event('timeupdate'));
      });
      Reflect.deleteProperty(audioElement, 'currentTime');

      await startPlayback(audioElement, playStub.pendingPlays);
      await waitForDebounce();

      expect(
        renderedPositions
          .filter(({ episodeIdentity }) => episodeIdentity === 'episode-b')
          .map(({ mediaPlayerCurrentTime }) => mediaPlayerCurrentTime),
      ).not.toContain(0);
      expect(
        result.current.settings.getEpisodeSettingsItem(
          toEpisodeReference(episodeB),
        )?.currentTime,
      ).toBe(12);
      expect(
        result.current.settings.getEpisodeSettingsItem(
          toEpisodeReference(episodeA),
        )?.currentTime,
      ).toBe(10);
    });

    it('should not pause at the abort event of a change of file', async () => {
      const { episodeA, episodeB, result } =
        await renderPlayerWithTwoEpisodes();

      act(() => {
        result.current.media.startEpisode({ episode: episodeA });
      });

      const audioElement = await waitForMetadata(episodeA.enclosureUrl);

      await startPlayback(audioElement, playStub.pendingPlays);

      const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause');
      let abortEventCount = 0;

      audioElement.addEventListener('abort', () => {
        abortEventCount += 1;
      });
      act(() => {
        result.current.media.startEpisode({ episode: episodeB });
      });
      await waitFor(() => expect(abortEventCount).toBe(1));

      expect(pause).not.toHaveBeenCalled();
      expect(result.current.media.isPaused).toBe(false);
      expect(screen.getByLabelText('Pause podcast')).toBeInTheDocument();
    });

    it('should pause at an abort event when no start is in flight', async () => {
      const { episodeA, result } = await renderPlayerWithTwoEpisodes();

      act(() => {
        result.current.media.startEpisode({ episode: episodeA });
      });

      const audioElement = await waitForMetadata(episodeA.enclosureUrl);

      await startPlayback(audioElement, playStub.pendingPlays);

      const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause');

      act(() => {
        audioElement.dispatchEvent(new Event('abort'));
      });

      expect(pause).toHaveBeenCalled();
      expect(result.current.media.isPaused).toBe(true);
    });

    it('should show no error when a second start replaces the first one before it plays', async () => {
      const { episodeA, episodeB, result } =
        await renderPlayerWithTwoEpisodes();
      let startOfA: StartEpisodePromise | undefined;
      let startOfB: StartEpisodePromise | undefined;

      act(() => {
        startOfA = result.current.media.startEpisode({ episode: episodeA });
      });
      act(() => {
        startOfB = result.current.media.startEpisode({ episode: episodeB });
      });
      await act(async () => {
        playStub.pendingPlays[0].reject(
          new DOMException(
            'The play() request was interrupted by a new load request.',
            'AbortError',
          ),
        );
      });

      expect(await startOfA).toEqual({ status: 'aborted' });
      expect(result.current.media.isStartInFlight).toBe(true);

      await startPlayback(getAudioElement(), playStub.pendingPlays);

      expect(await startOfB).toEqual({ status: 'playing' });
      expect(result.current.media.didError).toBe(false);
      expect(result.current.media.isStartInFlight).toBe(false);
      expect(result.current.media.isPaused).toBe(false);
      expect(result.current.media.episodeIdentity).toBe(episodeB.identity);
      expect(getAudioElement().src).toBe(episodeB.enclosureUrl);
      expect(screen.getByText(FEED_TITLE)).toBeInTheDocument();
    });

    it('should give the reason when the browser refuses the start', async () => {
      const { episodeA, result } = await renderPlayerWithTwoEpisodes();
      const refusal = new DOMException('No user gesture', 'NotAllowedError');
      let startOfA: StartEpisodePromise | undefined;

      act(() => {
        startOfA = result.current.media.startEpisode({ episode: episodeA });
      });
      await act(async () => {
        playStub.pendingPlays[0].reject(refusal);
      });

      expect(await startOfA).toEqual({ error: refusal, status: 'failed' });
      expect(result.current.media.isStartInFlight).toBe(false);
    });

    it('should hold isStartInFlight from the start to the first playing event', async () => {
      const { episodeA, result } = await renderPlayerWithTwoEpisodes();

      expect(result.current.media.isStartInFlight).toBe(false);

      act(() => {
        result.current.media.startEpisode({ episode: episodeA });
      });

      expect(result.current.media.isStartInFlight).toBe(true);

      const audioElement = await waitForMetadata(episodeA.enclosureUrl);

      expect(result.current.media.isStartInFlight).toBe(true);

      act(() => {
        audioElement.dispatchEvent(new Event('playing'));
      });

      expect(result.current.media.isStartInFlight).toBe(false);
    });

    it('should clear isStartInFlight at an error event', async () => {
      const { episodeA, result } = await renderPlayerWithTwoEpisodes();

      act(() => {
        result.current.media.startEpisode({ episode: episodeA });
      });

      expect(result.current.media.isStartInFlight).toBe(true);

      act(() => {
        getAudioElement().dispatchEvent(new Event('error'));
      });

      expect(result.current.media.isStartInFlight).toBe(false);
      expect(result.current.media.didError).toBe(true);
    });

    it('should load the file again when the episode in the player starts after an error', async () => {
      const load = vi.spyOn(HTMLMediaElement.prototype, 'load');
      const { episodeA, result } = await renderPlayerWithTwoEpisodes();

      act(() => {
        result.current.media.startEpisode({ episode: episodeA });
      });

      const audioElement = await waitForMetadata(episodeA.enclosureUrl);

      act(() => {
        audioElement.dispatchEvent(new Event('error'));
      });

      const playCallCount = playStub.play.mock.calls.length;

      act(() => {
        result.current.media.startEpisode({ episode: episodeA });
      });

      expect(load).toHaveBeenCalledOnce();
      expect(playStub.play.mock.contexts.slice(playCallCount)).toEqual([
        audioElement,
      ]);
      expect(load.mock.invocationCallOrder[0]).toBeLessThan(
        playStub.play.mock.invocationCallOrder[playCallCount],
      );
      expect(result.current.media.didError).toBe(false);
    });

    it('should keep the saved rate after a change of file', async () => {
      const { episodeA, episodeB, result } =
        await renderPlayerWithTwoEpisodes();

      act(() => result.current.media.setPlaybackRate(1.5));
      act(() => {
        result.current.media.startEpisode({ episode: episodeA });
      });

      const audioElement = await waitForMetadata(episodeA.enclosureUrl);

      await startPlayback(audioElement, playStub.pendingPlays);
      act(() => {
        result.current.media.startEpisode({ episode: episodeB });
      });
      await waitForMetadata(episodeB.enclosureUrl);

      expect(audioElement.playbackRate).toBe(1.5);
      expect(audioElement.defaultPlaybackRate).toBe(1.5);
    });

    it('should play a song at the rate 1 with no speed control, and a standard episode after it at the saved rate with the speed control', async () => {
      const { episodeA, result } = await renderPlayerWithTwoEpisodes();
      const song = {
        ...createEpisode('song-1'),
        feedMediumKind: 'music',
      } satisfies PodcastEpisode;

      act(() => result.current.media.setPlaybackRate(1.5));
      act(() => {
        result.current.media.startEpisode({ episode: song });
      });

      const audioElement = await waitForMetadata(song.enclosureUrl);

      expect(audioElement.playbackRate).toBe(1);
      expect(audioElement.defaultPlaybackRate).toBe(1);
      expect(screen.queryByRole('combobox')).toBeNull();
      expect(result.current.media.playbackRate).toBe(1.5);

      await startPlayback(audioElement, playStub.pendingPlays);
      act(() => {
        result.current.media.startEpisode({ episode: episodeA });
      });
      await waitForMetadata(episodeA.enclosureUrl);

      expect(getAudioElement()).toBe(audioElement);
      expect(audioElement.playbackRate).toBe(1.5);
      expect(audioElement.defaultPlaybackRate).toBe(1.5);
      expect(screen.getByRole('combobox')).toHaveValue('1½');
      expect(result.current.media.playbackRate).toBe(1.5);
    });

    it('should play a video episode in a video element after an audio episode', async () => {
      const { episodeA, result } = await renderPlayerWithTwoEpisodes();
      const videoEpisode = {
        ...createEpisode('episode-v'),
        enclosureType: 'video/mp4',
      };

      act(() => {
        result.current.media.startEpisode({ episode: episodeA });
      });

      const audioElement = await waitForMetadata(episodeA.enclosureUrl);

      await startPlayback(audioElement, playStub.pendingPlays);

      const playCallCount = playStub.play.mock.calls.length;
      let playContextsAtReturn: Array<unknown> = [];

      act(() => {
        result.current.media.startEpisode({
          episode: videoEpisode,
          isVideo: true,
        });
        playContextsAtReturn = playStub.play.mock.contexts.slice(playCallCount);
      });

      const videoElement = document.querySelector('video');

      expect(videoElement).toBeInstanceOf(HTMLVideoElement);
      expect(document.querySelector('audio')).toBeNull();
      expect(playContextsAtReturn).toEqual([videoElement]);
    });

    it('should pause at the end of an episode with no Play order, and keep the episode', async () => {
      const { episodeA, result } = await renderPlayerWithTwoEpisodes();

      act(() => {
        result.current.media.startEpisode({ episode: episodeA });
      });

      const audioElement = await waitForMetadata(episodeA.enclosureUrl);

      await startPlayback(audioElement, playStub.pendingPlays);

      const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause');
      const playCallCount = playStub.play.mock.calls.length;

      expect(result.current.media.playOrder).toBeNull();

      act(() => {
        audioElement.dispatchEvent(new Event('ended'));
      });

      expect(pause).toHaveBeenCalled();
      expect(playStub.play).toHaveBeenCalledTimes(playCallCount);
      expect(result.current.media.isPaused).toBe(true);
      expect(result.current.media.episodeIdentity).toBe(episodeA.identity);
      expect(getAudioElement().src).toBe(episodeA.enclosureUrl);
      expect(screen.getByLabelText('Play podcast')).toBeInTheDocument();
    });

    it('should do nothing when a start runs before hydration ends', async () => {
      vi.mocked(usePathname).mockReturnValue('/');

      const { result } = renderHook(() => useMediaContext(), {
        wrapper: Providers,
      });
      let startBeforeHydration: StartEpisodePromise | undefined;

      act(() => {
        startBeforeHydration = result.current.startEpisode({
          episode: createEpisode('episode-a'),
        });
      });

      expect(await startBeforeHydration).toEqual({ status: 'ignored' });
      expect(result.current.src).toBeNull();
      expect(result.current.isStartInFlight).toBe(false);
      expect(playStub.play).not.toHaveBeenCalled();
    });
  });

  describe('restore of a saved episode', () => {
    const RESTORED_DURATION_IN_SECONDS = 60;
    const SAVED_POSITION = { currentTime: 10, duration: 60 };
    let playStub: ReturnType<typeof stubMediaElementPlay>;

    beforeEach(() => {
      playStub = stubMediaElementPlay();
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    /**
     * Saves the position of the episode and the player record, as an earlier
     * visit does. The fields replace the fields of the player record.
     */
    async function seedSavedEpisode({
      episodeSettingsItem = SAVED_POSITION,
      playerFields = {},
    }: {
      episodeSettingsItem?: Parameters<
        ReturnType<typeof useSettingsContext>['setEpisodeSettingsItem']
      >[1];
      playerFields?: object;
    } = {}) {
      const enclosureUrl = createSilentWavDataUrl(RESTORED_DURATION_IN_SECONDS);
      const seeded = renderHook(() => useSettingsContext(), {
        wrapper: SettingsProvider,
      });

      await waitFor(() =>
        expect(seeded.result.current.isDoneHydratingFromIdb).toBe(true),
      );
      await act(() =>
        seeded.result.current.setEpisodeSettingsItem(
          { episodeIdentity: EPISODE_IDENTITY, feedUrl: FEED_URL },
          episodeSettingsItem,
        ),
      );
      await act(() =>
        seeded.result.current.setMediaPlayerSettings({
          chaptersUrl: null,
          episodeIdentity: EPISODE_IDENTITY,
          episodeImage: null,
          episodeImageDimensions: null,
          episodeTitle: EPISODE_TITLE,
          feedImage: null,
          feedTitle: FEED_TITLE,
          feedUrl: FEED_URL,
          isMuted: false,
          isTranscriptVisibleAsSubtitle: true,
          playbackRate: 1,
          size: 1,
          src: enclosureUrl,
          srcType: 'audio/wav',
          volume: 1,
          ...playerFields,
        }),
      );
      seeded.unmount();

      return enclosureUrl;
    }

    async function renderRestoredPlayer() {
      vi.mocked(usePathname).mockReturnValue('/');

      const rendered = renderHook(
        () => ({ media: useMediaContext(), settings: useSettingsContext() }),
        { wrapper: Providers },
      );

      await waitFor(() =>
        expect(rendered.result.current.settings.isDoneHydratingFromIdb).toBe(
          true,
        ),
      );

      return rendered;
    }

    function pressPlay() {
      act(() => {
        fireEvent.click(screen.getByLabelText('Play podcast'));
      });
    }

    /**
     * Waits for the metadata, and then for the handlers of the load. Chromium
     * seeks to the default start position before `loadedmetadata`, and the
     * handler of that event can seek again.
     */
    async function waitForLoadedFile(enclosureUrl: string) {
      const audioElement = await waitForMetadata(enclosureUrl);

      await act(() => new Promise((resolve) => setTimeout(resolve, 100)));

      return audioElement;
    }

    it('should request no part of the file before Play', async () => {
      await seedSavedEpisode();
      await renderRestoredPlayer();
      await waitForDebounce();

      const audioElement = getAudioElement();

      expect(audioElement).toHaveAttribute('preload', 'none');
      expect(audioElement.readyState).toBe(HTMLMediaElement.HAVE_NOTHING);
      expect(playStub.play).not.toHaveBeenCalled();
    });

    it('should send no request for the file before Play, also after a drag of the progress bar, and one request at Play', async () => {
      const enclosureUrl = 'https://enclosure.test/restored-episode.wav';

      // The native `play()` starts the load, and a real click allows it.
      playStub.play.mockRestore();
      await commands.routeFile(
        enclosureUrl,
        createSilentWavBase64(RESTORED_DURATION_IN_SECONDS),
        'audio/wav',
      );

      try {
        await seedSavedEpisode({ playerFields: { src: enclosureUrl } });
        await renderRestoredPlayer();
        await screen.findByText('00:00:10');
        fireEvent.change(screen.getByRole('slider'), {
          target: { value: '20' },
        });
        await waitForDebounce();

        expect(await commands.countFileRequests(enclosureUrl)).toBe(0);

        await userEvent.click(screen.getByLabelText('Play podcast'));

        const audioElement = await waitForLoadedFile(enclosureUrl);

        expect(audioElement.currentTime).toBeCloseTo(20, 0);
        expect(await commands.countFileRequests(enclosureUrl)).toBe(1);
      } finally {
        document.querySelector('audio')?.pause();
        await commands.unrouteFile(enclosureUrl);
      }
    });

    it('should show the saved position and the remaining time before the file loads', async () => {
      await seedSavedEpisode();
      await renderRestoredPlayer();

      expect(await screen.findByText('00:00:10')).toBeInTheDocument();
      expect(screen.getByText('00:00:50')).toBeInTheDocument();
      expect(screen.getByRole('slider')).toHaveAttribute(
        'max',
        `${RESTORED_DURATION_IN_SECONDS}`,
      );
      expect(getAudioElement().readyState).toBe(HTMLMediaElement.HAVE_NOTHING);
    });

    it('should show "..." for an episode with no saved duration until Play', async () => {
      await seedSavedEpisode({ episodeSettingsItem: { currentTime: 10 } });
      await renderRestoredPlayer();
      await waitForDebounce();

      expect(screen.getAllByText('...')).toHaveLength(2);

      pressPlay();

      expect(await screen.findByText('00:00:50')).toBeInTheDocument();
      expect(screen.getByText('00:00:10')).toBeInTheDocument();
    });

    it('should restore a paused player after a reload during playback', async () => {
      // A record of an older build holds the play state.
      await seedSavedEpisode({ playerFields: { isPaused: false } });

      const { result } = await renderRestoredPlayer();
      const playButton = await screen.findByLabelText('Play podcast');

      await waitForDebounce();

      expect(result.current.media.isPaused).toBe(true);
      expect(result.current.media.isLoadingAtCurrentTime).toBe(false);
      expect(screen.getByLabelText('Play podcast')).toBe(playButton);
      expect(playButton.querySelector('.animate-spin')).toBeNull();
      expect(playStub.play).not.toHaveBeenCalled();
    });

    it('should start at the time of a drag of the progress bar before the file loads', async () => {
      const enclosureUrl = await seedSavedEpisode();
      const { result } = await renderRestoredPlayer();

      await screen.findByText('00:00:10');
      fireEvent.change(screen.getByRole('slider'), {
        target: { value: '20' },
      });

      expect(screen.getByText('00:00:20')).toBeInTheDocument();
      expect(screen.getByText('00:00:40')).toBeInTheDocument();

      pressPlay();

      const audioElement = await waitForLoadedFile(enclosureUrl);

      expect(audioElement.currentTime).toBe(20);
      expect(result.current.media.mediaPlayerCurrentTime).toBe(20);
    });

    it('should start at the time of a press on the skip button before the file loads', async () => {
      const enclosureUrl = await seedSavedEpisode();
      const { result } = await renderRestoredPlayer();

      await screen.findByText('00:00:10');
      fireEvent.click(screen.getByLabelText('Skip 30 seconds'));

      expect(await screen.findByText('00:00:40')).toBeInTheDocument();

      pressPlay();

      const audioElement = await waitForLoadedFile(enclosureUrl);

      expect(audioElement.currentTime).toBe(40);
      expect(result.current.media.mediaPlayerCurrentTime).toBe(40);
    });

    it('should start at the time of a chapter or a transcript line that the visitor picks before the file loads', async () => {
      const enclosureUrl = await seedSavedEpisode();
      const { result } = await renderRestoredPlayer();

      await screen.findByText('00:00:10');
      // The episode page calls `setCurrentTime` for a chapter and for a
      // transcript line.
      act(() => result.current.media.setCurrentTime(25));

      expect(await screen.findByText('00:00:25')).toBeInTheDocument();

      pressPlay();

      const audioElement = await waitForLoadedFile(enclosureUrl);

      expect(audioElement.currentTime).toBe(25);
      expect(result.current.media.mediaPlayerCurrentTime).toBe(25);
    });

    it('should change no saved position and no saved duration at a restore', async () => {
      await seedSavedEpisode();

      const { result } = await renderRestoredPlayer();

      await screen.findByText('00:00:10');
      await waitForDebounce();

      expect(
        result.current.settings.getEpisodeSettingsItem({
          episodeIdentity: EPISODE_IDENTITY,
          feedUrl: FEED_URL,
        }),
      ).toEqual(SAVED_POSITION);
    });
  });

  describe('styles', () => {
    it('should blur the background of the container', async () => {
      await renderMediaPlayerFrame({ size: 1 });

      expect(screen.getByRole('complementary')).toHaveStyle({
        backdropFilter: 'blur(6px)',
        backgroundColor: 'rgba(198, 198, 198, 0.7)',
      });
    });

    it('should give the unpinned player the medium elevation shadow', async () => {
      await renderMediaPlayerFrame({ size: 1 });
      const player = screen.getByRole('complementary').lastElementChild;

      expect(player).toHaveClass('shadow-elevation-medium');
      expect(player).not.toHaveClass('shadow-elevation-high');
    });

    it('should give the pinned player the high elevation shadow', async () => {
      await renderMediaPlayerFrame({ isPinned: true, size: 1 });
      const player = screen.getByRole('complementary').lastElementChild;

      await waitFor(() => expect(player).toHaveClass('shadow-elevation-high'));
      expect(player).not.toHaveClass('shadow-elevation-medium');
    });
  });

  describe('className', () => {
    it('should apply a custom className to the container', async () => {
      await renderMediaPlayerFrame({ className: 'custom-class', size: 1 });

      expect(screen.getByRole('complementary')).toHaveClass('custom-class');
    });
  });

  describe('screenshots', () => {
    // The player and its parts animate in. A screenshot taken before the end
    // of a spring animation can differ by one pixel from run to run.
    beforeAll(() => {
      MotionGlobalConfig.skipAnimations = true;
    });

    afterAll(() => {
      MotionGlobalConfig.skipAnimations = false;
    });

    describe('size', () => {
      it('should render size 1 unpinned', async () => {
        const element = await renderMediaPlayerFrame({ size: 1 });
        await expect(element).toMatchScreenshot('mediaPlayer-size-1.png');
      });

      it('should render size 2 unpinned', async () => {
        const element = await renderMediaPlayerFrame({ size: 2 });
        await expect(element).toMatchScreenshot('mediaPlayer-size-2.png');
      });
    });

    describe('music', () => {
      it('should render the track controls and no speed control of a song', async () => {
        const element = await renderMediaPlayerFrame({
          mediumKind: 'music',
          size: 1,
        });

        expect(screen.getByRole('button', { name: 'Next song' })).toBeEnabled();
        await expect(element).toMatchScreenshot('mediaPlayer-music.png');
      });
    });

    describe('list link', () => {
      it('should render the list link under the episode link of size 2', async () => {
        const element = await renderMediaPlayerFrame({
          playOrder: createListOrder({ isMusicList: true }),
          size: 2,
        });

        expect(
          screen.getByRole('link', { name: 'Go to Playlist' }),
        ).toBeVisible();
        await expect(element).toMatchScreenshot('mediaPlayer-list-link.png');
      });
    });

    describe('pinned', () => {
      it('should render size 1 pinned to the bottom of a scroll container', async () => {
        const element = await renderMediaPlayerFrame({
          isPinned: true,
          size: 1,
        });
        await expect(element).toMatchScreenshot('mediaPlayer-pinned.png');
      });

      describe('at 600px', () => {
        beforeAll(async () => {
          await page.viewport(600, 896);
        });

        afterAll(async () => {
          await page.viewport(414, 896);
        });

        it('should render size 1 pinned at the pinned width', async () => {
          const element = await renderMediaPlayerFrame({
            isPinned: true,
            size: 1,
          });
          await expect(element).toMatchScreenshot('mediaPlayer-pinned-600.png');
        });
      });
    });

    describe('wide', () => {
      beforeAll(async () => {
        await page.viewport(1024, 768);
      });

      afterAll(async () => {
        await page.viewport(414, 896);
      });

      it('should render size 2 unpinned at the unpinned maximum width', async () => {
        const element = await renderMediaPlayerFrame({ size: 2 });
        await expect(element).toMatchScreenshot('mediaPlayer-size-2-wide.png');
      });
    });

    describe('dark', () => {
      beforeAll(async () => {
        await commands.setColorScheme('dark');
      });

      afterAll(async () => {
        await commands.setColorScheme('light');
      });

      it('should render size 1 unpinned', async () => {
        const element = await renderMediaPlayerFrame({ size: 1 });
        await expect(element).toMatchScreenshot('mediaPlayer-size-1-dark.png');
      });

      it('should render size 2 unpinned', async () => {
        const element = await renderMediaPlayerFrame({ size: 2 });
        await expect(element).toMatchScreenshot('mediaPlayer-size-2-dark.png');
      });

      it('should render the track controls and no speed control of a song', async () => {
        const element = await renderMediaPlayerFrame({
          mediumKind: 'music',
          size: 1,
        });

        expect(screen.getByRole('button', { name: 'Next song' })).toBeEnabled();
        await expect(element).toMatchScreenshot('mediaPlayer-music-dark.png');
      });

      it('should render the list link under the episode link of size 2', async () => {
        const element = await renderMediaPlayerFrame({
          playOrder: createListOrder({ isMusicList: true }),
          size: 2,
        });

        expect(
          screen.getByRole('link', { name: 'Go to Playlist' }),
        ).toBeVisible();
        await expect(element).toMatchScreenshot(
          'mediaPlayer-list-link-dark.png',
        );
      });

      it('should render size 1 pinned to the bottom of a scroll container', async () => {
        const element = await renderMediaPlayerFrame({
          isPinned: true,
          size: 1,
        });
        await expect(element).toMatchScreenshot('mediaPlayer-pinned-dark.png');
      });

      describe('at 600px', () => {
        beforeAll(async () => {
          await page.viewport(600, 896);
        });

        afterAll(async () => {
          await page.viewport(414, 896);
        });

        it('should render size 1 pinned at the pinned width', async () => {
          const element = await renderMediaPlayerFrame({
            isPinned: true,
            size: 1,
          });
          await expect(element).toMatchScreenshot(
            'mediaPlayer-pinned-600-dark.png',
          );
        });
      });
    });
  });
});
