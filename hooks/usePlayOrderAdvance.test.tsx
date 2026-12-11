import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { usePathname, useRouter } from 'next/navigation';
import type { PropsWithChildren, ReactNode } from 'react';
import type { MockInstance } from 'vitest';

import { ListEntryList } from 'components/organisms/ListEntryList';
import { MediaPlayer } from 'components/organisms/MediaPlayer';
import { MediaProvider, useMediaContext } from 'contexts/MediaContext';
import { SettingsProvider, useSettingsContext } from 'contexts/SettingsContext';
import type {
  ListEntryAnswer,
  ListEntryEpisode,
  ListEntryPair,
} from 'types/ListEntry';
import type { ListEntryOrigin, ListPlayOrder } from 'types/PlayOrder';
import type { PlayOrderSource, PlayOrderTrack } from 'types/PlayOrderSource';
import type { PodcastEpisode } from 'types/PodcastFeed';
import { getEpisodePath } from 'utils/paths';

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: vi.fn(),
  useRouter: vi.fn(),
}));

const BASE_URL = 'https://pod.monster';
const DATABASE_NAME = 'pod.monster';
const ALBUM_FEED_URL = 'https://example.com/album.xml';
const ALBUM_ORDER = { feedUrl: ALBUM_FEED_URL, kind: 'album' };
const SOURCE_QUERY_KEY = ['playOrderSource', ALBUM_FEED_URL];
const SONG_DURATION_IN_SECONDS = 1;
// A song of this length can play at 1:30.
const LONG_SONG_DURATION_IN_SECONDS = 120;
const FAKE_TIMERS = {
  toFake: ['setTimeout', 'clearTimeout', 'Date'],
} satisfies Parameters<typeof vi.useFakeTimers>[0];

function deleteDatabase() {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE_NAME);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

/** Returns the URL of a silent 8-bit mono WAV file. */
function createSilentWavUrl(durationInSeconds: number) {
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

  return URL.createObjectURL(new Blob([view.buffer], { type: 'audio/wav' }));
}

function createTrack(
  trackNumber: number,
  fields: Partial<PlayOrderTrack> = {},
): PlayOrderTrack {
  return {
    enclosureType: 'audio/wav',
    enclosureUrl: createSilentWavUrl(SONG_DURATION_IN_SECONDS),
    episodeNumber: trackNumber,
    feedMediumKind: 'music',
    feedTitle: 'Example Album',
    feedUrl: ALBUM_FEED_URL,
    identity: `song-${trackNumber}`,
    title: `Song ${trackNumber}`,
    ...fields,
  };
}

function createAlbum(trackCount: number) {
  return Array.from({ length: trackCount }, (_, index) =>
    createTrack(index + 1),
  );
}

/**
 * Replaces `fetch`. Each request gets the source that `answer` gives, so a
 * test controls when the feed route answers.
 */
function stubFeedRoute(answer: () => Promise<PlayOrderSource>) {
  const fetchStub = vi.fn(async (_input: RequestInfo | URL) => {
    const source = await answer();

    return { json: async () => source, ok: true } as Response;
  });

  vi.stubGlobal('fetch', fetchStub);

  return fetchStub;
}

function albumSourceOf(tracks: Array<PlayOrderTrack>) {
  return async (): Promise<PlayOrderSource> => ({ kind: 'album', tracks });
}

interface PendingPlay {
  element: HTMLMediaElement;
  reject: (reason: unknown) => void;
  resolve: () => void;
}

/**
 * Replaces `play()` of each media element. Each call stays pending until the
 * test settles it, and it records the count of `fetch` calls at that time.
 *
 * A real `play()` loads the file of an element with `preload="none"`. The stub
 * sets `preload` to `auto`, and Chromium then starts the load with no
 * `emptied` event and no `loadstart` event. The stub does not call `load()`,
 * because some tests count those calls.
 */
function stubMediaElementPlay() {
  const pendingPlays: Array<PendingPlay> = [];
  const fetchCallCountsAtPlay: Array<number> = [];
  const play = vi
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockImplementation(function (this: HTMLMediaElement) {
      fetchCallCountsAtPlay.push(vi.mocked(fetch).mock.calls.length);
      this.preload = 'auto';

      return new Promise<void>((resolve, reject) => {
        pendingPlays.push({ element: this, reject, resolve });
      });
    });

  return { fetchCallCountsAtPlay, pendingPlays, play };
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

/** The providers and the player, with the content of a page, for example a list. */
function createProviders(queryClient: QueryClient, page?: ReactNode) {
  return function Providers({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={queryClient}>
        <SettingsProvider>
          <MediaProvider>
            {children}
            {page}
            <MediaPlayer />
          </MediaProvider>
        </SettingsProvider>
      </QueryClientProvider>
    );
  };
}

async function renderPlayer({
  page,
  queryClient = new QueryClient(),
}: { page?: ReactNode; queryClient?: QueryClient } = {}) {
  const rendered = renderHook(
    () => ({ media: useMediaContext(), settings: useSettingsContext() }),
    { wrapper: createProviders(queryClient, page) },
  );

  await waitFor(() =>
    expect(rendered.result.current.settings.isDoneHydratingFromIdb).toBe(true),
  );

  return { ...rendered, queryClient };
}

/** Waits until the prepare step holds the source of the album. */
async function waitForPreparedSource(queryClient: QueryClient) {
  await waitFor(() =>
    expect(queryClient.getQueryState(SOURCE_QUERY_KEY)?.status).toBe('success'),
  );
  // The query tells its observers in a later task, and the prepare step runs
  // in the render after that.
  await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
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

function endMedia(mediaElement: HTMLMediaElement) {
  act(() => {
    mediaElement.dispatchEvent(new Event('ended'));
  });
}

function failMedia(mediaElement: HTMLMediaElement) {
  act(() => {
    mediaElement.dispatchEvent(new Event('error'));
  });
}

/** Moves the song in the element to `time` seconds, as playback does. */
function moveMediaTo(mediaElement: HTMLMediaElement, time: number) {
  act(() => {
    mediaElement.currentTime = time;
    mediaElement.dispatchEvent(new Event('timeupdate'));
  });
}

function getTrackControl(name: 'Next song' | 'Previous song') {
  return screen.getByRole('button', { name });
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

const LIST_FEED_URL = 'https://example.com/list.xml';
const LIST_REVISION = 'revision-1';
const LIST_SOURCE_QUERY_KEY = ['playOrderSource', LIST_FEED_URL];
const SHOW_FEED_URL = 'https://example.com/show.xml';
const SHOW_ENTRY: ListEntryAnswer = {
  show: { mediumKind: 'standard', title: 'Example Show', url: SHOW_FEED_URL },
  state: 'show',
};
const UNAVAILABLE_ENTRY: ListEntryAnswer = { state: 'unavailable' };

interface TestList {
  answers: Array<ListEntryAnswer>;
  isMusicList: boolean;
  pairs: Array<ListEntryPair>;
  revision: string;
}

function createListEpisode(
  identity: string,
  fields: Partial<ListEntryEpisode> = {},
): ListEntryEpisode {
  return {
    enclosureType: 'audio/wav',
    enclosureUrl: createSilentWavUrl(SONG_DURATION_IN_SECONDS),
    feedMediumKind: 'standard',
    feedTitle: 'Example Show',
    feedUrl: SHOW_FEED_URL,
    identity,
    title: `Episode ${identity}`,
    ...fields,
  };
}

function createListSong(
  identity: string,
  fields: Partial<ListEntryEpisode> = {},
): ListEntryEpisode {
  return createListEpisode(identity, {
    feedMediumKind: 'music',
    feedTitle: 'Example Album',
    feedUrl: ALBUM_FEED_URL,
    title: `Song ${identity}`,
    ...fields,
  });
}

function episodeEntry(episode: ListEntryEpisode): ListEntryAnswer {
  return { episode, state: 'episode' };
}

/**
 * The pair of an entry. Each entry of one episode has the same pair, and each
 * other entry has a pair of its own.
 */
function pairOf(answer: ListEntryAnswer, position: number): ListEntryPair {
  return answer.state === 'episode'
    ? { feedGuid: answer.episode.feedUrl, itemGuid: answer.episode.identity }
    : { feedGuid: `feed-guid-${position}`, itemGuid: `item-${position}` };
}

function createList(
  answers: Array<ListEntryAnswer>,
  { isMusicList = false, revision = LIST_REVISION } = {},
): TestList {
  return { answers, isMusicList, pairs: answers.map(pairOf), revision };
}

function listSourceOf({ isMusicList, pairs, revision }: TestList) {
  return { entries: pairs, isMusicList, kind: 'list', revision } as const;
}

/**
 * Puts the source and each entry page of the list into the cache, as the list
 * page does.
 */
function seedList(queryClient: QueryClient, list: TestList) {
  queryClient.setQueryData(LIST_SOURCE_QUERY_KEY, listSourceOf(list));

  for (let offset = 0; offset < list.answers.length; offset += 25) {
    queryClient.setQueryData(
      ['listEntries', list.revision, offset],
      list.answers.slice(offset, offset + 25),
    );
  }
}

function listEntryAt(list: TestList, position: number): ListEntryOrigin {
  return {
    feedUrl: LIST_FEED_URL,
    isMusicList: list.isMusicList,
    pair: list.pairs[position],
    position,
    revision: list.revision,
  };
}

function listOrderAt(list: TestList, position: number): ListPlayOrder {
  return { ...listEntryAt(list, position), kind: 'list' };
}

function episodeAt(list: TestList, position: number) {
  const answer = list.answers[position];

  if (answer.state !== 'episode') {
    throw new Error(`Position ${position} holds no episode`);
  }

  return answer.episode;
}

/**
 * Replaces `fetch` with the two routes of a list. The feed route answers with
 * `sourceOf` for the URL of the feed, and the entry route answers each pair
 * from `list`.
 */
function stubListRoutes(
  list: TestList,
  sourceOf: (feedUrl: string | null) => Promise<PlayOrderSource> = async () =>
    listSourceOf(list),
) {
  const fetchStub = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));

      if (url.pathname === '/api/podcasts/list-entries') {
        const { entries } = JSON.parse(String(init?.body)) as {
          entries: Array<ListEntryPair>;
        };
        const answers = entries.map(
          (pair) =>
            list.answers[
              list.pairs.findIndex(
                ({ feedGuid, itemGuid }) =>
                  feedGuid === pair.feedGuid && itemGuid === pair.itemGuid,
              )
            ],
        );

        return {
          json: async () => ({ entries: answers }),
          ok: true,
        } as Response;
      }

      const source = await sourceOf(url.searchParams.get('url'));

      return { json: async () => source, ok: true } as Response;
    },
  );

  vi.stubGlobal('fetch', fetchStub);

  return fetchStub;
}

function entryRouteCallsOf(fetchStub: ReturnType<typeof stubListRoutes>) {
  return fetchStub.mock.calls.filter(([input]) =>
    String(input).includes('/api/podcasts/list-entries'),
  );
}

/** Waits until the scan of the list ends and the prepare step holds its member. */
async function waitForListScan() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
}

describe('usePlayOrderAdvance', () => {
  let playStub: ReturnType<typeof stubMediaElementPlay>;

  beforeEach(async () => {
    await deleteDatabase();
    // In the browser project, `vi.stubEnv` sets only `import.meta.env`. The
    // fetcher reads `process.env`, so the test replaces the `process` global.
    vi.stubGlobal('process', {
      ...process,
      env: { ...process.env, NEXT_PUBLIC_BASE_URL: BASE_URL },
    });
    vi.mocked(usePathname).mockReturnValue('/');
    playStub = stubMediaElementPlay();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('should start each next song in Track order at each end, and pause and keep the last song at its end', async () => {
    const tracks = createAlbum(12);

    stubFeedRoute(albumSourceOf(tracks));

    const { queryClient, result } = await renderPlayer();

    act(() => {
      result.current.media.startEpisode({ episode: tracks[0] });
    });
    await waitForPreparedSource(queryClient);

    const audioElement = getAudioElement();

    for (const nextTrack of tracks.slice(1)) {
      endMedia(audioElement);

      expect(audioElement.src).toBe(nextTrack.enclosureUrl);
      expect(result.current.media.episodeIdentity).toBe(nextTrack.identity);
      expect(result.current.media.isPaused).toBe(false);
    }

    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause');

    endMedia(audioElement);

    expect(pause).toHaveBeenCalled();
    expect(result.current.media.isPaused).toBe(true);
    expect(result.current.media.episodeIdentity).toBe('song-12');
    expect(getAudioElement()).toBe(audioElement);
    expect(audioElement.src).toBe(tracks[11].enclosureUrl);
    expect(result.current.media.playOrder).toEqual(ALBUM_ORDER);
  });

  it('should keep the open page of song 3, and link the player to the page of song 4, at the end of song 3', async () => {
    const tracks = createAlbum(5);
    const songPathOf = (track: PlayOrderTrack) =>
      getEpisodePath({
        episodeIdentity: track.identity,
        feedUrl: track.feedUrl,
      });

    stubFeedRoute(albumSourceOf(tracks));
    vi.mocked(usePathname).mockReturnValue(songPathOf(tracks[2]));

    const { queryClient, result } = await renderPlayer();
    const addressAtStart = window.location.href;

    act(() => {
      result.current.media.startEpisode({ episode: tracks[2] });
    });
    act(() => result.current.media.setSize(2));
    await waitForPreparedSource(queryClient);

    expect(
      screen.queryByRole('link', { name: tracks[2].title }),
    ).not.toBeInTheDocument();

    endMedia(getAudioElement());

    expect(result.current.media.episodeIdentity).toBe(tracks[3].identity);
    expect(
      await screen.findByRole('link', { name: tracks[3].title }),
    ).toHaveAttribute('href', songPathOf(tracks[3]));
    expect(result.current.media.size).toBe(2);
    expect(useRouter).not.toHaveBeenCalled();
    expect(window.location.href).toBe(addressAtStart);
  });

  it('should call play() before the ended handler returns, with no call of fetch after the end', async () => {
    const tracks = createAlbum(3);
    const fetchStub = stubFeedRoute(albumSourceOf(tracks));
    const { queryClient, result } = await renderPlayer();

    act(() => {
      result.current.media.startEpisode({ episode: tracks[0] });
    });
    await waitForPreparedSource(queryClient);

    expect(fetchStub).toHaveBeenCalledOnce();

    const audioElement = getAudioElement();
    const playCallCount = playStub.play.mock.calls.length;
    let playContextsAtReturn: Array<unknown> = [];

    act(() => {
      audioElement.dispatchEvent(new Event('ended'));
      playContextsAtReturn = playStub.play.mock.contexts.slice(playCallCount);
    });

    expect(playContextsAtReturn).toEqual([audioElement]);
    expect(playStub.fetchCallCountsAtPlay[playCallCount]).toBe(1);
    expect(audioElement.src).toBe(tracks[1].enclosureUrl);
    expect(fetchStub).toHaveBeenCalledOnce();
  });

  it('should skip a song with no file, and start the song after it', async () => {
    const tracks = [
      createTrack(1),
      createTrack(2, { enclosureUrl: undefined }),
      createTrack(3),
    ];

    stubFeedRoute(albumSourceOf(tracks));

    const { queryClient, result } = await renderPlayer();

    act(() => {
      result.current.media.startEpisode({ episode: tracks[0] });
    });
    await waitForPreparedSource(queryClient);
    endMedia(getAudioElement());

    expect(result.current.media.episodeIdentity).toBe('song-3');
    expect(getAudioElement().src).toBe(tracks[2].enclosureUrl);
  });

  it('should start the save of the end position before play(), and save the end position of the song that ended', async () => {
    const tracks = createAlbum(2);

    stubFeedRoute(albumSourceOf(tracks));

    const { queryClient, result } = await renderPlayer();

    act(() => {
      result.current.media.startEpisode({ episode: tracks[0] });
    });
    await waitForPreparedSource(queryClient);

    const audioElement = await waitForMetadata(tracks[0].enclosureUrl!);
    const put = vi.spyOn(IDBObjectStore.prototype, 'put');
    const playCallCount = playStub.play.mock.calls.length;

    endMedia(audioElement);

    const endSaveIndex = put.mock.contexts.findIndex(
      (store) =>
        store instanceof IDBObjectStore && store.name === 'episodeSettings',
    );

    expect(put.mock.calls[endSaveIndex][0]).toEqual({
      currentTime: SONG_DURATION_IN_SECONDS,
      duration: SONG_DURATION_IN_SECONDS,
    });
    expect(put.mock.invocationCallOrder[endSaveIndex]).toBeLessThan(
      playStub.play.mock.invocationCallOrder[playCallCount],
    );

    const songOneReference = {
      episodeIdentity: tracks[0].identity,
      feedUrl: ALBUM_FEED_URL,
    };

    await waitFor(() =>
      expect(
        result.current.settings.getEpisodeSettingsItem(songOneReference),
      ).toEqual({
        currentTime: SONG_DURATION_IN_SECONDS,
        duration: SONG_DURATION_IN_SECONDS,
      }),
    );
    // No older write of the position of song 1 comes after the end save.
    await act(() => new Promise((resolve) => setTimeout(resolve, 700)));

    expect(
      result.current.settings.getEpisodeSettingsItem(songOneReference),
    ).toEqual({
      currentTime: SONG_DURATION_IN_SECONDS,
      duration: SONG_DURATION_IN_SECONDS,
    });
  });

  it('should pause and keep the song that the browser refused, and continue the order at a press on Play', async () => {
    const tracks = createAlbum(3);

    stubFeedRoute(albumSourceOf(tracks));

    const { queryClient, result } = await renderPlayer();

    act(() => {
      result.current.media.startEpisode({ episode: tracks[0] });
    });
    await waitForPreparedSource(queryClient);

    const audioElement = getAudioElement();
    const playOfSongTwoIndex = playStub.pendingPlays.length;

    endMedia(audioElement);
    await act(async () => {
      playStub.pendingPlays[playOfSongTwoIndex].reject(
        new DOMException('No user gesture', 'NotAllowedError'),
      );
    });

    expect(result.current.media.isPaused).toBe(true);
    expect(result.current.media.isStartInFlight).toBe(false);
    expect(result.current.media.episodeIdentity).toBe('song-2');
    expect(audioElement.src).toBe(tracks[1].enclosureUrl);
    expect(result.current.media.playOrder).toEqual(ALBUM_ORDER);

    const playCallCount = playStub.play.mock.calls.length;

    fireEvent.click(screen.getByLabelText('Play song'));

    expect(playStub.play.mock.contexts.slice(playCallCount)).toEqual([
      audioElement,
    ]);
    expect(audioElement.src).toBe(tracks[1].enclosureUrl);

    await startPlayback(audioElement, playStub.pendingPlays);
    endMedia(audioElement);

    expect(result.current.media.episodeIdentity).toBe('song-3');
    expect(audioElement.src).toBe(tracks[2].enclosureUrl);
  });

  it('should start the song after each song whose source fails, and show the load failure of the third failed song', async () => {
    const tracks = createAlbum(6);

    stubFeedRoute(albumSourceOf(tracks));

    const { queryClient, result } = await renderPlayer();

    act(() => {
      result.current.media.startEpisode({ episode: tracks[0] });
    });
    await waitForPreparedSource(queryClient);

    const audioElement = getAudioElement();

    endMedia(audioElement);

    expect(audioElement.src).toBe(tracks[1].enclosureUrl);

    failMedia(audioElement);

    expect(audioElement.src).toBe(tracks[2].enclosureUrl);
    expect(result.current.media.didError).toBe(false);
    expect(result.current.media.isPaused).toBe(false);

    failMedia(audioElement);

    expect(audioElement.src).toBe(tracks[3].enclosureUrl);

    failMedia(audioElement);

    expect(result.current.media.isPaused).toBe(true);
    expect(result.current.media.episodeIdentity).toBe('song-4');
    expect(audioElement.src).toBe(tracks[3].enclosureUrl);
    expect(
      await screen.findByText('⚠️ Failed to load song. Press play to retry.'),
    ).toBeInTheDocument();
  });

  it('should end Picture in Picture, and play the next song in an audio element, at the end of a video song', async () => {
    const tracks = [
      createTrack(1, { enclosureType: 'video/mp4' }),
      createTrack(2),
    ];

    stubFeedRoute(albumSourceOf(tracks));

    const { queryClient, result } = await renderPlayer();

    act(() => {
      result.current.media.startEpisode({ episode: tracks[0], isVideo: true });
    });
    await waitForPreparedSource(queryClient);

    const videoElement = document.querySelector('video')!;
    const exitPictureInPicture = vi
      .spyOn(Document.prototype, 'exitPictureInPicture')
      .mockResolvedValue(undefined);
    const playCallCount = playStub.play.mock.calls.length;

    Object.defineProperty(document, 'pictureInPictureElement', {
      configurable: true,
      get: () => videoElement,
    });
    act(() => {
      videoElement.dispatchEvent(new Event('ended'));
    });
    Reflect.deleteProperty(document, 'pictureInPictureElement');

    const audioElement = getAudioElement();

    expect(exitPictureInPicture).toHaveBeenCalledOnce();
    expect(document.querySelector('video')).toBeNull();
    expect(audioElement.src).toBe(tracks[1].enclosureUrl);
    expect(playStub.play.mock.contexts.slice(playCallCount)).toEqual([
      audioElement,
    ]);
    expect(exitPictureInPicture.mock.invocationCallOrder[0]).toBeLessThan(
      playStub.play.mock.invocationCallOrder[playCallCount],
    );
    expect(result.current.media.episodeIdentity).toBe('song-2');
  });

  it('should start nothing for a late answer after the visitor starts another episode', async () => {
    const tracks = createAlbum(3);
    const standardEpisode = {
      enclosureType: 'audio/wav',
      enclosureUrl: createSilentWavUrl(SONG_DURATION_IN_SECONDS),
      feedMediumKind: 'standard',
      feedTitle: 'Example Show',
      feedUrl: 'https://example.com/show.xml',
      identity: 'episode-1',
      title: 'Episode 1',
    } satisfies PodcastEpisode;
    let answerSource: ((source: PlayOrderSource) => void) | undefined;
    const fetchStub = stubFeedRoute(
      () =>
        new Promise((resolve) => {
          answerSource = resolve;
        }),
    );
    const { result } = await renderPlayer();

    act(() => {
      result.current.media.startEpisode({ episode: tracks[0] });
    });
    await waitFor(() => expect(fetchStub).toHaveBeenCalledOnce());
    endMedia(getAudioElement());
    act(() => {
      result.current.media.startEpisode({ episode: standardEpisode });
    });
    await act(async () => {
      answerSource!({ kind: 'album', tracks });
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(result.current.media.episodeIdentity).toBe(standardEpisode.identity);
    expect(getAudioElement().src).toBe(standardEpisode.enclosureUrl);
    expect(result.current.media.playOrder).toBeNull();
  });

  describe('track controls', () => {
    function createLongTrack(trackNumber: number) {
      return createTrack(trackNumber, {
        enclosureUrl: createSilentWavUrl(LONG_SONG_DURATION_IN_SECONDS),
      });
    }

    /** Starts `track`, and plays it when the source of the album is ready. */
    async function renderPlayingSong(
      tracks: Array<PlayOrderTrack>,
      track: PlayOrderTrack,
    ) {
      stubFeedRoute(albumSourceOf(tracks));

      const rendered = await renderPlayer();

      act(() => {
        rendered.result.current.media.startEpisode({ episode: track });
      });
      await waitForPreparedSource(rendered.queryClient);

      const audioElement = await waitForMetadata(track.enclosureUrl!);

      await startPlayback(audioElement, playStub.pendingPlays);

      return { ...rendered, audioElement };
    }

    it('should start song B at 0 at Next from song A at 1:30, and song A at 0 at Previous 2 seconds later', async () => {
      const tracks = [createLongTrack(1), createLongTrack(2)];
      const firstSongReference = {
        episodeIdentity: tracks[0].identity,
        feedUrl: ALBUM_FEED_URL,
      };
      const { audioElement, result } = await renderPlayingSong(
        tracks,
        tracks[0],
      );

      moveMediaTo(audioElement, 90);

      expect(result.current.media.mediaPlayerCurrentTime).toBe(90);

      fireEvent.click(getTrackControl('Next song'));

      expect(result.current.media.episodeIdentity).toBe('song-2');
      expect(audioElement.src).toBe(tracks[1].enclosureUrl);
      expect(result.current.media.currentTime).toBe(0);
      expect(result.current.media.playOrder).toEqual(ALBUM_ORDER);

      await waitForMetadata(tracks[1].enclosureUrl!);
      await startPlayback(audioElement, playStub.pendingPlays);
      moveMediaTo(audioElement, 2);
      await waitFor(() =>
        expect(
          result.current.settings.getEpisodeSettingsItem(firstSongReference)
            ?.currentTime,
        ).toBe(90),
      );

      fireEvent.click(getTrackControl('Previous song'));

      expect(result.current.media.episodeIdentity).toBe('song-1');
      expect(audioElement.src).toBe(tracks[0].enclosureUrl);
      expect(result.current.media.currentTime).toBe(0);
      expect(audioElement.currentTime).toBe(0);
    });

    it('should seek the song to 0, and not load its file again, at Previous at 10 seconds', async () => {
      const tracks = [createLongTrack(1), createLongTrack(2)];
      const { audioElement, result } = await renderPlayingSong(
        tracks,
        tracks[1],
      );
      const loadEvents: Array<string> = [];

      moveMediaTo(audioElement, 10);
      audioElement.addEventListener('emptied', () =>
        loadEvents.push('emptied'),
      );
      audioElement.addEventListener('loadstart', () =>
        loadEvents.push('loadstart'),
      );

      const playCallCount = playStub.play.mock.calls.length;

      fireEvent.click(getTrackControl('Previous song'));
      await act(() => new Promise((resolve) => setTimeout(resolve, 100)));

      expect(result.current.media.episodeIdentity).toBe('song-2');
      expect(getAudioElement()).toBe(audioElement);
      expect(audioElement.src).toBe(tracks[1].enclosureUrl);
      expect(audioElement.currentTime).toBe(0);
      expect(result.current.media.mediaPlayerCurrentTime).toBe(0);
      expect(playStub.play.mock.contexts.slice(playCallCount)).toEqual([
        audioElement,
      ]);
      expect(loadEvents).toEqual([]);
    });

    it('should start the prepared song at Next with no request, and call play() before the press returns', async () => {
      const tracks = createAlbum(3);
      const { audioElement, result } = await renderPlayingSong(
        tracks,
        tracks[0],
      );
      const fetchCallCount = vi.mocked(fetch).mock.calls.length;
      const playCallCount = playStub.play.mock.calls.length;
      let playContextsAtReturn: Array<unknown> = [];

      act(() => {
        getTrackControl('Next song').click();
        playContextsAtReturn = playStub.play.mock.contexts.slice(playCallCount);
      });

      expect(playContextsAtReturn).toEqual([audioElement]);
      expect(playStub.fetchCallCountsAtPlay[playCallCount]).toBe(
        fetchCallCount,
      );
      expect(vi.mocked(fetch)).toHaveBeenCalledTimes(fetchCallCount);
      expect(result.current.media.episodeIdentity).toBe('song-2');
      expect(result.current.media.size).toBe(1);
    });

    it('should turn Next off at the last song, and keep Previous on', async () => {
      const tracks = createAlbum(2);
      const { result } = await renderPlayingSong(tracks, tracks[1]);

      expect(getTrackControl('Next song')).toBeDisabled();
      expect(getTrackControl('Previous song')).toBeEnabled();
      expect(result.current.media.isNextEnabled).toBe(false);
    });

    it('should restart the first song at Previous', async () => {
      const tracks = createAlbum(2);
      const { audioElement, result } = await renderPlayingSong(
        tracks,
        tracks[0],
      );
      const playCallCount = playStub.play.mock.calls.length;

      moveMediaTo(audioElement, 0.5);
      fireEvent.click(getTrackControl('Previous song'));

      expect(result.current.media.episodeIdentity).toBe('song-1');
      expect(audioElement.src).toBe(tracks[0].enclosureUrl);
      expect(audioElement.currentTime).toBe(0);
      expect(result.current.media.mediaPlayerCurrentTime).toBe(0);
      expect(playStub.play.mock.contexts.slice(playCallCount)).toEqual([
        audioElement,
      ]);
    });

    it('should start the song before at Previous at 3 seconds or less, past a song with no file', async () => {
      const tracks = [
        createLongTrack(1),
        createTrack(2, { enclosureUrl: undefined }),
        createLongTrack(3),
      ];
      const { audioElement, result } = await renderPlayingSong(
        tracks,
        tracks[2],
      );

      moveMediaTo(audioElement, 3);
      fireEvent.click(getTrackControl('Previous song'));

      expect(result.current.media.episodeIdentity).toBe('song-1');
      expect(audioElement.src).toBe(tracks[0].enclosureUrl);
      expect(result.current.media.playOrder).toEqual(ALBUM_ORDER);
    });

    it('should start nothing at Next when no later song has a file, and keep the song and both controls on', async () => {
      const tracks = [
        createTrack(1),
        createTrack(2, { enclosureUrl: undefined }),
        createTrack(3, { enclosureUrl: undefined }),
      ];
      const { audioElement, result } = await renderPlayingSong(
        tracks,
        tracks[0],
      );
      const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause');
      const playCallCount = playStub.play.mock.calls.length;

      expect(getTrackControl('Next song')).toBeEnabled();

      fireEvent.click(getTrackControl('Next song'));

      expect(result.current.media.episodeIdentity).toBe('song-1');
      expect(audioElement.src).toBe(tracks[0].enclosureUrl);
      expect(result.current.media.isPaused).toBe(false);
      expect(pause).not.toHaveBeenCalled();
      expect(playStub.play).toHaveBeenCalledTimes(playCallCount);
      expect(getTrackControl('Next song')).toBeEnabled();
      expect(getTrackControl('Previous song')).toBeEnabled();
    });

    it('should turn both controls off while a start is in flight, and start nothing at a call of each handler', async () => {
      const tracks = createAlbum(3);

      stubFeedRoute(albumSourceOf(tracks));

      const { queryClient, result } = await renderPlayer();

      act(() => {
        result.current.media.startEpisode({ episode: tracks[1] });
      });
      await waitForPreparedSource(queryClient);

      expect(result.current.media.isStartInFlight).toBe(true);
      expect(getTrackControl('Next song')).toBeDisabled();
      expect(getTrackControl('Previous song')).toBeDisabled();

      const playCallCount = playStub.play.mock.calls.length;

      act(() => {
        result.current.media.next();
      });
      act(() => {
        result.current.media.previous();
      });

      expect(playStub.play).toHaveBeenCalledTimes(playCallCount);
      expect(result.current.media.episodeIdentity).toBe('song-2');
      expect(getAudioElement().src).toBe(tracks[1].enclosureUrl);
    });

    it('should turn both controls off while a press waits for the source, and start the next song when the source answers', async () => {
      const tracks = createAlbum(3);
      let answerSource: ((source: PlayOrderSource) => void) | undefined;
      const fetchStub = stubFeedRoute(
        () =>
          new Promise((resolve) => {
            answerSource = resolve;
          }),
      );
      const { result } = await renderPlayer();

      act(() => {
        result.current.media.startEpisode({ episode: tracks[0] });
      });
      await waitFor(() => expect(fetchStub).toHaveBeenCalledOnce());

      const audioElement = getAudioElement();

      await startPlayback(audioElement, playStub.pendingPlays);

      expect(getTrackControl('Next song')).toBeEnabled();

      fireEvent.click(getTrackControl('Next song'));

      expect(getTrackControl('Next song')).toBeDisabled();
      expect(getTrackControl('Previous song')).toBeDisabled();
      expect(audioElement.src).toBe(tracks[0].enclosureUrl);

      await act(async () => {
        answerSource!({ kind: 'album', tracks });
      });

      await waitFor(() =>
        expect(result.current.media.episodeIdentity).toBe('song-2'),
      );
      expect(audioElement.src).toBe(tracks[1].enclosureUrl);
      expect(fetchStub).toHaveBeenCalledOnce();
    });

    it('should start the next song and the song before at the track actions of the Media Session', async () => {
      const setActionHandler = vi.spyOn(
        navigator.mediaSession,
        'setActionHandler',
      );
      const tracks = createAlbum(3);
      const { audioElement, result } = await renderPlayingSong(
        tracks,
        tracks[1],
      );

      act(() => {
        lastActionHandlerOf(
          setActionHandler,
          'nexttrack',
        )?.({
          action: 'nexttrack',
        });
      });

      expect(result.current.media.episodeIdentity).toBe('song-3');
      expect(audioElement.src).toBe(tracks[2].enclosureUrl);

      await startPlayback(audioElement, playStub.pendingPlays);
      act(() => {
        lastActionHandlerOf(
          setActionHandler,
          'previoustrack',
        )?.({
          action: 'previoustrack',
        });
      });

      expect(result.current.media.episodeIdentity).toBe('song-2');
      expect(audioElement.src).toBe(tracks[1].enclosureUrl);
    });
  });

  describe('give-up time', () => {
    /**
     * Seeds the source in the cache, starts song 1, and ends it. The advance
     * then starts song 2, and its `play()` stays pending.
     */
    async function renderAdvanceToSongTwo() {
      const tracks = createAlbum(3);

      stubFeedRoute(albumSourceOf(tracks));

      const { queryClient, result } = await renderPlayer();

      queryClient.setQueryData(SOURCE_QUERY_KEY, { kind: 'album', tracks });
      vi.useFakeTimers(FAKE_TIMERS);
      act(() => {
        result.current.media.startEpisode({ episode: tracks[0] });
      });

      const audioElement = getAudioElement();

      endMedia(audioElement);

      expect(audioElement.src).toBe(tracks[1].enclosureUrl);

      return { audioElement, result };
    }

    it('should pause at 20 seconds after the end when the time of the next song does not move', async () => {
      const { result } = await renderAdvanceToSongTwo();

      await act(() => vi.advanceTimersByTimeAsync(19_999));

      expect(result.current.media.isPaused).toBe(false);

      await act(() => vi.advanceTimersByTimeAsync(1));

      expect(result.current.media.isPaused).toBe(true);
      expect(result.current.media.isStartInFlight).toBe(false);
      expect(result.current.media.episodeIdentity).toBe('song-2');
      expect(result.current.media.playOrder).toEqual(ALBUM_ORDER);
    });

    it('should not pause at 20 seconds after the end when the time of the next song moves', async () => {
      const { audioElement, result } = await renderAdvanceToSongTwo();

      Object.defineProperty(audioElement, 'currentTime', {
        configurable: true,
        get: () => 0.5,
        set: () => {},
      });
      await act(() => vi.advanceTimersByTimeAsync(20_000));
      Reflect.deleteProperty(audioElement, 'currentTime');

      expect(result.current.media.isPaused).toBe(false);
      expect(result.current.media.episodeIdentity).toBe('song-2');
    });

    it('should pause at once at a visibilitychange 25 seconds after the end, when the timer did not fire', async () => {
      const { result } = await renderAdvanceToSongTwo();
      const endedAt = Date.now();

      vi.setSystemTime(endedAt + 10_000);
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });

      expect(result.current.media.isPaused).toBe(false);

      vi.setSystemTime(endedAt + 25_000);
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });

      expect(result.current.media.isPaused).toBe(true);
      expect(result.current.media.episodeIdentity).toBe('song-2');
    });

    /**
     * Starts song 1 and ends it before the source answers. The feed route
     * answers `answerDelay` milliseconds after the end.
     */
    async function renderEndBeforeAnswer(answerDelay: number) {
      const tracks = createAlbum(3);

      stubFeedRoute(
        () =>
          new Promise((resolve) => {
            setTimeout(() => resolve({ kind: 'album', tracks }), answerDelay);
          }),
      );

      const { result } = await renderPlayer();

      vi.useFakeTimers(FAKE_TIMERS);
      act(() => {
        result.current.media.startEpisode({ episode: tracks[0] });
      });

      const audioElement = getAudioElement();

      endMedia(audioElement);

      expect(audioElement.src).toBe(tracks[0].enclosureUrl);

      return { audioElement, result, tracks };
    }

    it('should start the next song when the source answers 5 seconds after the end', async () => {
      const { audioElement, result, tracks } =
        await renderEndBeforeAnswer(5_000);

      await act(() => vi.advanceTimersByTimeAsync(5_000));

      expect(result.current.media.episodeIdentity).toBe('song-2');
      expect(audioElement.src).toBe(tracks[1].enclosureUrl);
      expect(result.current.media.isPaused).toBe(false);
    });

    it('should start nothing when the source answers 25 seconds after the end', async () => {
      const { audioElement, result, tracks } =
        await renderEndBeforeAnswer(25_000);

      await act(() => vi.advanceTimersByTimeAsync(20_000));

      expect(result.current.media.isPaused).toBe(true);

      const playCallCount = playStub.play.mock.calls.length;

      await act(() => vi.advanceTimersByTimeAsync(5_000));

      expect(result.current.media.episodeIdentity).toBe('song-1');
      expect(audioElement.src).toBe(tracks[0].enclosureUrl);
      expect(result.current.media.isPaused).toBe(true);
      expect(playStub.play).toHaveBeenCalledTimes(playCallCount);
    });
  });
  describe('list order', () => {
    /** Starts the entry at `position` of the list, as a tap on its row does. */
    function startListEntry(
      result: Awaited<ReturnType<typeof renderPlayer>>['result'],
      list: TestList,
      position: number,
    ) {
      act(() => {
        result.current.media.startEpisode({
          episode: episodeAt(list, position),
          listEntry: listEntryAt(list, position),
        });
      });
    }

    /** Starts the entry at `position` of the list, and plays it. */
    async function playListEntry(
      result: Awaited<ReturnType<typeof renderPlayer>>['result'],
      list: TestList,
      position: number,
    ) {
      startListEntry(result, list, position);

      const audioElement = await waitForMetadata(
        episodeAt(list, position).enclosureUrl!,
      );

      await startPlayback(audioElement, playStub.pendingPlays);
      await waitForListScan();

      return audioElement;
    }

    it('should start each next playable member at each end from row 3, and pause and keep the last member at its end', async () => {
      const list = createList([
        episodeEntry(createListEpisode('episode-0')),
        episodeEntry(createListEpisode('episode-1')),
        episodeEntry(createListEpisode('episode-2')),
        episodeEntry(createListEpisode('episode-3')),
        episodeEntry(createListEpisode('episode-4')),
        SHOW_ENTRY,
        UNAVAILABLE_ENTRY,
        episodeEntry(
          createListEpisode('episode-7', { enclosureUrl: undefined }),
        ),
        episodeEntry(createListEpisode('episode-8')),
      ]);
      const fetchStub = stubListRoutes(list);
      const { queryClient, result } = await renderPlayer();

      queryClient.setQueryData(LIST_SOURCE_QUERY_KEY, listSourceOf(list));
      startListEntry(result, list, 3);

      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 3));

      await waitForListScan();

      expect(entryRouteCallsOf(fetchStub)).toHaveLength(1);

      const audioElement = getAudioElement();

      endMedia(audioElement);

      expect(result.current.media.episodeIdentity).toBe('episode-4');
      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 4));
      expect(audioElement.src).toBe(episodeAt(list, 4).enclosureUrl);

      await waitForListScan();
      endMedia(audioElement);

      expect(result.current.media.episodeIdentity).toBe('episode-8');
      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 8));
      expect(result.current.media.isPaused).toBe(false);

      await waitForListScan();

      const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause');

      endMedia(audioElement);

      expect(pause).toHaveBeenCalled();
      expect(result.current.media.isPaused).toBe(true);
      expect(result.current.media.episodeIdentity).toBe('episode-8');
      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 8));
      expect(entryRouteCallsOf(fetchStub)).toHaveLength(1);
      expect(fetchStub).toHaveBeenCalledOnce();
    });

    it('should start the episode again at 0:00 at the end of position 7, when position 8 names the same episode', async () => {
      const repeatedEpisode = createListEpisode('episode-x');
      const list = createList([
        ...Array.from({ length: 7 }, () => SHOW_ENTRY),
        episodeEntry(repeatedEpisode),
        episodeEntry(repeatedEpisode),
        episodeEntry(createListEpisode('episode-9')),
      ]);

      stubListRoutes(list);

      const { queryClient, result } = await renderPlayer();

      seedList(queryClient, list);

      const audioElement = await playListEntry(result, list, 7);
      const playCallCount = playStub.play.mock.calls.length;

      moveMediaTo(audioElement, 0.9);
      endMedia(audioElement);

      expect(result.current.media.episodeIdentity).toBe('episode-x');
      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 8));
      expect(result.current.media.currentTime).toBe(0);
      expect(audioElement.currentTime).toBe(0);
      expect(playStub.play.mock.contexts.slice(playCallCount)).toEqual([
        audioElement,
      ]);
    });

    it('should show the mark on row 5 only, move it to row 40 at a tap with no pause and no restart, and start position 41 at the next end', async () => {
      const episodeX = createListEpisode('episode-x');
      const list = createList(
        Array.from({ length: 42 }, (_, position) => {
          if (position === 5 || position === 40) {
            return episodeEntry(episodeX);
          }

          return position === 6 || position === 41
            ? episodeEntry(createListEpisode(`episode-${position}`))
            : SHOW_ENTRY;
        }),
      );
      const queryClient = new QueryClient();

      stubListRoutes(list);
      seedList(queryClient, list);

      const { result } = await renderPlayer({
        page: (
          <ListEntryList
            feedUrl={LIST_FEED_URL}
            isMusicList={list.isMusicList}
            pairs={list.pairs}
            revision={list.revision}
          />
        ),
        queryClient,
      });
      const markOfRow = (rowButton: HTMLElement) =>
        rowButton.parentElement?.querySelector('[data-testid^="playRowMark-"]');
      const [rowFive, rowForty] = screen.getAllByRole('button', {
        name: /^Episode episode-x/,
      });

      fireEvent.click(rowFive);

      const audioElement = await waitForMetadata(episodeX.enclosureUrl!);

      await startPlayback(audioElement, playStub.pendingPlays);

      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 5));
      expect(screen.getAllByTestId(/^playRowMark-/)).toHaveLength(1);
      expect(markOfRow(rowFive)).toHaveAttribute(
        'data-testid',
        'playRowMark-pause',
      );
      expect(markOfRow(rowForty)).toBeNull();

      moveMediaTo(audioElement, 0.5);

      const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause');
      const playCallCount = playStub.play.mock.calls.length;

      fireEvent.click(rowForty);

      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 40));
      expect(result.current.media.isPaused).toBe(false);
      expect(audioElement.currentTime).toBe(0.5);
      expect(pause).not.toHaveBeenCalled();
      expect(playStub.play).toHaveBeenCalledTimes(playCallCount);
      expect(screen.getAllByTestId(/^playRowMark-/)).toHaveLength(1);
      expect(markOfRow(rowFive)).toBeNull();
      expect(markOfRow(rowForty)).toHaveAttribute(
        'data-testid',
        'playRowMark-pause',
      );

      await waitForListScan();
      endMedia(audioElement);

      expect(result.current.media.episodeIdentity).toBe('episode-41');
      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 41));
    });

    it('should play a music member of a mixed list at 1x with the track controls, and the podcast member after it at the saved rate with the skip buttons', async () => {
      const list = createList([
        episodeEntry(createListSong('song-1')),
        episodeEntry(createListEpisode('episode-2')),
      ]);

      stubListRoutes(list);

      const { queryClient, result } = await renderPlayer();

      seedList(queryClient, list);
      act(() => result.current.media.setPlaybackRate(1.5));

      const audioElement = await playListEntry(result, list, 0);

      expect(audioElement.playbackRate).toBe(1);
      expect(getTrackControl('Next song')).toBeEnabled();
      expect(screen.queryByLabelText('Skip 30 seconds')).toBeNull();
      expect(screen.queryByRole('combobox')).toBeNull();

      endMedia(audioElement);
      await waitForMetadata(episodeAt(list, 1).enclosureUrl!);

      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 1));
      expect(audioElement.playbackRate).toBe(1.5);
      expect(
        screen.getByRole('button', { name: 'Skip 30 seconds' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('combobox')).toHaveValue('1½');
      expect(screen.queryByLabelText('Next song')).toBeNull();
    });

    it('should resume a podcast member at its saved position, and start a music member at 0', async () => {
      const longFile = { enclosureUrl: createSilentWavUrl(120) };
      const list = createList([
        episodeEntry(createListEpisode('episode-1')),
        episodeEntry(createListEpisode('episode-2', longFile)),
        episodeEntry(
          createListSong('song-3', {
            enclosureUrl: createSilentWavUrl(120),
          }),
        ),
      ]);

      stubListRoutes(list);

      const { queryClient, result } = await renderPlayer();

      seedList(queryClient, list);

      for (const position of [1, 2]) {
        const episode = episodeAt(list, position);

        await act(() =>
          result.current.settings.setEpisodeSettingsItem(
            { episodeIdentity: episode.identity, feedUrl: episode.feedUrl },
            { currentTime: 30, duration: 120 },
          ),
        );
      }

      const audioElement = await playListEntry(result, list, 0);

      endMedia(audioElement);

      expect(result.current.media.episodeIdentity).toBe('episode-2');
      expect(result.current.media.currentTime).toBe(30);

      await waitForMetadata(longFile.enclosureUrl);
      await startPlayback(audioElement, playStub.pendingPlays);
      await waitForListScan();
      endMedia(audioElement);

      expect(result.current.media.episodeIdentity).toBe('song-3');
      expect(result.current.media.currentTime).toBe(0);
    });

    it('should start a finished podcast member at 0, and play it', async () => {
      const longFile = { enclosureUrl: createSilentWavUrl(120) };
      const list = createList([
        episodeEntry(createListEpisode('episode-1')),
        episodeEntry(createListEpisode('episode-2', longFile)),
        episodeEntry(createListEpisode('episode-3')),
      ]);

      stubListRoutes(list);

      const { queryClient, result } = await renderPlayer();

      seedList(queryClient, list);

      const finishedEpisode = episodeAt(list, 1);

      await act(() =>
        result.current.settings.setEpisodeSettingsItem(
          {
            episodeIdentity: finishedEpisode.identity,
            feedUrl: finishedEpisode.feedUrl,
          },
          { currentTime: 119.5, duration: 120 },
        ),
      );

      const audioElement = await playListEntry(result, list, 0);
      const playCallCount = playStub.play.mock.calls.length;

      endMedia(audioElement);

      expect(result.current.media.episodeIdentity).toBe('episode-2');
      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 1));
      expect(result.current.media.currentTime).toBe(0);
      expect(playStub.play.mock.contexts.slice(playCallCount)).toEqual([
        audioElement,
      ]);

      await waitForMetadata(longFile.enclosureUrl);

      expect(audioElement.currentTime).toBe(0);

      await startPlayback(audioElement, playStub.pendingPlays);

      expect(result.current.media.isPaused).toBe(false);
      expect(result.current.media.isStartInFlight).toBe(false);
      expect(result.current.media.episodeIdentity).toBe('episode-2');
    });

    it('should turn Next off at the last position, and start the playable member before a music member at Previous', async () => {
      const list = createList(
        [
          episodeEntry(createListSong('song-1')),
          SHOW_ENTRY,
          episodeEntry(createListSong('song-3')),
        ],
        { isMusicList: true },
      );

      stubListRoutes(list);

      const { queryClient, result } = await renderPlayer();

      seedList(queryClient, list);
      await playListEntry(result, list, 2);

      expect(getTrackControl('Next song')).toBeDisabled();
      expect(getTrackControl('Previous song')).toBeEnabled();

      fireEvent.click(getTrackControl('Previous song'));

      await waitFor(() =>
        expect(result.current.media.episodeIdentity).toBe('song-1'),
      );
      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 0));
    });

    it('should start nothing at Next when each later entry is a show or unavailable, and keep the member playing', async () => {
      const list = createList(
        [episodeEntry(createListSong('song-1')), SHOW_ENTRY, UNAVAILABLE_ENTRY],
        { isMusicList: true },
      );

      stubListRoutes(list);

      const { queryClient, result } = await renderPlayer();

      seedList(queryClient, list);

      const audioElement = await playListEntry(result, list, 0);
      const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause');
      const playCallCount = playStub.play.mock.calls.length;

      expect(getTrackControl('Next song')).toBeEnabled();

      fireEvent.click(getTrackControl('Next song'));
      await waitForListScan();

      expect(result.current.media.episodeIdentity).toBe('song-1');
      expect(audioElement.src).toBe(episodeAt(list, 0).enclosureUrl);
      expect(result.current.media.isPaused).toBe(false);
      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 0));
      expect(pause).not.toHaveBeenCalled();
      expect(playStub.play).toHaveBeenCalledTimes(playCallCount);
    });

    it('should play a podcast episode of a musicL list with the skip buttons, the speed control, and its saved position', async () => {
      const list = createList(
        [
          episodeEntry(
            createListEpisode('episode-1', {
              enclosureUrl: createSilentWavUrl(120),
            }),
          ),
          episodeEntry(createListSong('song-2')),
        ],
        { isMusicList: true },
      );
      const episode = episodeAt(list, 0);

      stubListRoutes(list);

      const { queryClient, result } = await renderPlayer();

      seedList(queryClient, list);
      act(() => result.current.media.setPlaybackRate(1.5));
      await act(() =>
        result.current.settings.setEpisodeSettingsItem(
          { episodeIdentity: episode.identity, feedUrl: episode.feedUrl },
          { currentTime: 30, duration: 120 },
        ),
      );
      startListEntry(result, list, 0);

      const audioElement = await waitForMetadata(episode.enclosureUrl!);

      expect(result.current.media.currentTime).toBe(30);
      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 0));
      expect(audioElement.playbackRate).toBe(1.5);
      expect(
        screen.getByRole('button', { name: 'Skip 30 seconds' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('combobox')).toBeInTheDocument();
      expect(screen.queryByLabelText('Next song')).toBeNull();
    });

    it('should give a music episode its album order, and a podcast episode no order, when a new list no longer holds the pair', async () => {
      const song = createListSong('song-1');
      const podcastEpisode = createListEpisode('episode-1');
      const list = createList([
        SHOW_ENTRY,
        episodeEntry(song),
        episodeEntry(podcastEpisode),
      ]);
      const newList = createList([SHOW_ENTRY], { revision: 'revision-2' });

      stubListRoutes(list, async (feedUrl) =>
        feedUrl === ALBUM_FEED_URL
          ? { kind: 'album', tracks: [createTrack(1)] }
          : listSourceOf(list),
      );

      const { queryClient, result } = await renderPlayer();

      seedList(queryClient, list);
      startListEntry(result, list, 1);
      act(() => {
        queryClient.setQueryData(LIST_SOURCE_QUERY_KEY, listSourceOf(newList));
      });

      await waitFor(() =>
        expect(result.current.media.playOrder).toEqual(ALBUM_ORDER),
      );

      seedList(queryClient, list);
      startListEntry(result, list, 2);

      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 2));

      act(() => {
        queryClient.setQueryData(LIST_SOURCE_QUERY_KEY, listSourceOf(newList));
      });

      await waitFor(() => expect(result.current.media.playOrder).toBeNull());
    });

    it('should count one failed try when the error event and the start result both report it while the next page loads', async () => {
      const list = createList(
        Array.from({ length: 30 }, (_, position) =>
          episodeEntry(createListEpisode(`episode-${position}`)),
        ),
      );
      const queryClient = new QueryClient();

      stubListRoutes(list);
      queryClient.setQueryData(LIST_SOURCE_QUERY_KEY, listSourceOf(list));
      queryClient.setQueryData(
        ['listEntries', list.revision, 0],
        list.answers.slice(0, 25),
      );

      const { result } = await renderPlayer({ queryClient });
      const audioElement = await playListEntry(result, list, 23);

      endMedia(audioElement);

      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 24));

      // Position 25 is on the second page, which is not in the cache yet.
      await act(async () => {
        audioElement.dispatchEvent(new Event('error'));
        playStub.pendingPlays
          .at(-1)!
          .reject(new DOMException('No supported source', 'NotSupportedError'));
      });
      await waitForListScan();

      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 25));

      // The failure of position 25 is the second failed try of 3, so the
      // advance starts position 26 (R33).
      failMedia(audioElement);

      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 26));
      expect(result.current.media.isPaused).toBe(false);
      expect(result.current.media.didError).toBe(false);
    });

    it('should start nothing when the visitor moves the order to another row of the episode while the advance waits for the next page', async () => {
      const episodeX = createListEpisode('episode-x');
      const list = createList(
        Array.from({ length: 30 }, (_, position) => {
          if (position === 3 || position === 10) {
            return episodeEntry(episodeX);
          }

          return position === 25
            ? episodeEntry(createListEpisode('episode-25'))
            : SHOW_ENTRY;
        }),
      );
      const queryClient = new QueryClient();
      const answerRoutes = stubListRoutes(list).getMockImplementation()!;

      let answerSecondPage = () => {};

      const secondPageAnswer = new Promise<void>((resolve) => {
        answerSecondPage = resolve;
      });

      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          if (String(init?.body).includes('episode-25')) {
            await secondPageAnswer;
          }

          return answerRoutes(input, init);
        }),
      );
      queryClient.setQueryData(LIST_SOURCE_QUERY_KEY, listSourceOf(list));
      queryClient.setQueryData(
        ['listEntries', list.revision, 0],
        list.answers.slice(0, 25),
      );

      const { result } = await renderPlayer({
        page: (
          <ListEntryList
            feedUrl={LIST_FEED_URL}
            isMusicList={list.isMusicList}
            pairs={list.pairs}
            revision={list.revision}
          />
        ),
        queryClient,
      });
      const audioElement = await playListEntry(result, list, 10);
      const [rowThree] = screen.getAllByRole('button', {
        name: /^Episode episode-x/,
      });

      endMedia(audioElement);
      fireEvent.click(rowThree);

      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 3));

      await act(async () => {
        answerSecondPage();
      });
      await waitForListScan();

      expect(result.current.media.episodeIdentity).toBe('episode-x');
      expect(result.current.media.playOrder).toEqual(listOrderAt(list, 3));
      expect(audioElement.src).toBe(episodeX.enclosureUrl);
    });

    describe('after a reload', () => {
      const episodeX = createListEpisode('episode-x');
      const nextEpisode = createListEpisode('episode-61');
      // Position 60 holds episode X, and position 61 holds the episode after
      // it.
      const list = createList(
        Array.from({ length: 100 }, (_, position) => {
          if (position === 60) {
            return episodeEntry(episodeX);
          }

          return position === 61 ? episodeEntry(nextEpisode) : SHOW_ENTRY;
        }),
      );

      /** Plays position 60 of the list, saves the player state, and ends the render. */
      async function saveOrderAtPositionSixty() {
        stubListRoutes(list);

        const firstRender = await renderPlayer();

        seedList(firstRender.queryClient, list);
        startListEntry(firstRender.result, list, 60);
        await act(() => new Promise((resolve) => setTimeout(resolve, 700)));
        firstRender.unmount();
      }

      it('should move the order from position 60 to 63 after 3 new entries at the top, and start position 64 at the next end', async () => {
        await saveOrderAtPositionSixty();

        const newList = createList(
          [SHOW_ENTRY, SHOW_ENTRY, SHOW_ENTRY, ...list.answers],
          { revision: 'revision-2' },
        );
        const fetchStub = stubListRoutes(newList);
        const { result } = await renderPlayer();

        await waitFor(() =>
          expect(result.current.media.playOrder).toEqual(
            listOrderAt(newList, 63),
          ),
        );
        await waitForListScan();

        expect(entryRouteCallsOf(fetchStub)).toHaveLength(1);

        endMedia(getAudioElement());

        expect(result.current.media.episodeIdentity).toBe('episode-61');
        expect(result.current.media.playOrder).toEqual(
          listOrderAt(newList, 64),
        );
      });

      it('should keep the position of the order for a list with the same revision', async () => {
        await saveOrderAtPositionSixty();
        stubListRoutes(list);

        const { queryClient, result } = await renderPlayer();

        await waitFor(() =>
          expect(queryClient.getQueryState(LIST_SOURCE_QUERY_KEY)?.status).toBe(
            'success',
          ),
        );
        await waitForListScan();

        expect(result.current.media.playOrder).toEqual(listOrderAt(list, 60));

        endMedia(getAudioElement());

        expect(result.current.media.episodeIdentity).toBe('episode-61');
        expect(result.current.media.playOrder).toEqual(listOrderAt(list, 61));
      });

      it('should keep the order when the read of the list fails, and pause at the end of the member', async () => {
        await saveOrderAtPositionSixty();
        stubListRoutes(list, async () => {
          throw new Error('The feed route failed');
        });

        const queryClient = new QueryClient({
          defaultOptions: { queries: { retry: false } },
        });
        const { result } = await renderPlayer({ queryClient });

        await waitFor(() =>
          expect(queryClient.getQueryState(LIST_SOURCE_QUERY_KEY)?.status).toBe(
            'error',
          ),
        );

        const audioElement = getAudioElement();

        act(() => {
          result.current.media.playPause();
        });
        await startPlayback(audioElement, playStub.pendingPlays);

        expect(result.current.media.isPaused).toBe(false);

        endMedia(audioElement);

        await waitFor(() => expect(result.current.media.isPaused).toBe(true));
        expect(result.current.media.episodeIdentity).toBe('episode-x');
        expect(result.current.media.playOrder).toEqual(listOrderAt(list, 60));
      });
    });
  });
});
