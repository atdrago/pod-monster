'use client';

import { AnimatePresence, m } from 'framer-motion';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  FunctionComponent,
  ReactEventHandler,
  useEffect,
  useRef,
  useState,
} from 'react';

import { Artwork } from 'components/atoms/Artwork';
import { Icon } from 'components/atoms/Icon';
import { IconButton } from 'components/atoms/IconButton';
import { PlayPauseIcon } from 'components/atoms/PlayPauseIcon';
import { Range } from 'components/atoms/Range';
import { Typography } from 'components/atoms/Typography';
import { VolumeIcon } from 'components/atoms/VolumeIcon';
import { Stack } from 'components/layouts/Stack';
import { Media } from 'components/molecules/Media';
import { SelectField } from 'components/molecules/SelectField';
import { SizeField } from 'components/molecules/SizeField';
import {
  DEFAULT_SEEK_BACKWARD_OFFSET,
  DEFAULT_SEEK_FORWARD_OFFSET,
  useMediaContext,
} from 'contexts/MediaContext';
import { useIsMobileDevice } from 'hooks/useIsMobileDevice';
import NextIcon from 'icons/next2.svg';
import PreviousIcon from 'icons/previous2.svg';
import SpinnerIcon from 'icons/spinner11.svg';
import StopIcon from 'icons/stop.svg';
import { bufferedTimeRangesToTuples } from 'utils/bufferedTimeRangesToTuples';
import {
  getEpisodeWords,
  getListLinkText,
  TRACK_CONTROL_WORDS,
} from 'utils/mediumWords';
import { getEpisodePath, getPodcastPath } from 'utils/paths';
import { playbackRates, type PlaybackRate } from 'utils/playbackRates';
import { transportPairOf } from 'utils/playOrder';

interface MediaPlayerProps {
  className?: string;
}

const containerPinnedClasses = {
  pinned:
    'bottom-0 w-screen max-w-[512px] min-[512px]:bottom-4 min-[512px]:ml-0 min-[512px]:w-[480px]',
  unpinned: 'bottom-4 ml-0 w-screen max-w-[480px]',
} as const;

const playerPinnedClasses = {
  pinned: 'shadow-elevation-high standalone:max-[512px]:py-8',
  unpinned: 'shadow-elevation-medium',
} as const;

const rateDecimalToFraction = (rate: PlaybackRate): string => {
  switch (rate) {
    case 0.25:
      return '¼';
    case 0.5:
      return '½';
    case 0.75:
      return '¾';
    case 1.25:
      return '1¼';
    case 1.5:
      return '1½';
    case 1.75:
      return '1¾';
    case 1:
    case 2:
    default:
      return `${rate}`;
  }
};

const fractionToPlaybackRate = (fraction: string): PlaybackRate | null => {
  switch (fraction) {
    case '¼':
      return 0.25;
    case '½':
      return 0.5;
    case '¾':
      return 0.75;
    case '1¼':
      return 1.25;
    case '1½':
      return 1.5;
    case '1¾':
      return 1.75;
    case '1':
      return 1;
    case '2':
      return 2;
    default:
      return null;
  }
};

export const MediaPlayer: FunctionComponent<MediaPlayerProps> = ({
  className,
}) => {
  const {
    audioRef,
    chapters,
    currentChapter,
    currentTime,
    didError,
    duration,
    episodeIdentity,
    episodeImage,
    episodeImageDimensions,
    episodeTitle,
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
    mediaPlayerCurrentTime,
    mediumKind,
    next,
    pause,
    playOrder,
    playPause,
    playbackRate,
    previous,
    resetMediaContext,
    seekBackward,
    seekForward,
    setCurrentTime,
    setDuration,
    setIsMuted,
    setIsPaused,
    setIsStartInFlight,
    setMediaPlayerCurrentTime,
    setPlaybackRate,
    setProgressEventBufferedTuples,
    setSize,
    setVolume,
    size,
    src,
    srcType,
    videoRef,
    volume,
  } = useMediaContext();
  const intersectionObserverRef = useRef<HTMLDivElement | null>(null);
  const pathname = usePathname();
  const [isPinned, setIsPinned] = useState(false);
  const pinnedVariant = isPinned ? 'pinned' : 'unpinned';

  const playerArtwork = currentChapter?.img || episodeImage || feedImage;
  const { loadFailureText, pauseLabel, playLabel } =
    getEpisodeWords(mediumKind);
  const isTrackPair = transportPairOf(mediumKind) === 'track';
  // A music episode plays at 1x and has no speed control. The saved rate stays
  // for each other episode (R38).
  const isMusicEpisode = mediumKind === 'music';

  const isMobileDevice = useIsMobileDevice();

  const handleEnded: ReactEventHandler<HTMLMediaElement> = (event) => {
    handleMediaEnded(event.currentTarget);
  };

  /**
   * A new file in the element fires `abort` for the last file, and the
   * element reports the time 0 before the new file loads. Thus, while a start
   * is in flight, the player does not pause at `abort`, and it does not take
   * that 0 as the position of the new episode (KTD14).
   */
  const handleAbort = () => {
    if (!isStartInFlight) {
      pause();
    }
  };

  const handleCurrentTimeChange = (nextCurrentTime: number) => {
    if (!isStartInFlight) {
      setMediaPlayerCurrentTime(nextCurrentTime);
    }
  };

  const handlePlaying = () => {
    setIsPaused(false);
    setIsStartInFlight(false);
  };

  const handleLoadedData: ReactEventHandler<HTMLMediaElement> = async (
    event,
  ) => {
    if (audioRef.current) {
      if (audioRef.current.paused && !isPaused) {
        await audioRef.current.play();
      }
    }

    if (videoRef.current) {
      if (videoRef.current.paused && !isPaused) {
        await videoRef.current.play();
      }
    }

    if (
      event.currentTarget?.duration &&
      event.currentTarget.duration !== Infinity
    ) {
      setDuration(event.currentTarget.duration);
    }
  };

  const handleVolumeRangeChange: ReactEventHandler<HTMLInputElement> = (
    event,
  ) => {
    if (audioRef.current) {
      audioRef.current.volume = event.currentTarget.valueAsNumber;
    }

    if (videoRef.current) {
      videoRef.current.volume = event.currentTarget.valueAsNumber;
    }

    setVolume(event.currentTarget.valueAsNumber);
  };

  const handleMuteClick: ReactEventHandler<HTMLButtonElement> = () => {
    if (audioRef.current) {
      if (audioRef.current.muted) {
        audioRef.current.muted = false;
      } else {
        audioRef.current.muted = true;
      }
    }

    if (videoRef.current) {
      if (videoRef.current.muted) {
        videoRef.current.muted = false;
      } else {
        videoRef.current.muted = true;
      }
    }

    setIsMuted(audioRef.current?.muted ?? videoRef.current?.muted ?? false);
  };

  useEffect(() => {
    const ref = intersectionObserverRef.current;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsPinned(entry.intersectionRatio < 1);
      },
      { threshold: [1] },
    );

    if (ref) {
      observer.observe(ref);
    }

    return () => {
      if (ref) {
        observer.unobserve(ref);
      }
    };
  }, [src]);

  const episodePath =
    episodeIdentity === null || feedUrl === null
      ? null
      : getEpisodePath({ episodeIdentity, feedUrl });
  // A `/feeds/` page redirects any other form of its segments to the
  // canonical path. Thus, an exact match finds the page of the episode.
  const isPlayingEpisodeOfCurrentPage =
    episodePath !== null && pathname === episodePath;
  // The same rule finds the list page of the list order. The player shows no
  // link to the page that is open (R50).
  const listLink =
    playOrder?.kind === 'list'
      ? { href: getPodcastPath(playOrder), text: getListLinkText(playOrder) }
      : null;
  const isListLinkVisible = listLink !== null && pathname !== listLink.href;

  const animationProperties = {
    animate: {
      height: 'auto',
      marginBottom: 0,
      opacity: 1,
      overflow: 'visible',
    },
    enter: { height: 'auto', marginBottom: 0, opacity: 1, overflow: 'hidden' },
    exit: { height: 0, marginBottom: -16, opacity: 0, overflow: 'hidden' },
    initial: { height: 0, marginBottom: -16, opacity: 0, overflow: 'hidden' },
  };

  const isVideo = srcType && srcType.includes('video');
  const hasChapters = chapters && chapters.length > 0;

  return (
    <AnimatePresence>
      {src && (
        <m.aside
          className={`
            sticky top-0 z-1 bg-background-blurred-opaque
            supports-[backdrop-filter]:bg-background-blurred
            supports-[backdrop-filter]:backdrop-blur-[6px]
            ${containerPinnedClasses[pinnedVariant]}
            ${className ?? ''}
          `}
          animate={{
            height: 'auto',
            marginBottom: 0,
            marginTop: 0,
            opacity: 1,
            y: '0',
          }}
          initial={{
            height: 'auto',
            marginBottom: 0,
            marginTop: 0,
            opacity: 0,
            y: '100%',
          }}
          exit={{
            height: '0',
            marginBottom: '-16px',
            marginTop: '-16px',
            opacity: 0,
            y: '100%',
          }}
        >
          <div
            className="absolute -bottom-[17px] h-0"
            ref={intersectionObserverRef}
          ></div>
          <m.div
            className={`
              mx-auto flex w-full flex-col items-stretch gap-4 overflow-hidden
              border-0 p-4 transition-[box-shadow,transform] duration-500
              ease-[ease]
              ${playerPinnedClasses[pinnedVariant]}
            `}
          >
            <AnimatePresence>
              {size === 2 && (
                <Stack as={m.div} space="small" {...animationProperties}>
                  {episodeTitle || isListLinkVisible ? (
                    <Stack space="xsmall">
                      {episodeTitle ? (
                        <Typography
                          as="h4"
                          size="headingSmaller"
                          textAlign="center"
                          whitespace="ellipsis"
                          className="font-bold"
                        >
                          {episodePath !== null &&
                          !isPlayingEpisodeOfCurrentPage ? (
                            <Link
                              className="underline"
                              href={episodePath}
                              onClick={() => {
                                setSize(1);
                              }}
                            >
                              {episodeTitle}
                            </Link>
                          ) : (
                            episodeTitle
                          )}
                        </Typography>
                      ) : null}
                      {isListLinkVisible ? (
                        <Typography
                          as="p"
                          size="paragraph"
                          textAlign="center"
                          whitespace="ellipsis"
                        >
                          <Link
                            className="underline"
                            href={listLink.href}
                            onClick={() => {
                              setSize(1);
                            }}
                          >
                            {listLink.text}
                          </Link>
                        </Typography>
                      ) : null}
                    </Stack>
                  ) : null}
                  {currentChapter && currentChapter.title && (
                    <Typography
                      as="h5"
                      className="font-bold"
                      size="paragraph"
                      textAlign="center"
                      whitespace="ellipsis"
                    >
                      {currentChapter?.url ? (
                        <Link
                          rel="noreferrer noopener"
                          target="_blank"
                          className="underline"
                          href={currentChapter?.url}
                        >
                          {currentChapter.title}
                        </Link>
                      ) : (
                        currentChapter.title
                      )}
                    </Typography>
                  )}
                  {!isVideo && playerArtwork ? (
                    <Artwork
                      alt=""
                      height={episodeImageDimensions?.height}
                      isSquare={!!episodeImageDimensions && !!hasChapters}
                      src={playerArtwork}
                      width={episodeImageDimensions?.width}
                    />
                  ) : null}
                </Stack>
              )}
            </AnimatePresence>
            {/**
             * 1. Waiting
             * 2. Suspend
             * 3. CanPlay
             * 4. Playing
             */}
            <Media
              audioRef={audioRef}
              currentTime={mediaPlayerCurrentTime}
              duration={duration}
              isTitleVisible={!!feedTitle}
              isVideoVisible={size === 2}
              onCurrentTimeChange={handleCurrentTimeChange}
              onAbort={handleAbort}
              onEnded={handleEnded}
              onError={handleMediaError}
              onLoadedData={handleLoadedData}
              onLoadedMetadata={handleLoadedData}
              onPause={() => setIsPaused(true)}
              onPlay={() => setIsPaused(false)}
              onPlaying={handlePlaying}
              onStartTimeChange={setCurrentTime}
              onVolumeChange={(event) => setVolume(event.currentTarget.volume)}
              onProgress={(event) => {
                setProgressEventBufferedTuples(
                  bufferedTimeRangesToTuples(event.currentTarget.buffered),
                );
              }}
              playbackRate={isMusicEpisode ? 1 : playbackRate}
              poster={playerArtwork ?? undefined}
              src={src}
              srcType={srcType ?? undefined}
              startTime={currentTime}
              title={didError ? `⚠️ ${loadFailureText}` : (feedTitle ?? '')}
              videoRef={videoRef}
            />
            <AnimatePresence>
              {!isMobileDevice && !isVideo && size === 2 && (
                <m.div
                  // The right padding matches the width of the mute button.
                  // Thus, the range sits in the center of the row.
                  className="mx-auto flex w-[280px] items-center pr-[30px]"
                  {...animationProperties}
                >
                  <button
                    aria-label="Mute"
                    className="m-0 inline-flex w-[30px] cursor-pointer items-center border-0 bg-transparent px-2 py-1 text-foreground"
                    type="button"
                    onClick={handleMuteClick}
                  >
                    <VolumeIcon isMuted={isMuted} volume={volume} />
                  </button>
                  <Range
                    aria-label="Volume"
                    onChange={handleVolumeRangeChange}
                    max="1"
                    min="0"
                    step="0.01"
                    value={volume}
                    variant="volume"
                  />
                </m.div>
              )}
            </AnimatePresence>
            <div className="grid grid-cols-[30px_1fr_155px_1fr_18px] items-center">
              <IconButton
                label={'Stop'}
                onClick={resetMediaContext}
                size="small"
              >
                <Icon size="medium">
                  <StopIcon />
                </Icon>
              </IconButton>
              <Stack
                align="center"
                justify="center"
                kind="flexRow"
                space="small"
                className="col-start-3"
              >
                {isTrackPair ? (
                  <IconButton
                    background="circle"
                    className="disabled:cursor-default disabled:opacity-50"
                    disabled={!isPreviousEnabled}
                    label={TRACK_CONTROL_WORDS.previousLabel}
                    onClick={previous}
                    size={'small'}
                  >
                    <Icon size={'small'}>
                      <PreviousIcon />
                    </Icon>
                  </IconButton>
                ) : (
                  <IconButton
                    background="circle"
                    label={'Rewind 15 seconds'}
                    onClick={() =>
                      seekBackward({ seekOffset: DEFAULT_SEEK_BACKWARD_OFFSET })
                    }
                    size={'small'}
                  >
                    <Icon size={'small'} orientation="reverse">
                      <SpinnerIcon />
                    </Icon>
                  </IconButton>
                )}
                <IconButton
                  background="circle"
                  label={isPaused ? playLabel : pauseLabel}
                  onClick={playPause}
                  size={'medium'}
                >
                  <PlayPauseIcon
                    size="medium"
                    isPaused={isPaused}
                    isLoading={isLoadingAtCurrentTime}
                  />
                </IconButton>
                {isTrackPair ? (
                  <IconButton
                    background="circle"
                    className="disabled:cursor-default disabled:opacity-50"
                    disabled={!isNextEnabled}
                    label={TRACK_CONTROL_WORDS.nextLabel}
                    onClick={next}
                    size={'small'}
                  >
                    <Icon size={'small'}>
                      <NextIcon />
                    </Icon>
                  </IconButton>
                ) : (
                  <IconButton
                    background="circle"
                    label={'Skip 30 seconds'}
                    onClick={() =>
                      seekForward({ seekOffset: DEFAULT_SEEK_FORWARD_OFFSET })
                    }
                    size={'small'}
                  >
                    <Icon size={'small'}>
                      <SpinnerIcon />
                    </Icon>
                  </IconButton>
                )}
              </Stack>
              {isMusicEpisode ? null : (
                <div className="mx-2">
                  <SelectField
                    value={rateDecimalToFraction(playbackRate)}
                    label={`${rateDecimalToFraction(playbackRate)}x`}
                    onChange={(event) => {
                      const nextPlaybackRate = fractionToPlaybackRate(
                        event.currentTarget.value,
                      );

                      if (nextPlaybackRate) {
                        setPlaybackRate(nextPlaybackRate);
                      }
                    }}
                  >
                    {playbackRates.map((rate) => {
                      return (
                        <option key={rate} value={rateDecimalToFraction(rate)}>
                          {rateDecimalToFraction(rate)}
                        </option>
                      );
                    })}
                  </SelectField>
                </div>
              )}
              <SizeField
                className="col-start-5"
                label="Player size"
                value={size}
                step={1}
                max={2}
                min={1}
                onChange={(value) => {
                  if (value === 1 || value === 2) {
                    setSize(value);
                  }
                }}
              />
            </div>
          </m.div>
        </m.aside>
      )}
    </AnimatePresence>
  );
};
