'use client';

import { useState } from 'react';

import { Checkbox } from 'components/atoms/Checkbox';
import { Typography } from 'components/atoms/Typography';
import { Stack } from 'components/layouts/Stack';
import { EpisodeRow } from 'components/molecules/EpisodeRow';
import type { MediumKind } from 'utils/mediumKind';
import { getRowsHeading } from 'utils/mediumWords';
import { isTrackRow } from 'utils/playRow';

interface EpisodeListProps {
  episodes: Array<Parameters<typeof EpisodeRow>[0]['episode']>;
  /**
   * The kind of the show. The rows of an album are track rows, with no date
   * and no progress (R11), and an album shows each song (R17).
   */
  mediumKind: MediumKind;
}

export const EpisodeList = ({ episodes, mediumKind }: EpisodeListProps) => {
  const [shouldIncludeTrailers, setShouldIncludeTrailers] = useState(false);

  const isAlbum = mediumKind === 'music';
  const hasTrailers =
    !isAlbum && episodes.some(({ episodeType }) => episodeType === 'trailer');

  const filteredEpisodes =
    hasTrailers && !shouldIncludeTrailers
      ? episodes.filter(({ episodeType }) => episodeType !== 'trailer')
      : episodes;

  return (
    <Stack space="small">
      <Stack kind="flexRow">
        <Typography as="h4" className="font-bold" size="headingSmaller">
          {getRowsHeading({ mediumKind })}
        </Typography>
        {hasTrailers ? (
          <Checkbox
            checked={shouldIncludeTrailers}
            onChange={(event) =>
              setShouldIncludeTrailers(event.currentTarget.checked)
            }
          >
            Include trailers
          </Checkbox>
        ) : null}
      </Stack>
      {filteredEpisodes.map((episode) => (
        <EpisodeRow
          episode={episode}
          isTrack={isTrackRow({ showMediumKind: mediumKind })}
          key={episode.identity}
        />
      ))}
    </Stack>
  );
};
