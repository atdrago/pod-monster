'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

import { Artwork } from 'components/atoms/Artwork';
import { Badge } from 'components/atoms/Badge';
import { Icon } from 'components/atoms/Icon';
import { Typography } from 'components/atoms/Typography';
import { Stack } from 'components/layouts/Stack';
import { EpisodeProgress } from 'components/molecules/EpisodeProgress';
import type { StartEpisodeOptions } from 'contexts/MediaContext';
import { usePlayRowControl } from 'hooks/usePlayRowControl';
import ExplicitIcon from 'icons/explicit.svg';
import InfoIcon from 'icons/info.svg';
import PauseIcon from 'icons/pause2.svg';
import PlayIcon from 'icons/play3.svg';
import SpinnerIcon from 'icons/spinner8.svg';
import type { ListEntryOrigin } from 'types/PlayOrder';
import type { PodcastEpisode } from 'types/PodcastFeed';
import { buildListEntrySourceLine } from 'utils/listEntrySourceLine';
import { getPlayRowInfoLabel, getPlayRowStateText } from 'utils/mediumWords';
import { getEpisodePath } from 'utils/paths';
import { hasPlayableFile, type PlayRowMark } from 'utils/playRow';

interface EpisodeRowProps {
  className?: string;
  /** The fields that the row shows, and the fields that a start reads. */
  episode: Pick<
    PodcastEpisode,
    'datePublished' | 'duration' | 'episodeType' | 'explicit'
  > &
    StartEpisodeOptions['episode'];
  /**
   * A play row plays its episode at a tap, and its info link opens the
   * episode page (R43, R44). A play row whose episode has no playable file is
   * a link to the episode page, as each other row is (R47).
   */
  isPlayRow?: boolean;
  /**
   * A track row shows no publish date, no time left, and no played mark (R11).
   */
  isTrack: boolean;
  /**
   * The list entry of a row of a list page. A start from the row gives the
   * list order at its position (R27), and the mark of the episode in the
   * player follows the position of the order (R45).
   */
  listEntry?: ListEntryOrigin;
  /** The "Artist · Album" line under the title of a list entry (R10). */
  sourceLine?: string;
}

type EpisodeRowContentProps = Pick<
  EpisodeRowProps,
  'episode' | 'isTrack' | 'sourceLine'
> & {
  artwork: ReactNode;
};

const EpisodeRowArtwork = ({ episode }: Pick<EpisodeRowProps, 'episode'>) => (
  <Artwork
    alt=""
    height={80}
    shadow={true}
    src={episode.image || episode.feedImage}
    width={80}
  />
);

const EpisodeRowContent = ({
  artwork,
  episode,
  isTrack,
  sourceLine,
}: EpisodeRowContentProps) => (
  <>
    {artwork}
    <Stack space="xsmall" style={{ overflowY: 'hidden', padding: '4px 0' }}>
      <Stack kind="flexRow" space="xxsmall" align="center">
        {episode.explicit ? (
          <Icon
            style={{ verticalAlign: 'middle' }}
            as={ExplicitIcon}
            size="smallMedium"
          />
        ) : null}{' '}
        {episode.episodeType === 'trailer' ? <Badge>Trailer</Badge> : null}
        <Typography
          as="h3"
          className="font-bold"
          size="headingSmaller"
          shouldTrimTextBox={false}
          whitespace="ellipsis"
        >
          {episode.title}
        </Typography>
      </Stack>
      {sourceLine === undefined ? null : (
        <Typography as="p" size="legal" whitespace="ellipsis">
          {sourceLine}
        </Typography>
      )}
      {isTrack ? null : <EpisodeProgress episode={episode} />}
    </Stack>
  </>
);

const PlayRowMarkIcon = ({ mark }: { mark: Exclude<PlayRowMark, 'none'> }) => {
  switch (mark) {
    case 'load':
      return <SpinnerIcon className="size-3.5 animate-spin" />;
    case 'pause':
      return <PauseIcon className="size-3.5" />;
    default:
      // The point of the triangle is to the right, so its center of weight
      // is left of its box. The margin moves the triangle to the center.
      return <PlayIcon className="ml-[3px] size-3.5" />;
  }
};

const PlayEpisodeRow = ({
  className,
  episode,
  isTrack,
  listEntry,
  sourceLine,
}: Omit<EpisodeRowProps, 'isPlayRow'>) => {
  const { getMark, pressPlayRow } = usePlayRowControl();

  const mark = getMark({ episode, listEntry });
  const sourceLabel = buildListEntrySourceLine({
    show: { author: episode.feedAuthor, title: episode.feedTitle },
  })?.label;
  // The name holds the title, the artist, the album, and the play state
  // (R49). A screen reader speaks it in one string.
  const buttonLabel = [episode.title, sourceLabel, getPlayRowStateText(mark)]
    .filter((part) => part !== undefined && part !== '')
    .join(', ');

  const handlePlayClick = async () => {
    await pressPlayRow({ episode, listEntry });
  };

  return (
    <Stack align="center" className={className} kind="flexRow" space="none">
      {/*
       * The button covers the artwork and the text, and the info link sits
       * beside it (KTD22). A control in a control is not valid HTML. A button
       * also holds no heading and no block, so the button holds no content,
       * and it lies over the content of the row.
       */}
      <Stack
        align="center"
        className="relative min-w-0 self-stretch"
        kind="flexRow"
        space="small"
      >
        <EpisodeRowContent
          artwork={
            <div className="relative shrink-0">
              <EpisodeRowArtwork episode={episode} />
              {mark === 'none' ? null : (
                <span
                  aria-hidden="true"
                  className="
                    absolute inset-0 m-auto flex size-8 items-center
                    justify-center rounded-full bg-black/60 text-white
                  "
                  data-testid={`playRowMark-${mark}`}
                >
                  <PlayRowMarkIcon mark={mark} />
                </span>
              )}
            </div>
          }
          episode={episode}
          isTrack={isTrack}
          sourceLine={sourceLine}
        />
        {/*
         * The button stays enabled while a start is in flight, so it keeps the
         * keyboard focus. The press does nothing then (R48).
         */}
        <button
          aria-label={buttonLabel}
          className="absolute inset-0 cursor-pointer"
          onClick={handlePlayClick}
          type="button"
        />
      </Stack>
      <Link
        aria-label={getPlayRowInfoLabel({ isTrack })}
        className="flex min-h-11 w-11 shrink-0 items-center justify-center self-stretch"
        href={getEpisodePath({
          episodeIdentity: episode.identity,
          feedUrl: episode.feedUrl,
        })}
      >
        <Icon size="smallMedium">
          <InfoIcon />
        </Icon>
      </Link>
    </Stack>
  );
};

export const EpisodeRow = ({
  className,
  episode,
  isPlayRow = false,
  isTrack,
  listEntry,
  sourceLine,
}: EpisodeRowProps) => {
  if (isPlayRow && hasPlayableFile(episode)) {
    return (
      <PlayEpisodeRow
        className={className}
        episode={episode}
        isTrack={isTrack}
        listEntry={listEntry}
        sourceLine={sourceLine}
      />
    );
  }

  return (
    <Stack
      align="center"
      as={Link}
      className={`no-underline ${className ?? ''}`}
      href={getEpisodePath({
        episodeIdentity: episode.identity,
        feedUrl: episode.feedUrl,
      })}
      kind="flexRow"
      space="small"
    >
      <EpisodeRowContent
        artwork={<EpisodeRowArtwork episode={episode} />}
        episode={episode}
        isTrack={isTrack}
        sourceLine={sourceLine}
      />
    </Stack>
  );
};
