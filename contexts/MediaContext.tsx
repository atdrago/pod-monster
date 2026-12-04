import { skipToken, useQuery } from '@tanstack/react-query';
import {
  type FunctionComponent,
  type PropsWithChildren,
  type Dispatch,
  type RefObject,
  type SetStateAction,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useMemo,
} from 'react';
import { flushSync } from 'react-dom';
import { useDebouncedCallback } from 'use-debounce';

import { useSettingsContext } from 'contexts/SettingsContext';
import { usePlayOrderAdvance } from 'hooks/usePlayOrderAdvance';
import { useStateWithDebounce } from 'hooks/useStateWithDebounce';
import { fetchPodcastEpisodeChapters } from 'rest/fetchPodcastEpisodeChapters';
import type { Chapter, ImageDimensions } from 'types';
import type { ListEntryOrigin, PlayOrder } from 'types/PlayOrder';
import type { PodcastEpisode } from 'types/PodcastFeed';
import { bufferedTimeRangesToTuples } from 'utils/bufferedTimeRangesToTuples';
import { getEpisodeStartTime } from 'utils/episodeStartTime';
import type { MediumKind } from 'utils/mediumKind';
import type { PlaybackRate } from 'utils/playbackRates';
import {
  albumOrderOf,
  playOrderOnStart,
  transportPairOf,
} from 'utils/playOrder';

export interface StartEpisodeOptions {
  episode: Pick<
    PodcastEpisode,
    | 'chaptersUrl'
    | 'enclosureType'
    | 'enclosureUrl'
    | 'feedAuthor'
    | 'feedImage'
    | 'feedMediumKind'
    | 'feedTitle'
    | 'feedUrl'
    | 'identity'
    | 'image'
    | 'title'
  >;
  episodeImageDimensions?: ImageDimensions;
  /**
   * True for a start by the advance of a Play order (KTD17). The start keeps
   * the Play order, because the start rule gives a new order to a member that
   * is not in the player. A member of a list order also has `listEntry`, which
   * moves the list order to its position. The start also keeps the size of
   * the player. Each start with no mark ends the advance in flight (KTD18).
   */
  isAdvance?: boolean;
  isVideo?: boolean;
  /**
   * The list entry of the start: the entry of a play row of a list page, or a
   * member of a list order that the advance starts. The start gives the list
   * order at its position, also to a music episode (R27).
   */
  listEntry?: ListEntryOrigin;
  /**
   * The time, in seconds, at which the episode starts. With no time, a music
   * episode that is not in the player starts at 0 (R37), and so does an
   * episode at its end (KTD24). Each other episode that is not in the player
   * starts at its saved position, and the episode in the player plays on from
   * where it is.
   */
  startTime?: number;
}

/**
 * The result of a call of `startEpisode`.
 *
 * - `ignored`: the call changed nothing, because the episode has no file or
 *   the hydration from IndexedDB did not end.
 * - `playing`: the promise of `play()` resolved.
 * - `aborted`: a newer start or a pause stopped this start before it played.
 *   `play()` rejected with `AbortError`, and that is not an error.
 * - `failed`: `play()` rejected for another reason, or the player has no media
 *   element. `error` holds the reason. For example, the name
 *   `NotAllowedError` means that the browser refused the start.
 */
type StartEpisodeResult =
  | { error: unknown; status: 'failed' }
  | { status: 'aborted' }
  | { status: 'ignored' }
  | { status: 'playing' };

interface MediaContext {
  audioRef: RefObject<HTMLAudioElement | null>;
  chapters: Array<Chapter> | null | undefined;
  chaptersUrl: string | null;
  currentChapter: Chapter | null;
  currentChapterIndex: number;
  currentTime: number;
  didError: boolean;
  duration: number;
  episodeIdentity: string | null;
  episodeImage: string | null;
  episodeImageDimensions: { height: number; width: number } | null;
  episodeTitle: string | null;
  /**
   * The author of the show of the episode in the player. The Media Session
   * shows it as the artist of a song (R42).
   */
  feedAuthor: string | null;
  feedImage: string | null;
  feedTitle: string | null;
  feedUrl: string | null;
  /**
   * The `ended` handler of the media element. With a Play order, it saves the
   * end position and starts the next member in the task of `ended` (KTD17).
   * With no order, or after the last member, the player pauses.
   */
  handleMediaEnded: (mediaElement: HTMLMediaElement) => void;
  /**
   * The `error` handler of the media element. When the advance started the
   * member that failed, the member after it starts, for at most 3 members
   * (KTD18). Else the player pauses and shows its load failure.
   */
  handleMediaError: () => void;
  isLoadingAtCurrentTime: boolean;
  isMuted: boolean;
  /**
   * True while a press on Next can start a member (R40, R41): the episode in
   * the player has the track controls, no start is in flight, no press waits
   * for the source of the order, and the player does not know that the order
   * has no later position.
   */
  isNextEnabled: boolean;
  isPaused: boolean;
  /**
   * True while a press on Previous can start a member (R40, R41): the episode
   * in the player has the track controls and a Play order, no start is in
   * flight, and no press waits for the source of the order.
   */
  isPreviousEnabled: boolean;
  /**
   * True from a call of `startEpisode` until the media element plays, fails,
   * or a pause stops the start. The `playing` event, the `error` event, and
   * the settled `play()` of the newest start clear it. While it is true, the
   * player does not pause at an `abort` event, and it ignores the time that
   * the element reports (KTD14).
   */
  isStartInFlight: boolean;
  isTranscriptVisibleAsSubtitle: boolean;
  mediaPlayerCurrentTime: number;
  mediaPlayerCurrentTimeDebounced: number;
  /** The medium kind of the show of the episode in the player (KTD16). */
  mediumKind: MediumKind;
  /**
   * Next of the track controls (R40). It starts the next playable member of
   * the Play order through `startEpisode`. When no later member can play, the
   * press changes nothing. While `isNextEnabled` is false, it does nothing.
   */
  next: () => void;
  pause: () => void;
  /**
   * The Play order of the episode in the player (KTD15), or null for no
   * order. `startEpisode` sets it by the start rule (R26 to R29), in the same
   * commit as the episode. The settings save it, and the hydration restores
   * it.
   */
  playOrder: PlayOrder | null;
  playPause: () => Promise<void>;
  /**
   * The saved rate of the visitor. A music episode plays at 1x, and this rate
   * applies to each other episode (R38).
   */
  playbackRate: PlaybackRate;
  /**
   * Previous of the track controls (R40). Above 3 seconds, it starts the
   * episode in the player again at 0:00. Else it starts the previous playable
   * member, and at the first member it starts the episode again. While
   * `isPreviousEnabled` is false, it does nothing.
   */
  previous: () => void;
  progressEventBufferedTuples: Array<[number, number]>;
  resetMediaContext: () => void;
  seekBackward: (details: Partial<MediaSessionActionDetails>) => void;
  seekForward: (details: Partial<MediaSessionActionDetails>) => void;
  setChaptersUrl: Dispatch<SetStateAction<string | null>>;
  setCurrentTime: Dispatch<SetStateAction<number>>;
  setDidError: Dispatch<SetStateAction<boolean>>;
  setDuration: Dispatch<SetStateAction<number>>;
  setEpisodeIdentity: Dispatch<SetStateAction<string | null>>;
  setEpisodeImage: Dispatch<SetStateAction<string | null>>;
  setEpisodeImageDimensions: Dispatch<
    SetStateAction<{ height: number; width: number } | null>
  >;
  setEpisodeTitle: Dispatch<SetStateAction<string | null>>;
  setFeedAuthor: Dispatch<SetStateAction<string | null>>;
  setFeedImage: Dispatch<SetStateAction<string | null>>;
  setFeedTitle: Dispatch<SetStateAction<string | null>>;
  setFeedUrl: Dispatch<SetStateAction<string | null>>;
  setIsMuted: Dispatch<SetStateAction<boolean>>;
  setIsPaused: Dispatch<SetStateAction<boolean>>;
  setIsStartInFlight: Dispatch<SetStateAction<boolean>>;
  setIsTranscriptVisibleAsSubtitle: Dispatch<SetStateAction<boolean>>;
  setMediaPlayerCurrentTime: Dispatch<SetStateAction<number>>;
  setMediumKind: Dispatch<SetStateAction<MediumKind>>;
  setPlayOrder: Dispatch<SetStateAction<PlayOrder | null>>;
  setPlaybackRate: Dispatch<SetStateAction<PlaybackRate>>;
  setProgressEventBufferedTuples: Dispatch<
    SetStateAction<Array<[number, number]>>
  >;
  setSize: Dispatch<SetStateAction<1 | 2>>;
  setSrc: Dispatch<SetStateAction<string | null>>;
  setSrcType: Dispatch<SetStateAction<string | null>>;
  setVolume: Dispatch<SetStateAction<number>>;
  size: 1 | 2;
  src: string | null;
  srcType: string | null;
  /**
   * The one start function of an episode (KTD14). The Play button, a share
   * link, and each later start path call it from an event handler.
   *
   * - An episode that is not in the player loads at `startTime`. With no
   *   `startTime`, a music episode loads at 0, and each other episode loads
   *   at its saved position, else at 0.
   * - The episode in the player seeks to `startTime`. With no `startTime`, it
   *   plays on from where it is. After an error, the element loads the file
   *   again.
   * - The start rule sets the Play order. A start with `listEntry` gets the
   *   list order at its position. Each other start of the episode in the
   *   player keeps its order. A different music episode gets its album order,
   *   and each other episode gets no order. A start by the advance keeps the
   *   order (`isAdvance`), or moves a list order to its `listEntry`.
   * - Before the hydration from IndexedDB ends, the call does nothing. The
   *   saved position is not known yet, and the hydration replaces the state.
   *
   * The function commits the new state with `flushSync`, and then calls
   * `play()` on the media element before it returns its promise. Thus, the
   * start runs in the task of its trigger, as a locked phone needs. The
   * `<audio>` element stays the same node, so a new file loads in the element
   * that the visitor started. Because of `flushSync`, do not call the function
   * from a render or from an effect.
   *
   * The promise never rejects. It resolves with the result of the start.
   */
  startEpisode: (options: StartEpisodeOptions) => Promise<StartEpisodeResult>;
  videoRef: RefObject<HTMLVideoElement | null>;
  volume: number;
}

const mediaContextDefaults: MediaContext = {
  audioRef: { current: null },
  chapters: null,
  chaptersUrl: null,
  currentChapter: null,
  currentChapterIndex: -1,
  currentTime: 0,
  didError: false,
  duration: 0,
  episodeIdentity: null,
  episodeImage: null,
  episodeImageDimensions: null,
  episodeTitle: null,
  feedAuthor: null,
  feedImage: null,
  feedTitle: null,
  feedUrl: null,
  handleMediaEnded: (_) => {},
  handleMediaError: () => {},
  isLoadingAtCurrentTime: false,
  isMuted: false,
  isNextEnabled: false,
  isPaused: true,
  isPreviousEnabled: false,
  isStartInFlight: false,
  isTranscriptVisibleAsSubtitle: true,
  mediaPlayerCurrentTime: 0,
  mediaPlayerCurrentTimeDebounced: 0,
  mediumKind: 'standard',
  next: () => {},
  pause: () => {},
  playOrder: null,
  playPause: async () => {},
  playbackRate: 1,
  previous: () => {},
  progressEventBufferedTuples: [],
  resetMediaContext: () => {},
  seekBackward: () => {},
  seekForward: () => {},
  setChaptersUrl: (_) => {},
  setCurrentTime: (_) => {},
  setDidError: (_) => {},
  setDuration: (_) => {},
  setEpisodeIdentity: (_) => {},
  setEpisodeImage: (_) => {},
  setEpisodeImageDimensions: (_) => {},
  setEpisodeTitle: (_) => {},
  setFeedAuthor: (_) => {},
  setFeedImage: (_) => {},
  setFeedTitle: (_) => {},
  setFeedUrl: (_) => {},
  setIsMuted: (_) => {},
  setIsPaused: (_) => {},
  setIsStartInFlight: (_) => {},
  setIsTranscriptVisibleAsSubtitle: (_) => {},
  setMediaPlayerCurrentTime: (_) => {},
  setMediumKind: (_) => {},
  setPlayOrder: (_) => {},
  setPlaybackRate: (_) => {},
  setProgressEventBufferedTuples: (_) => {},
  setSize: (_) => {},
  setSrc: (_) => {},
  setSrcType: (_) => {},
  setVolume: (_) => {},
  size: 1,
  src: null,
  srcType: null,
  startEpisode: async () => ({ status: 'ignored' }),
  videoRef: { current: null },
  volume: 1,
};

const MediaContext = createContext<MediaContext | undefined>(undefined);

/**
 * The part of the player that a play row reads (KTD22): the episode in the
 * player, its play state, the start-in-flight flag, the Play order, and the
 * functions that a row calls. A row of a list page sets the Play order to
 * move the list order to its position (R45). The value changes only when one of these
 * changes, so a `timeupdate` event causes no render of a row.
 */
export type MediaPlaybackContextValue = Pick<
  MediaContext,
  | 'episodeIdentity'
  | 'feedUrl'
  | 'isPaused'
  | 'isStartInFlight'
  | 'playOrder'
  | 'playPause'
  | 'setPlayOrder'
  | 'startEpisode'
>;

const mediaPlaybackContextDefaults: MediaPlaybackContextValue = {
  episodeIdentity: mediaContextDefaults.episodeIdentity,
  feedUrl: mediaContextDefaults.feedUrl,
  isPaused: mediaContextDefaults.isPaused,
  isStartInFlight: mediaContextDefaults.isStartInFlight,
  playOrder: mediaContextDefaults.playOrder,
  playPause: mediaContextDefaults.playPause,
  setPlayOrder: mediaContextDefaults.setPlayOrder,
  startEpisode: mediaContextDefaults.startEpisode,
};

const MediaPlaybackContext = createContext<
  MediaPlaybackContextValue | undefined
>(undefined);

export const DEFAULT_SEEK_BACKWARD_OFFSET = 15;
export const DEFAULT_SEEK_FORWARD_OFFSET = 30;

export const MediaProvider: FunctionComponent<PropsWithChildren<unknown>> = ({
  children,
}) => {
  const {
    getEpisodeSettingsItem,
    hydratedMediaPlayerSettings,
    isDoneHydratingFromIdb,
    setEpisodeSettingsItem,
    setMediaPlayerSettings,
  } = useSettingsContext();

  const [chaptersUrl, setChaptersUrl] = useState<string | null>(
    mediaContextDefaults.chaptersUrl,
  );
  const [
    mediaPlayerCurrentTime,
    mediaPlayerCurrentTimeDebounced,
    setMediaPlayerCurrentTime,
  ] = useStateWithDebounce(mediaContextDefaults.currentTime, 500, {
    maxWait: 5000,
  });
  const [progressEventBufferedTuples, setProgressEventBufferedTuples] =
    useState(mediaContextDefaults.progressEventBufferedTuples);
  const [currentTime, setCurrentTime] = useState(
    mediaContextDefaults.currentTime,
  );
  const [duration, setDuration] = useState<number>(
    mediaContextDefaults.duration,
  );
  const [didError, setDidError] = useState(false);
  const [episodeIdentity, setEpisodeIdentity] = useState(
    mediaContextDefaults.episodeIdentity,
  );
  const [episodeImage, setEpisodeImage] = useState(
    mediaContextDefaults.episodeImage,
  );
  const [episodeImageDimensions, setEpisodeImageDimensions] = useState(
    mediaContextDefaults.episodeImageDimensions,
  );
  const [episodeTitle, setEpisodeTitle] = useState(
    mediaContextDefaults.episodeTitle,
  );
  const [feedAuthor, setFeedAuthor] = useState(mediaContextDefaults.feedAuthor);
  const [feedImage, setFeedImage] = useState(mediaContextDefaults.feedImage);
  const [feedTitle, setFeedTitle] = useState(mediaContextDefaults.feedTitle);
  const [feedUrl, setFeedUrl] = useState(mediaContextDefaults.feedUrl);
  const [isMuted, setIsMuted] = useState<boolean>(mediaContextDefaults.isMuted);
  const [isPaused, setIsPaused] = useState<boolean>(
    mediaContextDefaults.isPaused,
  );
  const [isStartInFlight, setIsStartInFlight] = useState(
    mediaContextDefaults.isStartInFlight,
  );
  const [isTranscriptVisibleAsSubtitle, setIsTranscriptVisibleAsSubtitle] =
    useState(mediaContextDefaults.isTranscriptVisibleAsSubtitle);
  const [mediumKind, setMediumKind] = useState<MediumKind>(
    mediaContextDefaults.mediumKind,
  );
  const [playOrder, setPlayOrder] = useState<PlayOrder | null>(
    mediaContextDefaults.playOrder,
  );
  const [playbackRate, setPlaybackRate] = useState<PlaybackRate>(1);
  const [src, setSrc] = useState<string | null>(mediaContextDefaults.src);
  const [srcType, setSrcType] = useState<string | null>(
    mediaContextDefaults.srcType,
  );
  const [size, setSize] = useState<1 | 2>(mediaContextDefaults.size);
  const [volume, setVolume] = useState<number>(mediaContextDefaults.volume);

  const [isMediaStateHydrated, setIsMediaStateHydrated] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // Each start gets the next id. A start that a newer start replaced does not
  // clear `isStartInFlight` when its `play()` settles.
  const startRunIdRef = useRef(0);
  // Each advance of the Play order gets the next id (KTD18). A start, a pause,
  // or a reset by the visitor also moves the id on. Thus, a late answer of the
  // advance in flight starts nothing, and its give-up pauses nothing.
  const advanceRunIdRef = useRef(0);
  const lastPositionRef = useRef<{
    duration: number;
    episodeIdentity: string | null;
    feedUrl: string | null;
    time: number;
  } | null>(null);

  const setEpisodeSettingsItemDebounced = useDebouncedCallback(
    setEpisodeSettingsItem,
    500,
    { maxWait: 5000 },
  );

  /**
   * Hydrate the state one time, in the first render after the settings
   * hydrate. The saved position of the episode is the one source of its time.
   * An episode that the visitor chose before this render stays in the player.
   */
  if (isDoneHydratingFromIdb && !isMediaStateHydrated) {
    setIsMediaStateHydrated(true);

    if (hydratedMediaPlayerSettings !== undefined && src === null) {
      const hydratedCurrentTime =
        getEpisodeSettingsItem({
          episodeIdentity: hydratedMediaPlayerSettings.episodeIdentity,
          feedUrl: hydratedMediaPlayerSettings.feedUrl,
        })?.currentTime ?? 0;
      const hydratedMediumKind =
        hydratedMediaPlayerSettings.mediumKind ??
        mediaContextDefaults.mediumKind;

      setChaptersUrl(hydratedMediaPlayerSettings.chaptersUrl);
      setCurrentTime(hydratedCurrentTime);
      setEpisodeIdentity(hydratedMediaPlayerSettings.episodeIdentity);
      setEpisodeImage(hydratedMediaPlayerSettings.episodeImage);
      setEpisodeImageDimensions(
        hydratedMediaPlayerSettings.episodeImageDimensions,
      );
      setEpisodeTitle(hydratedMediaPlayerSettings.episodeTitle);
      setFeedAuthor(hydratedMediaPlayerSettings.feedAuthor ?? null);
      setFeedImage(hydratedMediaPlayerSettings.feedImage);
      setFeedTitle(hydratedMediaPlayerSettings.feedTitle);
      setFeedUrl(hydratedMediaPlayerSettings.feedUrl);
      setIsMuted(hydratedMediaPlayerSettings.isMuted);
      setIsPaused(hydratedMediaPlayerSettings.isPaused);
      setIsTranscriptVisibleAsSubtitle(
        hydratedMediaPlayerSettings.isTranscriptVisibleAsSubtitle,
      );
      setMediaPlayerCurrentTime(hydratedCurrentTime);
      setMediumKind(hydratedMediumKind);
      // A record from an older build has no order, so a music episode gets
      // its album order (R36).
      setPlayOrder(
        hydratedMediaPlayerSettings.playOrder ??
          albumOrderOf({
            feedMediumKind: hydratedMediumKind,
            feedUrl: hydratedMediaPlayerSettings.feedUrl,
          }),
      );
      setPlaybackRate(hydratedMediaPlayerSettings.playbackRate);
      setSize(hydratedMediaPlayerSettings.size);
      setSrc(hydratedMediaPlayerSettings.src);
      setSrcType(hydratedMediaPlayerSettings.srcType);
      setVolume(hydratedMediaPlayerSettings.volume);
    }
  }

  // `EpisodePage` uses the same key and function, so the page and the player
  // share one cache entry.
  const { data: chapters } = useQuery({
    queryFn:
      chaptersUrl === null
        ? skipToken
        : async () => await fetchPodcastEpisodeChapters(chaptersUrl),
    queryKey: ['chapters', chaptersUrl],
    refetchOnMount: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });

  const hasChapters = chapters && chapters.length > 0;
  const currentChapterIndex = hasChapters
    ? chapters.findIndex(({ startTime: chapterStartTime }) => {
        return mediaPlayerCurrentTime < (chapterStartTime ?? 0);
      }) - 1
    : -1;
  const currentChapter =
    hasChapters && currentChapterIndex >= 0
      ? chapters[currentChapterIndex]
      : null;

  const resetMediaContext = useCallback(() => {
    advanceRunIdRef.current += 1;
    audioRef.current?.pause();
    videoRef.current?.pause();

    if (document.pictureInPictureElement) {
      document.exitPictureInPicture();
    }

    setChaptersUrl(mediaContextDefaults.chaptersUrl);
    setDidError(mediaContextDefaults.didError);
    setDuration(mediaContextDefaults.duration);
    setEpisodeIdentity(mediaContextDefaults.episodeIdentity);
    setEpisodeImage(mediaContextDefaults.episodeImage);
    setEpisodeImageDimensions(mediaContextDefaults.episodeImageDimensions);
    setEpisodeTitle(mediaContextDefaults.episodeTitle);
    setFeedAuthor(mediaContextDefaults.feedAuthor);
    setFeedImage(mediaContextDefaults.feedImage);
    setFeedTitle(mediaContextDefaults.feedTitle);
    setFeedUrl(mediaContextDefaults.feedUrl);
    setIsMuted(mediaContextDefaults.isMuted);
    setIsPaused(mediaContextDefaults.isPaused);
    setIsStartInFlight(mediaContextDefaults.isStartInFlight);
    setMediumKind(mediaContextDefaults.mediumKind);
    setPlayOrder(mediaContextDefaults.playOrder);
    setPlaybackRate(mediaContextDefaults.playbackRate);
    setSize(mediaContextDefaults.size);
    setSrc(mediaContextDefaults.src);
    setSrcType(mediaContextDefaults.srcType);
    setVolume(mediaContextDefaults.volume);
  }, []);

  const seekBackward = useCallback(
    ({
      seekOffset = DEFAULT_SEEK_BACKWARD_OFFSET,
    }: Partial<MediaSessionActionDetails>) => {
      const resultTime =
        mediaPlayerCurrentTime - (seekOffset ?? DEFAULT_SEEK_BACKWARD_OFFSET);

      setCurrentTime(resultTime);
    },
    [mediaPlayerCurrentTime],
  );

  const seekForward = useCallback(
    ({
      seekOffset = DEFAULT_SEEK_FORWARD_OFFSET,
    }: Partial<MediaSessionActionDetails>) => {
      const resultTime =
        mediaPlayerCurrentTime + (seekOffset ?? DEFAULT_SEEK_FORWARD_OFFSET);

      setCurrentTime(resultTime);
    },
    [mediaPlayerCurrentTime],
  );

  const pause = useCallback(() => {
    advanceRunIdRef.current += 1;
    setIsPaused(true);

    if (audioRef.current) {
      audioRef.current.pause();
    }

    if (videoRef.current) {
      videoRef.current.pause();
    }

    window.navigator.mediaSession.playbackState = 'paused';
  }, []);

  const playPause = useCallback(async () => {
    const nextIsPaused = !isPaused;

    advanceRunIdRef.current += 1;
    setIsPaused(nextIsPaused);

    if (audioRef.current) {
      if (nextIsPaused) {
        audioRef.current.pause();
      } else {
        if (didError) {
          setDidError(false);
          audioRef.current.load();
        }

        await audioRef.current.play();
      }
    }

    if (videoRef.current) {
      if (nextIsPaused) {
        videoRef.current.pause();
      } else {
        if (didError) {
          setDidError(false);
          videoRef.current.load();
        }

        await videoRef.current.play();
      }
    }

    window.navigator.mediaSession.playbackState = nextIsPaused
      ? 'paused'
      : 'playing';
  }, [didError, isPaused]);

  const startEpisode = useCallback(
    async ({
      episode,
      episodeImageDimensions: nextEpisodeImageDimensions,
      isAdvance = false,
      isVideo,
      listEntry,
      startTime,
    }: StartEpisodeOptions): Promise<StartEpisodeResult> => {
      const { enclosureUrl } = episode;

      if (enclosureUrl === undefined || !isDoneHydratingFromIdb) {
        return { status: 'ignored' };
      }

      if (!isAdvance) {
        advanceRunIdRef.current += 1;
      }

      // Two episodes can share an enclosure URL, so a match of `src` alone
      // does not show that this episode is in the player.
      const isSameSource = enclosureUrl === src;
      const isThisEpisodeInThePlayer =
        isSameSource &&
        episodeIdentity === episode.identity &&
        feedUrl === episode.feedUrl;
      // The episode in the player plays on from where it is when the call
      // gives no time.
      const savedEpisodeSettings = getEpisodeSettingsItem({
        episodeIdentity: episode.identity,
        feedUrl: episode.feedUrl,
      });
      const seekTime = isThisEpisodeInThePlayer
        ? startTime
        : getEpisodeStartTime({
            feedMediumKind: episode.feedMediumKind,
            savedCurrentTime: savedEpisodeSettings?.currentTime,
            savedDuration: savedEpisodeSettings?.duration,
            startTime,
          });
      const playOrderDecision = playOrderOnStart(
        episodeIdentity === null || feedUrl === null
          ? undefined
          : { episodeIdentity, feedUrl },
        listEntry === undefined
          ? { episode, kind: 'episode' }
          : { kind: 'listEntry', listEntry },
      );
      const shouldSetPlayOrder = listEntry !== undefined || !isAdvance;

      startRunIdRef.current += 1;

      const startRunId = startRunIdRef.current;

      flushSync(() => {
        if (seekTime !== undefined) {
          setCurrentTime(seekTime);
          setMediaPlayerCurrentTime(seekTime);
        }

        if (!isThisEpisodeInThePlayer) {
          // The media element reports the duration of a new file only after
          // it loads the metadata, and it does not report the same file
          // again.
          if (!isSameSource) {
            setDuration(0);
          }

          setChaptersUrl(episode.chaptersUrl ?? null);
          setEpisodeIdentity(episode.identity);
          setEpisodeImage(episode.image ?? null);
          setEpisodeImageDimensions(nextEpisodeImageDimensions ?? null);
          setEpisodeTitle(episode.title);
          setFeedAuthor(episode.feedAuthor ?? null);
          setFeedImage(episode.feedImage ?? null);
          setFeedTitle(episode.feedTitle);
          setFeedUrl(episode.feedUrl);
          setMediumKind(episode.feedMediumKind);
          setSrc(enclosureUrl);
          setSrcType(episode.enclosureType ?? null);

          if (!isAdvance) {
            setSize(isVideo ? 2 : 1);
          }
        }

        if (shouldSetPlayOrder && playOrderDecision.kind !== 'keep') {
          setPlayOrder(
            playOrderDecision.kind === 'replace'
              ? playOrderDecision.order
              : null,
          );
        }

        setDidError(false);
        setIsPaused(false);
        setIsStartInFlight(true);
      });

      const mediaElement = audioRef.current ?? videoRef.current;

      const clearStartInFlight = () => {
        if (startRunId === startRunIdRef.current) {
          setIsStartInFlight(false);
        }
      };

      if (mediaElement === null) {
        clearStartInFlight();

        return {
          error: new Error('The player has no media element'),
          status: 'failed',
        };
      }

      // `setCurrentTime` does nothing when the state already holds the time,
      // for example after a second seek to the same time. Thus, the start
      // also sets the time of the element. Before the metadata of a new file
      // loads, this time is the default start position of the element.
      if (seekTime !== undefined) {
        mediaElement.currentTime = seekTime;
      }

      // A new `src` loads the new file by itself. Only a retry of the same
      // file needs a call of `load()`.
      if (isSameSource && didError) {
        mediaElement.load();
      }

      try {
        await mediaElement.play();
      } catch (error) {
        clearStartInFlight();

        return error instanceof DOMException && error.name === 'AbortError'
          ? { status: 'aborted' }
          : { error, status: 'failed' };
      }

      clearStartInFlight();

      return { status: 'playing' };
    },
    [
      didError,
      episodeIdentity,
      feedUrl,
      getEpisodeSettingsItem,
      isDoneHydratingFromIdb,
      setMediaPlayerCurrentTime,
      src,
    ],
  );

  // `startEpisode` changes at each save of the position, because it reads the
  // saved positions. The playback context gives each row one function for the
  // life of the provider, and that function calls the newest `startEpisode` or
  // `playPause`. Thus, a save of the position causes no render of a row.
  const latestStartEpisodeRef = useRef(startEpisode);
  const latestPlayPauseRef = useRef(playPause);

  useLayoutEffect(() => {
    latestStartEpisodeRef.current = startEpisode;
    latestPlayPauseRef.current = playPause;
  }, [playPause, startEpisode]);

  const startEpisodeOfPlayback = useCallback(
    (options: StartEpisodeOptions) => latestStartEpisodeRef.current(options),
    [],
  );
  const playPauseOfPlayback = useCallback(
    () => latestPlayPauseRef.current(),
    [],
  );
  const mediaPlaybackContextValue = useMemo(
    (): MediaPlaybackContextValue => ({
      episodeIdentity,
      feedUrl,
      isPaused,
      isStartInFlight,
      playOrder,
      playPause: playPauseOfPlayback,
      setPlayOrder,
      startEpisode: startEpisodeOfPlayback,
    }),
    [
      episodeIdentity,
      feedUrl,
      isPaused,
      isStartInFlight,
      playOrder,
      playPauseOfPlayback,
      startEpisodeOfPlayback,
    ],
  );

  // The write replaces a pending write of the same episode, so an older time
  // does not land after it.
  const saveEpisodePositionNow = useCallback(
    (...args: Parameters<typeof setEpisodeSettingsItem>) => {
      setEpisodeSettingsItemDebounced(...args);
      setEpisodeSettingsItemDebounced.flush();
    },
    [setEpisodeSettingsItemDebounced],
  );

  const playerEpisode: StartEpisodeOptions['episode'] | null =
    episodeIdentity === null ||
    episodeTitle === null ||
    feedTitle === null ||
    feedUrl === null ||
    src === null
      ? null
      : {
          chaptersUrl: chaptersUrl ?? undefined,
          enclosureType: srcType ?? undefined,
          enclosureUrl: src,
          feedAuthor: feedAuthor ?? undefined,
          feedImage: feedImage ?? undefined,
          feedMediumKind: mediumKind,
          feedTitle,
          feedUrl,
          identity: episodeIdentity,
          image: episodeImage ?? undefined,
          title: episodeTitle,
        };

  const {
    handleEnded: handleMediaEnded,
    handleError: handleMediaError,
    isNextEnabled,
    isPreviousEnabled,
    next,
    previous,
  } = usePlayOrderAdvance({
    advanceRunIdRef,
    audioRef,
    episodeIdentity,
    feedUrl,
    isStartInFlight,
    mediaPlayerCurrentTime,
    mediumKind,
    pause,
    playOrder,
    playerEpisode,
    saveEpisodePositionNow,
    setDidError,
    setIsStartInFlight,
    setPlayOrder,
    startEpisode,
    videoRef,
  });
  const transportPair = transportPairOf(mediumKind);

  /**
   * Write the position of the episode when its time changes, after 500ms of
   * quiet or at most every 5 seconds. Each write carries the episode that was
   * in the player when the time changed. After a change of episode, the time
   * can still belong to the last episode until the media element reports
   * again. Thus, a change of episode only flushes the pending write of the
   * last episode. A new file has a duration of 0 until its metadata loads, so
   * a write before then keeps the saved duration.
   */
  useEffect(() => {
    if (!isMediaStateHydrated) {
      return;
    }

    const lastPosition = lastPositionRef.current;

    lastPositionRef.current = {
      duration,
      episodeIdentity,
      feedUrl,
      time: mediaPlayerCurrentTime,
    };

    if (lastPosition === null) {
      return;
    }

    if (
      lastPosition.episodeIdentity !== episodeIdentity ||
      lastPosition.feedUrl !== feedUrl
    ) {
      setEpisodeSettingsItemDebounced.flush();

      return;
    }

    const isSamePosition =
      lastPosition.time === mediaPlayerCurrentTime &&
      lastPosition.duration === duration;

    if (isSamePosition || episodeIdentity === null || feedUrl === null) {
      return;
    }

    setEpisodeSettingsItemDebounced(
      { episodeIdentity, feedUrl },
      {
        currentTime: mediaPlayerCurrentTime,
        duration:
          duration > 0
            ? duration
            : getEpisodeSettingsItem({ episodeIdentity, feedUrl })?.duration,
      },
    );
  }, [
    duration,
    episodeIdentity,
    feedUrl,
    getEpisodeSettingsItem,
    isMediaStateHydrated,
    mediaPlayerCurrentTime,
    setEpisodeSettingsItemDebounced,
  ]);

  useEffect(() => {
    if (!isMediaStateHydrated) {
      return;
    }

    setMediaPlayerSettings({
      chaptersUrl,
      episodeIdentity,
      episodeImage,
      episodeImageDimensions,
      episodeTitle,
      ...(feedAuthor === null ? {} : { feedAuthor }),
      feedImage,
      feedTitle,
      feedUrl,
      isMuted,
      isPaused,
      isTranscriptVisibleAsSubtitle,
      mediumKind,
      playbackRate,
      ...(playOrder === null ? {} : { playOrder }),
      size,
      src,
      srcType,
      volume,
    });
  }, [
    chaptersUrl,
    episodeIdentity,
    episodeImage,
    episodeImageDimensions,
    episodeTitle,
    feedAuthor,
    feedImage,
    feedTitle,
    feedUrl,
    isMediaStateHydrated,
    isMuted,
    isPaused,
    isTranscriptVisibleAsSubtitle,
    mediumKind,
    playOrder,
    playbackRate,
    setMediaPlayerSettings,
    size,
    src,
    srcType,
    volume,
  ]);

  /**
   * Set MediaSession metadata whenever any piece of it changes. A song shows
   * its title, its artist, and its album (R42). With no author, the artist is
   * empty.
   */
  useEffect(() => {
    if ('mediaSession' in window.navigator) {
      const artwork = [
        {
          sizes: '512x512',
          src: currentChapter?.img || episodeImage || feedImage || '',
        },
      ];

      navigator.mediaSession.metadata = new MediaMetadata(
        mediumKind === 'music'
          ? {
              album: feedTitle ?? undefined,
              artist: feedAuthor ?? undefined,
              artwork,
              title: episodeTitle ?? undefined,
            }
          : {
              album: currentChapter?.title ?? undefined,
              artist: episodeTitle ?? undefined,
              artwork,
              title: feedTitle ?? undefined,
            },
      );
      navigator.mediaSession.playbackState = isPaused ? 'paused' : 'playing';
    }
  }, [
    currentChapter?.img,
    currentChapter?.title,
    episodeImage,
    episodeTitle,
    feedAuthor,
    feedImage,
    feedTitle,
    isPaused,
    mediumKind,
  ]);

  const onNextTrack = useEffectEvent(() => {
    next();
  });

  const onPreviousTrack = useEffectEvent(() => {
    previous();
  });

  /**
   * Set MediaSession action handlers. The system controls show one pair at a
   * time (KTD19): Previous and Next for a music episode, else the skip by
   * seconds. No source states which pair iOS shows when both pairs have
   * handlers.
   */
  useEffect(() => {
    if ('mediaSession' in window.navigator) {
      const isTrackPair = transportPair === 'track';

      navigator.mediaSession.setActionHandler('play', playPause);
      navigator.mediaSession.setActionHandler('pause', playPause);
      navigator.mediaSession.setActionHandler('stop', pause);
      navigator.mediaSession.setActionHandler(
        'seekbackward',
        isTrackPair ? null : seekBackward,
      );
      navigator.mediaSession.setActionHandler(
        'seekforward',
        isTrackPair ? null : seekForward,
      );
      navigator.mediaSession.setActionHandler('seekto', ({ seekTime }) => {
        if (typeof seekTime === 'number') {
          setCurrentTime(seekTime);
        }
      });
      navigator.mediaSession.setActionHandler(
        'previoustrack',
        isTrackPair ? () => onPreviousTrack() : null,
      );
      navigator.mediaSession.setActionHandler(
        'nexttrack',
        isTrackPair ? () => onNextTrack() : null,
      );
    }
  }, [pause, playPause, seekBackward, seekForward, transportPair]);

  /**
   * Update `mediaPlayerCurrentTime` whenever `currentTime` changes (via calls
   * to `setCurrentTime()`)
   * */
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.currentTime = currentTime;
    }

    if (videoRef.current) {
      videoRef.current.currentTime = currentTime;
    }

    setMediaPlayerCurrentTime(currentTime);
  }, [audioRef, videoRef, currentTime, setMediaPlayerCurrentTime]);

  const bufferedTimeRanges =
    // eslint-disable-next-line react-hooks/refs
    audioRef.current?.buffered || videoRef.current?.buffered;

  /**
   * Update `isLoadingAtCurrentTime` whenever the buffered time ranges change,
   * either from the element's `progress` event, or from changes to the
   * element's `.buffered` property.
   */
  const isLoadingAtCurrentTime = useMemo(() => {
    const elementBufferedTuples = bufferedTimeRangesToTuples(
      // eslint-disable-next-line react-hooks/refs
      bufferedTimeRanges,
    );

    const isCurrentTimeInTuple = ([begin, end]: [number, number]) => {
      return mediaPlayerCurrentTime >= begin && mediaPlayerCurrentTime <= end;
    };

    const isBufferedAtCurrentTime =
      elementBufferedTuples.some(isCurrentTimeInTuple) ||
      progressEventBufferedTuples.some(isCurrentTimeInTuple);

    return !isBufferedAtCurrentTime && !isPaused;
  }, [
    progressEventBufferedTuples,
    isPaused,
    mediaPlayerCurrentTime,
    bufferedTimeRanges,
  ]);

  return (
    <MediaContext.Provider
      value={{
        audioRef,
        chapters,
        chaptersUrl,
        currentChapter,
        currentChapterIndex,
        currentTime,
        didError,
        duration,
        episodeIdentity,
        episodeImage,
        episodeImageDimensions,
        episodeTitle,
        feedAuthor,
        feedImage,
        feedTitle,
        feedUrl,
        handleMediaEnded,
        handleMediaError,
        isLoadingAtCurrentTime,
        isMuted,
        isNextEnabled,
        isPaused,
        isPreviousEnabled,
        isStartInFlight,
        isTranscriptVisibleAsSubtitle,
        mediaPlayerCurrentTime,
        mediaPlayerCurrentTimeDebounced,
        mediumKind,
        next,
        pause,
        playOrder,
        playPause,
        playbackRate,
        previous,
        progressEventBufferedTuples,
        resetMediaContext,
        seekBackward,
        seekForward,
        setChaptersUrl,
        setCurrentTime,
        setDidError,
        setDuration,
        setEpisodeIdentity,
        setEpisodeImage,
        setEpisodeImageDimensions,
        setEpisodeTitle,
        setFeedAuthor,
        setFeedImage,
        setFeedTitle,
        setFeedUrl,
        setIsMuted,
        setIsPaused,
        setIsStartInFlight,
        setIsTranscriptVisibleAsSubtitle,
        setMediaPlayerCurrentTime,
        setMediumKind,
        setPlayOrder,
        setPlaybackRate,
        setProgressEventBufferedTuples,
        setSize,
        setSrc,
        setSrcType,
        setVolume,
        size,
        src,
        srcType,
        startEpisode,
        videoRef,
        volume,
      }}
    >
      <MediaPlaybackContext.Provider value={mediaPlaybackContextValue}>
        {children}
      </MediaPlaybackContext.Provider>
    </MediaContext.Provider>
  );
};

export const useMediaContext = (): MediaContext =>
  useContext(MediaContext) || mediaContextDefaults;

/**
 * Reads the playback context (KTD22). A play row and `EpisodeProgress` read
 * the player only through this hook.
 */
export const useMediaPlaybackContext = (): MediaPlaybackContextValue =>
  useContext(MediaPlaybackContext) ?? mediaPlaybackContextDefaults;
