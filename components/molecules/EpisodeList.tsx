'use client';

import { type PropsWithChildren, type ReactNode, useState } from 'react';

import { Checkbox } from 'components/atoms/Checkbox';
import { Typography } from 'components/atoms/Typography';
import { Stack } from 'components/layouts/Stack';
import { EpisodeRow } from 'components/molecules/EpisodeRow';
import { useMediaPlaybackContext } from 'contexts/MediaContext';
import { PagePlayContext } from 'contexts/PagePlayContext';
import { useSettingsContext } from 'contexts/SettingsContext';
import { usePlayRowControl } from 'hooks/usePlayRowControl';
import type { MediumKind } from 'utils/mediumKind';
import { getRowsHeading } from 'utils/mediumWords';
import { buildPagePlayControl } from 'utils/pagePlayControl';
import {
  getPlayerMark,
  hasPlayableFile,
  isPlayRow,
  isTrackRow,
} from 'utils/playRow';

interface EpisodeListProps {
  className?: string;
  episodes: Array<Parameters<typeof EpisodeRow>[0]['episode']>;
  /**
   * The header of the show page. The list renders it before the rows. An
   * album renders it inside `PagePlayContext`, so the Play button of the page
   * reads the rows (KTD26).
   */
  header?: ReactNode;
  /**
   * The kind of the show. The rows of an album are track rows, with no date
   * and no progress (R11), and an album shows each song (R17). Each song row
   * is a play row (R43).
   */
  mediumKind: MediumKind;
}

/**
 * Gives the Play button of an album page its state (R53 to R56). The target
 * row is the first song row with the mark, else the first song row with a
 * playable file. A press runs the path of a tap on that row (KTD27).
 */
const AlbumPagePlayProvider = ({
  children,
  episodes,
}: PropsWithChildren<Pick<EpisodeListProps, 'episodes'>>) => {
  const { getMark, pressPlayRow } = usePlayRowControl();
  const player = useMediaPlaybackContext();
  const { isDoneHydratingFromIdb } = useSettingsContext();

  const rows = episodes.map((episode) => ({
    canPlay: hasPlayableFile(episode),
    episode,
    mark: getMark({ episode }),
    rowId: episode.identity,
  }));
  const markedRows = rows.filter(({ mark }) => mark !== 'none');
  const control = buildPagePlayControl({
    isSavedPositionPending: !isDoneHydratingFromIdb,
    isStartInFlight: player.isStartInFlight,
    markKind: getPlayerMark(player),
    markedRowIds: markedRows.map(({ rowId }) => rowId),
    onPlayRequest: async (rowId) => {
      const targetRow = rows.find((row) => row.rowId === rowId);

      if (targetRow !== undefined) {
        await pressPlayRow({ episode: targetRow.episode });
      }
    },
    rows,
  });

  return <PagePlayContext value={control}>{children}</PagePlayContext>;
};

export const EpisodeList = ({
  className,
  episodes,
  header,
  mediumKind,
}: EpisodeListProps) => {
  const [shouldIncludeTrailers, setShouldIncludeTrailers] = useState(false);

  const isAlbum = mediumKind === 'music';
  const hasTrailers =
    !isAlbum && episodes.some(({ episodeType }) => episodeType === 'trailer');

  const heading = getRowsHeading({ mediumKind });
  const filteredEpisodes =
    hasTrailers && !shouldIncludeTrailers
      ? episodes.filter(({ episodeType }) => episodeType !== 'trailer')
      : episodes;

  return (
    <>
      {/* A standard show has no provider, so its page shows no Play button. */}
      {isAlbum ? (
        <AlbumPagePlayProvider episodes={filteredEpisodes}>
          {header}
        </AlbumPagePlayProvider>
      ) : (
        header
      )}
      <Stack className={className} space="small">
        {heading === undefined ? null : (
          <Stack kind="flexRow">
            <Typography as="h4" className="font-bold" size="headingSmaller">
              {heading}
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
        )}
        {filteredEpisodes.map((episode) => (
          <EpisodeRow
            episode={episode}
            isPlayRow={isPlayRow({
              isListEntry: false,
              showMediumKind: mediumKind,
            })}
            isTrack={isTrackRow({ showMediumKind: mediumKind })}
            key={episode.identity}
          />
        ))}
      </Stack>
    </>
  );
};
