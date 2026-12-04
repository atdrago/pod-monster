import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type RefObject,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import type {
  StartEpisodeOptions,
  StartEpisodeResult,
  useMediaContext,
} from 'contexts/MediaContext';
import type { useSettingsContext } from 'contexts/SettingsContext';
import { playOrderSourceQueryOptions } from 'rest/fetchPlayOrderSource';
import type { ListEntryOrigin, PlayOrder } from 'types/PlayOrder';
import type { PlayOrderSource } from 'types/PlayOrderSource';
import {
  findNextListMember,
  findNextPlayOrderMember,
  findPreviousListMember,
  findPreviousPlayOrderMember,
  hasLaterListPosition,
  hasLaterPlayOrderPosition,
  type NextPlayOrderMember,
  type PreviousPlayOrderMember,
  type SettledRetryPages,
} from 'utils/findNextPlayOrderMember';
import type { EpisodeReference } from 'utils/paths';
import {
  listOrderOf,
  playOrderOnListSource,
  PREVIOUS_RESTART_SECONDS,
  transportPairOf,
} from 'utils/playOrder';

type MediaContextValue = ReturnType<typeof useMediaContext>;

interface UsePlayOrderAdvanceOptions extends Pick<
  MediaContextValue,
  | 'audioRef'
  | 'episodeIdentity'
  | 'feedUrl'
  | 'isStartInFlight'
  | 'mediaPlayerCurrentTime'
  | 'mediumKind'
  | 'pause'
  | 'playOrder'
  | 'setDidError'
  | 'setIsStartInFlight'
  | 'setPlayOrder'
  | 'videoRef'
> {
  /**
   * The id of the newest advance. A start, a pause, or a reset by the visitor
   * moves the id on, and so ends the advance in flight (KTD18).
   */
  advanceRunIdRef: RefObject<number>;
  /**
   * The episode in the player, in the form that `startEpisode` takes, or null
   * for no episode. Previous starts it again at 0:00 (R40).
   */
  playerEpisode: StartEpisodeOptions['episode'] | null;
  /**
   * Writes the saved position of an episode at once, in the place of a
   * pending write of that episode.
   */
  saveEpisodePositionNow: (
    ...args: Parameters<
      ReturnType<typeof useSettingsContext>['setEpisodeSettingsItem']
    >
  ) => void;
  /**
   * A start function that stays the same for the life of the provider, and
   * calls the newest start. Thus, a late answer starts its member through the
   * start that knows the episode in the player now.
   */
  startEpisode: MediaContextValue['startEpisode'];
}

/** The give-up time of one advance, for all of its tries (KTD18). */
const GIVE_UP_MILLISECONDS = 20_000;

/** The most members that one advance tries to start (R33). */
const MAX_ADVANCE_TRIES = 3;

/**
 * The cause of a scan for a member: the end of a member, a failed start of the
 * member of a try, or a press on Next or Previous.
 */
type AdvanceCause = 'end' | 'failure' | 'press';

/** How `startTry` starts a member. */
interface TryStart {
  /**
   * The list entry of a member of a list order. The start moves the list
   * order to its position (R27).
   */
  listEntry?: ListEntryOrigin;
  /** The start time of the member, in seconds. */
  startTime?: number;
}

/**
 * One advance, from the end of a member until a member plays, the advance
 * stops, or the advance gives up (KTD18).
 */
interface AdvanceRun {
  /** The number of the newest try that failed. */
  failedTryNumber: number | undefined;
  giveUpTimeout: ReturnType<typeof setTimeout> | undefined;
  id: number;
  /**
   * The order of the member of the newest try. A try of a list member moves
   * the list order to the position of that member.
   */
  order: PlayOrder;
  /** The clock time of the end of the member, from `Date.now()`. */
  startedAt: number;
  tryCount: number;
  /** The member of the newest try. */
  triedMember: EpisodeReference | undefined;
  /**
   * The time of the media element at the start of the newest try. It is
   * undefined until the start function returns.
   */
  triedStartTime: number | undefined;
}

/** The result of the prepare step: the next member after `after` (KTD17). */
interface PreparedPlayOrderMember {
  after: EpisodeReference;
  next: NextPlayOrderMember;
  order: PlayOrder;
}

function isSameEpisode(left: EpisodeReference, right: EpisodeReference) {
  return (
    left.episodeIdentity === right.episodeIdentity &&
    left.feedUrl === right.feedUrl
  );
}

function isSameOrder(left: PlayOrder, right: PlayOrder) {
  if (left.kind === 'list' && right.kind === 'list') {
    return (
      left.feedUrl === right.feedUrl &&
      left.position === right.position &&
      left.revision === right.revision
    );
  }

  return left.kind === right.kind && left.feedUrl === right.feedUrl;
}

function createSettledRetryPages(): SettledRetryPages {
  return { offsets: new Set(), revision: undefined };
}

function endRun(advanceRunRef: RefObject<AdvanceRun | null>, run: AdvanceRun) {
  clearTimeout(run.giveUpTimeout);

  if (advanceRunRef.current === run) {
    advanceRunRef.current = null;
  }
}

/** The saved position of a member at its end (R31). */
function endPositionOf(mediaElement: HTMLMediaElement) {
  const endTime = Number.isFinite(mediaElement.duration)
    ? mediaElement.duration
    : mediaElement.currentTime;

  return { currentTime: endTime, duration: endTime };
}

/**
 * An advance from a video member ends Picture in Picture and full screen.
 * Each video file has its own element, so the next member plays in another
 * element (KTD14). When the browser refuses to end a mode, the advance goes
 * on.
 */
function endPictureInPictureAndFullScreen() {
  // A browser with no support for a mode has no such property.
  if (document.pictureInPictureElement) {
    document.exitPictureInPicture().catch(() => {});
  }

  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
}

/**
 * The advance of the Play order (KTD17, KTD18), and the track controls
 * (KTD19). `MediaProvider` calls the hook, and the player calls the handlers
 * that it returns.
 *
 * - The prepare step: when the episode in the player or the order changes,
 *   the hook reads the source of the order through its query. It keeps the
 *   next playable member in `preparedMemberRef`. For a list order, the scan
 *   reads the later entry pages through their query, one request at a time
 *   (KTD23).
 * - The move of a list order (R36): when the source of a list order has a new
 *   revision, the order moves to the nearest position of its pair, else to
 *   the album order of a music episode, else to no order.
 * - The advance: at `ended`, the handler starts the write of the end
 *   position, and then starts the prepared member through `startEpisode`.
 *   With no prepared member yet, the advance waits for the source inside the
 *   give-up time.
 * - The give-up: one advance tries at most 3 members inside 20 seconds. At
 *   the give-up, the player pauses and holds the member that did not start.
 *   The order stays, so one tap on Play continues it.
 * - Next and Previous: a press starts a member as an advance does, so the
 *   tries and the give-up apply. Next takes the prepared member, so a press
 *   on a locked phone sends no request. A press that finds no member changes
 *   nothing, and the member in the player plays on.
 */
export const usePlayOrderAdvance = ({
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
}: UsePlayOrderAdvanceOptions) => {
  const queryClient = useQueryClient();
  const { data: source } = useQuery(
    playOrderSourceQueryOptions(playOrder?.feedUrl ?? null),
  );

  // R36. The order moves in the render that gets the source, so no step reads
  // a position of an older list.
  if (playOrder?.kind === 'list' && source !== undefined && feedUrl !== null) {
    const listSourceOrder = playOrderOnListSource(playOrder, source, {
      feedMediumKind: mediumKind,
      feedUrl,
    });

    if (listSourceOrder !== playOrder) {
      setPlayOrder(listSourceOrder);
    }
  }

  // The id of the run of a press on Next or Previous that waits for the
  // source. Both controls are off while it waits (R41).
  const [pressWaitRunId, setPressWaitRunId] = useState<number | null>(null);
  const advanceRunRef = useRef<AdvanceRun | null>(null);
  const preparedMemberRef = useRef<PreparedPlayOrderMember | null>(null);
  // Each prepare step gets the next id, so the answer of an older scan of a
  // list does not replace the prepared member.
  const prepareRunIdRef = useRef(0);
  const settledRetryPagesRef = useRef<SettledRetryPages>(
    createSettledRetryPages(),
  );
  // The prepare step. A layout effect runs in the commit of the `flushSync`
  // of a start. Thus, the `error` event of a member reads the prepared member
  // after that member. The scan of a list is async, and its answer replaces
  // the prepared member only while the step is the newest.
  useLayoutEffect(() => {
    prepareRunIdRef.current += 1;

    const prepareRunId = prepareRunIdRef.current;

    preparedMemberRef.current = null;

    if (
      source === undefined ||
      playOrder === null ||
      episodeIdentity === null ||
      feedUrl === null
    ) {
      return;
    }

    const after = { episodeIdentity, feedUrl };

    if (playOrder.kind === 'album') {
      preparedMemberRef.current = {
        after,
        next: findNextPlayOrderMember(source, episodeIdentity),
        order: playOrder,
      };

      return;
    }

    // The move of R36 runs first, and its new order runs this step again.
    if (source.kind !== 'list' || source.revision !== playOrder.revision) {
      return;
    }

    const isCurrentPrepare = () => prepareRunIdRef.current === prepareRunId;

    findNextListMember({
      isCurrent: isCurrentPrepare,
      order: playOrder,
      queryClient,
      settledRetryPages: settledRetryPagesRef.current,
      source,
    }).then((next) => {
      if (next.kind !== 'stale' && isCurrentPrepare()) {
        preparedMemberRef.current = { after, next, order: playOrder };
      }
    });
  }, [episodeIdentity, feedUrl, playOrder, queryClient, source]);

  // The member of the newest try plays when its time moves past its start
  // time, and the advance ends there (KTD18).
  useEffect(() => {
    const run = advanceRunRef.current;

    if (
      run === null ||
      run.triedMember === undefined ||
      run.triedStartTime === undefined ||
      episodeIdentity === null ||
      feedUrl === null
    ) {
      return;
    }

    if (
      isSameEpisode(run.triedMember, { episodeIdentity, feedUrl }) &&
      mediaPlayerCurrentTime > run.triedStartTime
    ) {
      endRun(advanceRunRef, run);
    }
  }, [episodeIdentity, feedUrl, mediaPlayerCurrentTime]);

  const isCurrentRun = (run: AdvanceRun) =>
    advanceRunRef.current === run && advanceRunIdRef.current === run.id;

  const getMediaElement = () => audioRef.current ?? videoRef.current;

  const endPressWait = (run: AdvanceRun) => {
    setPressWaitRunId((waitRunId) => (waitRunId === run.id ? null : waitRunId));
  };

  const giveUp = (run: AdvanceRun) => {
    endRun(advanceRunRef, run);
    endPressWait(run);
    setIsStartInFlight(false);
    pause();
  };

  const showLoadFailure = () => {
    pause();
    setDidError(true);
    setIsStartInFlight(false);
  };

  // The member that ended or failed stays in the player, and the order keeps
  // its position (R31, R33). A press that finds no member changes nothing
  // (KTD19).
  const stopRun = (run: AdvanceRun, cause: AdvanceCause) => {
    endRun(advanceRunRef, run);

    if (cause === 'press') {
      return;
    }

    if (cause === 'failure') {
      showLoadFailure();

      return;
    }

    pause();
  };

  /**
   * The check of the give-up time (KTD18). A background tab can delay a
   * timer. Thus, the check compares clock times, and it runs at the timer and
   * at each `visibilitychange`.
   */
  const checkGiveUp = (run: AdvanceRun) => {
    const mediaElement = getMediaElement();
    const hasTriedMemberMoved =
      run.triedStartTime !== undefined &&
      mediaElement !== null &&
      mediaElement.currentTime > run.triedStartTime;

    if (!isCurrentRun(run) || hasTriedMemberMoved) {
      endRun(advanceRunRef, run);

      return;
    }

    if (Date.now() - run.startedAt >= GIVE_UP_MILLISECONDS) {
      giveUp(run);
    }
  };

  const beginRun = (order: PlayOrder): AdvanceRun => {
    const lastRun = advanceRunRef.current;

    if (lastRun !== null) {
      endRun(advanceRunRef, lastRun);
    }

    advanceRunIdRef.current += 1;

    const run: AdvanceRun = {
      failedTryNumber: undefined,
      giveUpTimeout: undefined,
      id: advanceRunIdRef.current,
      order,
      startedAt: Date.now(),
      triedMember: undefined,
      triedStartTime: undefined,
      tryCount: 0,
    };

    const handleGiveUpTimeout = () => {
      checkGiveUp(run);

      // The clock of the device moved back, so the give-up time did not pass
      // yet.
      if (advanceRunRef.current === run) {
        run.giveUpTimeout = setTimeout(
          handleGiveUpTimeout,
          run.startedAt + GIVE_UP_MILLISECONDS - Date.now(),
        );
      }
    };

    run.giveUpTimeout = setTimeout(handleGiveUpTimeout, GIVE_UP_MILLISECONDS);
    advanceRunRef.current = run;

    return run;
  };

  const startTry = (
    run: AdvanceRun,
    episode: StartEpisodeOptions['episode'],
    { listEntry, startTime }: TryStart = {},
  ) => {
    run.tryCount += 1;
    run.triedMember = {
      episodeIdentity: episode.identity,
      feedUrl: episode.feedUrl,
    };
    run.triedStartTime = undefined;

    if (listEntry !== undefined) {
      run.order = listOrderOf(listEntry);
    }

    const tryNumber = run.tryCount;

    endPictureInPictureAndFullScreen();
    // `startEpisode` calls `play()` before it returns. Thus, when the caller
    // is the `ended` handler, the start runs in the task of `ended`. Safari
    // lets an element that played change its source and play again in that
    // task, also on a locked phone. A later task can lose that permission
    // (KTD14).
    startEpisode({ episode, isAdvance: true, listEntry, startTime }).then(
      (result) => {
        handleTryResult(run, tryNumber, result);
      },
    );
    run.triedStartTime = getMediaElement()?.currentTime ?? 0;
  };

  /**
   * Reads the source of the order of the run, and gives it to `takeSource`
   * while the run is current. When the read fails, the run stops. A press
   * waits with both track controls off, until `takeSource` ends.
   */
  const readSourceForRun = (
    run: AdvanceRun,
    cause: AdvanceCause,
    takeSource: (orderSource: PlayOrderSource) => Promise<void> | void,
  ) => {
    if (cause === 'press') {
      setPressWaitRunId(run.id);
    }

    queryClient.fetchQuery(playOrderSourceQueryOptions(run.order.feedUrl)).then(
      async (orderSource) => {
        if (isCurrentRun(run)) {
          await takeSource(orderSource);
        }

        endPressWait(run);
      },
      () => {
        endPressWait(run);

        if (isCurrentRun(run)) {
          stopRun(run, cause);
        }
      },
    );
  };

  /** The scan of the list order `order` of the run `run`. */
  const scanOfRun = (
    run: AdvanceRun,
    order: Extract<PlayOrder, { kind: 'list' }>,
    orderSource: Extract<PlayOrderSource, { kind: 'list' }>,
  ) => ({
    isCurrent: () => isCurrentRun(run),
    order,
    queryClient,
    settledRetryPages: settledRetryPagesRef.current,
    source: orderSource,
  });

  const takeNextMember = (
    run: AdvanceRun,
    next: NextPlayOrderMember,
    cause: AdvanceCause,
    afterEpisode: EpisodeReference,
  ) => {
    if (next.kind !== 'member') {
      stopRun(run, cause);

      return;
    }

    // A list can name the episode in the player at the next position. That
    // member starts again at 0:00 (R30).
    const isEpisodeInPlayer = isSameEpisode(afterEpisode, {
      episodeIdentity: next.episode.identity,
      feedUrl: next.episode.feedUrl,
    });

    startTry(run, next.episode, {
      listEntry: next.listEntry,
      startTime: isEpisodeInPlayer ? 0 : undefined,
    });
  };

  const continueRun = (
    run: AdvanceRun,
    afterEpisode: EpisodeReference,
    cause: AdvanceCause,
  ) => {
    const preparedMember = preparedMemberRef.current;

    // A scan that did not get its data prepares no member, so the advance
    // scans again from the pages that the cache holds now.
    if (
      preparedMember !== null &&
      preparedMember.next.kind !== 'unknown' &&
      isSameEpisode(preparedMember.after, afterEpisode) &&
      isSameOrder(preparedMember.order, run.order)
    ) {
      takeNextMember(run, preparedMember.next, cause, afterEpisode);

      return;
    }

    // The source is not ready, so the advance waits for it inside the give-up
    // time. The start after the wait is not in the task of `ended` or of the
    // press, so a locked phone can refuse it (KTD17).
    readSourceForRun(run, cause, async (orderSource) => {
      const { order } = run;

      if (order.kind === 'album') {
        takeNextMember(
          run,
          findNextPlayOrderMember(orderSource, afterEpisode.episodeIdentity),
          cause,
          afterEpisode,
        );

        return;
      }

      if (orderSource.kind !== 'list') {
        stopRun(run, cause);

        return;
      }

      const next = await findNextListMember(scanOfRun(run, order, orderSource));

      if (next.kind !== 'stale' && isCurrentRun(run)) {
        takeNextMember(run, next, cause, afterEpisode);
      }
    });
  };

  // A failed try moves to the member after the failed member, for at most 3
  // members (R33). The `error` event and the start result can both report one
  // failed try. When the next member is not ready, the try number does not
  // move before the second report, so the number of the failed try stops it.
  const failTry = (run: AdvanceRun) => {
    if (run.failedTryNumber === run.tryCount) {
      return;
    }

    run.failedTryNumber = run.tryCount;

    if (run.triedMember === undefined || run.tryCount >= MAX_ADVANCE_TRIES) {
      stopRun(run, 'failure');

      return;
    }

    continueRun(run, run.triedMember, 'failure');
  };

  const handleTryResult = (
    run: AdvanceRun,
    tryNumber: number,
    result: StartEpisodeResult,
  ) => {
    if (
      !isCurrentRun(run) ||
      run.tryCount !== tryNumber ||
      result.status === 'aborted' ||
      result.status === 'playing'
    ) {
      return;
    }

    // The source failed. The `error` event of the element can come first, and
    // then the try number already moved on.
    if (
      result.status === 'failed' &&
      result.error instanceof DOMException &&
      result.error.name === 'NotSupportedError'
    ) {
      failTry(run);

      return;
    }

    // The browser refused the start (`NotAllowedError`), or the start failed
    // in another way. The player holds the member, so one tap on Play starts
    // it.
    giveUp(run);
  };

  const onVisibilityChange = useEffectEvent(() => {
    const run = advanceRunRef.current;

    if (run !== null) {
      checkGiveUp(run);
    }
  });

  useEffect(() => {
    const handleVisibilityChange = () => {
      onVisibilityChange();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);

      const run = advanceRunRef.current;

      if (run !== null) {
        endRun(advanceRunRef, run);
      }
    };
  }, []);

  const handleEnded = (mediaElement: HTMLMediaElement) => {
    if (playOrder === null || episodeIdentity === null || feedUrl === null) {
      pause();

      return;
    }

    const endedEpisode = { episodeIdentity, feedUrl };

    // R31 puts the save of the end position before the start of the next
    // member. The handler starts the write and does not wait for it, because
    // a wait moves `play()` out of the task of `ended`.
    saveEpisodePositionNow(endedEpisode, endPositionOf(mediaElement));
    continueRun(beginRun(playOrder), endedEpisode, 'end');
  };

  const handleError = () => {
    const run = advanceRunRef.current;

    if (run !== null && isCurrentRun(run)) {
      failTry(run);

      return;
    }

    showLoadFailure();
  };

  const isTrackPair = transportPairOf(mediumKind) === 'track';
  const isTrackControlIdle = !isStartInFlight && pressWaitRunId === null;
  // Next is on unless the player knows that the order has no later position
  // (KTD19). Before the source loads, the player does not know.
  const hasLaterPosition =
    playOrder !== null &&
    episodeIdentity !== null &&
    (source === undefined ||
      (playOrder.kind === 'list'
        ? hasLaterListPosition(source, playOrder)
        : hasLaterPlayOrderPosition(source, episodeIdentity)));
  const isNextEnabled = isTrackPair && isTrackControlIdle && hasLaterPosition;
  const isPreviousEnabled =
    isTrackPair &&
    isTrackControlIdle &&
    playOrder !== null &&
    playerEpisode !== null;

  const next = () => {
    if (
      !isNextEnabled ||
      playOrder === null ||
      episodeIdentity === null ||
      feedUrl === null
    ) {
      return;
    }

    continueRun(beginRun(playOrder), { episodeIdentity, feedUrl }, 'press');
  };

  const previous = () => {
    if (!isPreviousEnabled || playOrder === null || playerEpisode === null) {
      return;
    }

    const run = beginRun(playOrder);

    // Above 3 seconds, Previous restarts the member, so it needs no source.
    if (mediaPlayerCurrentTime > PREVIOUS_RESTART_SECONDS) {
      startTry(run, playerEpisode, { startTime: 0 });

      return;
    }

    const takePreviousMember = (previousMember: PreviousPlayOrderMember) => {
      switch (previousMember.kind) {
        case 'member':
          startTry(run, previousMember.episode, {
            listEntry: previousMember.listEntry,
          });

          break;
        case 'restart':
          startTry(run, playerEpisode, { startTime: 0 });

          break;
        default:
          // The scan of a list did not get its data, so the press changes
          // nothing.
          stopRun(run, 'press');

          break;
      }
    };

    const takeSource = async (orderSource: PlayOrderSource) => {
      if (playOrder.kind === 'album') {
        takePreviousMember(
          findPreviousPlayOrderMember(
            orderSource,
            playerEpisode.identity,
            mediaPlayerCurrentTime,
          ),
        );

        return;
      }

      if (orderSource.kind !== 'list') {
        stopRun(run, 'press');

        return;
      }

      const previousMember = await findPreviousListMember(
        scanOfRun(run, playOrder, orderSource),
        mediaPlayerCurrentTime,
      );

      if (previousMember.kind !== 'stale' && isCurrentRun(run)) {
        takePreviousMember(previousMember);
      }
    };

    // The scan of a list reads the entry pages, so it always waits as a
    // press that reads the source does.
    if (source !== undefined && playOrder.kind === 'album') {
      takeSource(source);

      return;
    }

    readSourceForRun(run, 'press', takeSource);
  };

  return {
    handleEnded,
    handleError,
    isNextEnabled,
    isPreviousEnabled,
    next,
    previous,
  };
};
