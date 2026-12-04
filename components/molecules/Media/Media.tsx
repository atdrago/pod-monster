import { m } from 'framer-motion';
import {
  type ReactEventHandler,
  useEffect,
  useState,
  type JSX,
  type RefObject,
  useId,
} from 'react';

import { Range } from 'components/atoms/Range';
import { Typography } from 'components/atoms/Typography';
import { secondsToFormattedTime } from 'utils/date';
import type { PlaybackRate } from 'utils/playbackRates';

type MediaProps = JSX.IntrinsicElements['audio'] &
  Pick<JSX.IntrinsicElements['video'], 'poster'> & {
    audioRef: RefObject<HTMLAudioElement | null>;
    currentTime?: number;
    isTitleVisible?: boolean;
    isVideoVisible?: boolean;
    onCurrentTimeChange?: (currentTime: number) => void;
    playbackRate?: PlaybackRate;
    srcType?: string;
    src: string | null;
    startTime?: number;
    title?: string;
    videoRef: RefObject<HTMLVideoElement | null>;
  };

export const Media = function MediaRef({
  audioRef,
  className,
  currentTime = 0,
  isTitleVisible = true,
  isVideoVisible = true,
  onCurrentTimeChange = () => ({}),
  onLoadedData = () => ({}),
  onLoadedMetadata = () => ({}),
  playbackRate = 1,
  poster,
  ref: _ref,
  src,
  srcType,
  startTime = 0,
  title,
  videoRef,
  ...props
}: MediaProps) {
  const [duration, setDuration] = useState(0);
  const id = useId();

  const handleTimeUpdate: ReactEventHandler<HTMLMediaElement> = (event) => {
    onCurrentTimeChange(event.currentTarget.currentTime);
  };

  /**
   * After the media file loads, set its currentTime to the `start` query
   * string parameter. This must be done after the media file has loaded,
   * and fixes an iOS-specific bug, as opposed to setting the currentTime
   * immediately when the page mounts.
   */
  const handleLoadedMetaData: ReactEventHandler<HTMLMediaElement> = (event) => {
    if (audioRef.current) {
      audioRef.current.currentTime = startTime;
    }

    if (videoRef.current) {
      videoRef.current.currentTime = startTime;
    }

    if (
      event.currentTarget.duration &&
      event.currentTarget.duration !== Infinity
    ) {
      setDuration(event.currentTarget.duration);
    }

    onLoadedMetadata(event);
  };

  /**
   * After the media file loads, set its currentTime to the `start` query
   * string parameter. This must be done after the media file has loaded,
   * and fixes an iOS-specific bug, as opposed to setting the currentTime
   * immediately when the page mounts.
   */
  const handleLoadedData: ReactEventHandler<HTMLMediaElement> = (event) => {
    if (audioRef.current) {
      audioRef.current.currentTime = startTime;
    }

    if (videoRef.current) {
      videoRef.current.currentTime = startTime;
    }

    if (
      event.currentTarget.duration &&
      event.currentTarget.duration !== Infinity
    ) {
      setDuration(event.currentTarget.duration);
    }

    onLoadedData(event);
  };

  const handleMediaRangeChange: ReactEventHandler<HTMLInputElement> = (
    event,
  ) => {
    if (audioRef.current) {
      audioRef.current.currentTime = event.currentTarget.valueAsNumber;
    }

    if (videoRef.current) {
      videoRef.current.currentTime = event.currentTarget.valueAsNumber;
    }

    onCurrentTimeChange(event.currentTarget.valueAsNumber);
  };

  /**
   * Update the duration string if the media element's `duration` property
   * changes
   */
  useEffect(() => {
    // If `onLoadedMetadata` doesn't fire, this will set the duration for us
    const nextDuration =
      audioRef.current?.duration ?? videoRef.current?.duration ?? 0;

    if (nextDuration) {
      // Sometimes it's NaN...
      setDuration(
        isNaN(nextDuration) || nextDuration === Infinity ? 0 : nextDuration,
      );
    }
  }, [
    audioRef,
    audioRef.current?.duration,
    videoRef,
    videoRef.current?.duration,
  ]);

  /**
   * As a back-up to on the onLoad* events, set the media element's
   * `currentTime` property to `startTime`
   */
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.currentTime = startTime;
    }

    if (videoRef.current) {
      videoRef.current.currentTime = startTime;
    }
    // We only want to set the current time when the component mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Update the playbackRate whenever it changes. Each load of a file resets
   * `playbackRate` to `defaultPlaybackRate`, so the effect sets both.
   */
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.defaultPlaybackRate = playbackRate;
      audioRef.current.playbackRate = playbackRate;
    }

    if (videoRef.current) {
      videoRef.current.defaultPlaybackRate = playbackRate;
      videoRef.current.playbackRate = playbackRate;
    }
  }, [audioRef, playbackRate, videoRef, src]);

  return (
    <>
      {srcType?.includes('video') ? (
        <m.div
          animate={{
            height: isVideoVisible ? 'auto' : 0,
            marginBottom: isVideoVisible ? 0 : -16,
            overflow: 'hidden',
          }}
        >
          <video
            autopictureinpicture=""
            controls={true}
            key={src}
            onLoadedData={handleLoadedData}
            onLoadedMetadata={handleLoadedMetaData}
            onSeeking={handleTimeUpdate}
            onTimeUpdate={handleTimeUpdate}
            playsInline={true}
            poster={poster}
            preload="metadata"
            ref={videoRef}
            width={'100%'}
            {...props}
          >
            <source src={src} type={srcType} />
          </video>
        </m.div>
      ) : (
        // The `<audio>` has no `key`. A new file loads in the same element, so
        // the element that the visitor started can play the next file
        // (KTD14). Each video file keeps its own `<video>`.
        <audio
          className={`hidden w-full ${className ?? ''}`}
          controls={true}
          onLoadedData={handleLoadedData}
          onLoadedMetadata={handleLoadedMetaData}
          onSeeking={handleTimeUpdate}
          onTimeUpdate={handleTimeUpdate}
          preload="metadata"
          ref={audioRef}
          src={src}
          {...props}
        />
      )}
      {/**
       * TODO: The range input sits on a text line. This 10px text size keeps
       * the legacy height of that line. Remove it in a unit that names the
       * image change.
       */}
      <div className="relative text-[10px]">
        <label
          htmlFor={id}
          className="
            pointer-events-none absolute inset-0 m-auto grid
            grid-cols-[max-content_1fr_max-content] items-center
            justify-between gap-4 px-2
          "
        >
          <Typography
            as="span"
            size="paragraph"
            className="text-white tabular-nums mix-blend-difference"
            shouldTrimTextBox={false}
          >
            {duration === 0 ? '...' : secondsToFormattedTime(currentTime)}
          </Typography>
          {title && isTitleVisible ? (
            <Typography
              as="h4"
              size="paragraph"
              className="font-bold text-white tabular-nums mix-blend-difference"
              textAlign="center"
              whitespace="ellipsis"
              shouldTrimTextBox={false}
            >
              {title}
            </Typography>
          ) : null}
          <Typography
            as="span"
            size="paragraph"
            className="col-start-3 text-white tabular-nums mix-blend-difference"
            textAlign="right"
            shouldTrimTextBox={false}
          >
            {duration === 0
              ? '...'
              : secondsToFormattedTime(
                  Math.floor(duration) - Math.floor(currentTime),
                )}
          </Typography>
        </label>
        <Range
          id={id}
          onChange={handleMediaRangeChange}
          variant="audio"
          min={0}
          max={duration}
          step={1}
          value={currentTime}
        />
      </div>
    </>
  );
};
