'use client';

import Link from 'next/link';

import { Artwork } from 'components/atoms/Artwork';
import { Badge } from 'components/atoms/Badge';
import { Icon } from 'components/atoms/Icon';
import { Typography } from 'components/atoms/Typography';
import { Stack } from 'components/layouts/Stack';
import { EpisodeProgress } from 'components/molecules/EpisodeProgress';
import ExplicitIcon from 'icons/explicit.svg';
import type { PodcastEpisode } from 'types/PodcastFeed';
import { getEpisodePath } from 'utils/paths';

interface EpisodeRowProps {
  className?: string;
  episode: Pick<
    PodcastEpisode,
    | 'datePublished'
    | 'duration'
    | 'episodeType'
    | 'explicit'
    | 'feedImage'
    | 'feedUrl'
    | 'identity'
    | 'image'
    | 'title'
  >;
  /**
   * A track row shows no publish date, no time left, and no played mark (R11).
   */
  isTrack: boolean;
  /** The "Artist · Album" line under the title of a list entry (R10). */
  sourceLine?: string;
}

export const EpisodeRow = ({
  className,
  episode,
  isTrack,
  sourceLine,
}: EpisodeRowProps) => {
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
      <Artwork
        alt=""
        height={80}
        shadow={true}
        src={episode.image || episode.feedImage}
        width={80}
      />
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
    </Stack>
  );
};
