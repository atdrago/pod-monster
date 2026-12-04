'use client';

import { type Query, useQueries, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import {
  type PropsWithChildren,
  type ReactNode,
  useEffect,
  useRef,
} from 'react';

import { Artwork } from 'components/atoms/Artwork';
import { Typography } from 'components/atoms/Typography';
import { Stack } from 'components/layouts/Stack';
import { EpisodeRow } from 'components/molecules/EpisodeRow';
import { useMediaPlaybackContext } from 'contexts/MediaContext';
import { PagePlayContext } from 'contexts/PagePlayContext';
import { useSettingsContext } from 'contexts/SettingsContext';
import {
  listEntryPageOffset,
  listEntryPageQueryOptions,
  useListEntryPage,
} from 'hooks/useListEntryPage';
import { usePlayRowControl } from 'hooks/usePlayRowControl';
import { playOrderSourceQueryOptions } from 'rest/fetchPlayOrderSource';
import type { FeedList, ListEntryAnswer, ListEntryShow } from 'types/ListEntry';
import type { PodcastFeed } from 'types/PodcastFeed';
import { LIST_ENTRY_PAGE_SIZE } from 'utils/listEntryPageSize';
import { buildListEntrySourceLine } from 'utils/listEntrySourceLine';
import { getRowsHeading, LIST_WORDS } from 'utils/mediumWords';
import { buildPagePlayControl } from 'utils/pagePlayControl';
import { getPodcastPath } from 'utils/paths';
import { relocateListOrder } from 'utils/playOrder';
import {
  getPlayerMark,
  hasPlayableFile,
  isPlayRow,
  isTrackRow,
} from 'utils/playRow';

type ListEntryListProps = Pick<FeedList, 'pairs' | 'revision'> &
  Pick<PodcastFeed, 'isMusicList'> & {
    className?: string;
    /**
     * The URL of the list feed. A list order holds it, so the player can read
     * the list again after a reload and link to the list page.
     */
    feedUrl: string;
    /**
     * The header of the list page. The list renders it before the rows,
     * inside `PagePlayContext`, so the Play button of the page reads the rows
     * (KTD26).
     */
    header?: ReactNode;
  };

/** The pairs of one page of 25 positions, and the position of its first pair. */
interface ListEntryPage {
  offset: number;
  pairs: FeedList['pairs'];
}

type ListEntryBlockProps = Pick<
  ListEntryListProps,
  'feedUrl' | 'isMusicList' | 'revision'
> &
  ListEntryPage;

type ListEntryPagePlayProviderProps = Pick<
  ListEntryListProps,
  'feedUrl' | 'isMusicList' | 'pairs' | 'revision'
> & {
  pages: Array<ListEntryPage>;
};

// KTD10. Each row has one height, so a placeholder and its answer take the
// same space. The rows touch, and the 96 px height is the pitch of the rows of
// a show page: 80 px of artwork and a 16 px gap. The paint containment of
// `content-visibility` clips at the edge of the row. The clip margin keeps the
// shadow of the artwork, which reaches 22 px past the artwork. A browser with
// no `overflow-clip-margin` clips it.
const ROW_CLASS_NAME = `
  h-24 w-full
  [content-visibility:auto] [contain-intrinsic-size:auto_96px]
  [overflow-clip-margin:24px]
`;

const ROW_LAYOUT_CLASS_NAME = 'flex flex-row items-center gap-4';

const ARTWORK_PLACEHOLDER_CLASS_NAME = 'size-20 shrink-0 bg-background-blurred';

const PlaceholderRow = () => (
  <div
    aria-hidden="true"
    className={`${ROW_CLASS_NAME} ${ROW_LAYOUT_CLASS_NAME}`}
  >
    <div className={ARTWORK_PLACEHOLDER_CLASS_NAME} />
    <div className="flex grow flex-col gap-2">
      <div className="h-4 w-3/4 bg-background-blurred" />
      <div className="h-3 w-1/2 bg-background-blurred" />
    </div>
  </div>
);

const ShowRow = ({ show }: { show: ListEntryShow }) => (
  <Stack
    align="center"
    as={Link}
    className={`no-underline ${ROW_CLASS_NAME}`}
    href={getPodcastPath({ feedUrl: show.url })}
    kind="flexRow"
    space="small"
  >
    <Artwork alt="" height={80} shadow={true} src={show.image} width={80} />
    <Typography
      as="h3"
      className="font-bold"
      size="headingSmaller"
      shouldTrimTextBox={false}
      whitespace="ellipsis"
    >
      {show.title}
    </Typography>
  </Stack>
);

const UnavailableRow = () => (
  <div className={`${ROW_CLASS_NAME} ${ROW_LAYOUT_CLASS_NAME} opacity-50`}>
    <div className={ARTWORK_PLACEHOLDER_CLASS_NAME} />
    <Typography as="p" size="paragraph" shouldTrimTextBox={false}>
      {LIST_WORDS.unavailableRow}
    </Typography>
  </div>
);

const RetryRow = ({
  isDisabled,
  onClick,
}: {
  isDisabled: boolean;
  onClick: () => Promise<void>;
}) => (
  <button
    className={`
      ${ROW_CLASS_NAME} ${ROW_LAYOUT_CLASS_NAME}
      cursor-pointer text-left disabled:cursor-default disabled:opacity-50
    `}
    disabled={isDisabled}
    onClick={onClick}
    type="button"
  >
    <span className={ARTWORK_PLACEHOLDER_CLASS_NAME} />
    <Typography as="span" size="paragraph" shouldTrimTextBox={false}>
      {LIST_WORDS.retryRow}
    </Typography>
  </button>
);

const ListEntryBlock = ({
  feedUrl,
  isMusicList,
  offset,
  pairs,
  revision,
}: ListEntryBlockProps) => {
  const blockRef = useRef<HTMLElement>(null);
  const {
    data: answers,
    isFetching,
    isPending,
    refetch,
  } = useListEntryPage({ blockRef, offset, pairs, revision });

  const handleRetryClick = async () => {
    if (isFetching) {
      return;
    }

    // A press that comes before React shows the running request joins that
    // request, and sends no second one.
    await refetch({ cancelRefetch: false });
  };

  return (
    <Stack aria-busy={isPending} ref={blockRef} space="none">
      {pairs.map((pair, index) => {
        const position = offset + index;
        const answer = answers?.at(index);

        if (answer === undefined && isPending) {
          return <PlaceholderRow key={position} />;
        }

        switch (answer?.state) {
          case 'episode': {
            const { episode } = answer;

            return (
              <EpisodeRow
                className={ROW_CLASS_NAME}
                episode={episode}
                isPlayRow={isPlayRow({
                  isListEntry: true,
                  showMediumKind: episode.feedMediumKind,
                })}
                isTrack={isTrackRow({
                  isMusicList,
                  showMediumKind: episode.feedMediumKind,
                })}
                key={position}
                listEntry={{ feedUrl, isMusicList, pair, position, revision }}
                sourceLine={
                  buildListEntrySourceLine({
                    show: {
                      author: episode.feedAuthor,
                      title: episode.feedTitle,
                    },
                  })?.text
                }
              />
            );
          }
          case 'show':
            return <ShowRow key={position} show={answer.show} />;
          case 'unavailable':
            return <UnavailableRow key={position} />;
          default:
            // A `retry` answer, or no answer after the request of the page
            // failed. Each can ask again.
            return (
              <RetryRow
                isDisabled={isFetching}
                key={position}
                onClick={handleRetryClick}
              />
            );
        }
      })}
    </Stack>
  );
};

/**
 * Gives the Play button of a list page its state (R53 to R56). The provider
 * reads the answers of the pages in page order. Each block asks for its own
 * page, with one exception: the page of the row at the position of the Play
 * order asks at once, while it has no answer. Until the first page answers,
 * the button waits, also when a later page answers first. While the row of
 * the order has no answer, the button waits for that row. A press runs the
 * path of a tap on the target row (KTD27).
 */
const ListEntryPagePlayProvider = ({
  children,
  feedUrl,
  isMusicList,
  pages,
  pairs,
  revision,
}: PropsWithChildren<ListEntryPagePlayProviderProps>) => {
  const { getMark, pressPlayRow } = usePlayRowControl();
  const player = useMediaPlaybackContext();
  const { isDoneHydratingFromIdb } = useSettingsContext();
  // The position of the order in this list, by the move of R36 that the scan
  // of the order uses. The player makes the same move when it reads the list.
  const orderPosition =
    player.playOrder?.kind === 'list' && player.playOrder.feedUrl === feedUrl
      ? relocateListOrder(player.playOrder, { entries: pairs, revision })
          ?.position
      : undefined;
  const orderPageOffset =
    orderPosition === undefined
      ? undefined
      : listEntryPageOffset(orderPosition);
  const pageResults = useQueries({
    queries: pages.map(({ offset, pairs: pagePairs }) => ({
      ...listEntryPageQueryOptions({ offset, pairs: pagePairs, revision }),
      // The row of the order gets its mark, and the button its target, with
      // no scroll. A page with an answer asks nothing here, also with a
      // `retry` entry: its block and the scan of the order ask again.
      enabled:
        offset === orderPageOffset
          ? ({ state }: Pick<Query<Array<ListEntryAnswer>>, 'state'>) =>
              state.data === undefined
          : false,
    })),
  });

  const rows = pages.flatMap(({ offset, pairs: pagePairs }, pageIndex) =>
    (pageResults.at(pageIndex)?.data ?? []).flatMap((answer, index) => {
      const pair = pagePairs.at(index);

      if (answer.state !== 'episode' || pair === undefined) {
        return [];
      }

      const listEntry = {
        feedUrl,
        isMusicList,
        pair,
        position: offset + index,
        revision,
      };

      return [
        {
          canPlay: hasPlayableFile(answer.episode),
          episode: answer.episode,
          listEntry,
          mark: getMark({ episode: answer.episode, listEntry }),
          rowId: String(listEntry.position),
        },
      ];
    }),
  );
  const markedRows = rows.filter(({ mark }) => mark !== 'none');

  const getAnswerAt = (position: number) => {
    const offset = listEntryPageOffset(position);

    return pageResults
      .at(offset / LIST_ENTRY_PAGE_SIZE)
      ?.data?.at(position - offset);
  };

  const orderAnswer =
    orderPosition === undefined ? undefined : getAnswerAt(orderPosition);
  const control = buildPagePlayControl({
    areFirstRowsPending: pageResults.at(0)?.isPending ?? false,
    isOrderRowPending:
      orderPosition !== undefined &&
      (orderAnswer === undefined || orderAnswer.state === 'retry'),
    isSavedPositionPending: !isDoneHydratingFromIdb,
    isStartInFlight: player.isStartInFlight,
    markKind: getPlayerMark(player),
    markedRowIds: markedRows.map(({ rowId }) => rowId),
    onPlayRequest: async (rowId) => {
      const targetRow = rows.find((row) => row.rowId === rowId);

      if (targetRow !== undefined) {
        await pressPlayRow({
          episode: targetRow.episode,
          listEntry: targetRow.listEntry,
        });
      }
    },
    rows,
  });

  return <PagePlayContext value={control}>{children}</PagePlayContext>;
};

/**
 * The entries of a list feed, in the place of the episodes of a show page
 * (R8). Each block of 25 positions loads its own page of answers when it comes
 * near the viewport (R9).
 *
 * The list also puts its pairs into the query of the source of a Play order,
 * so a start from the page sends no request to the feed route (KTD23).
 */
export const ListEntryList = ({
  className,
  feedUrl,
  header,
  isMusicList,
  pairs,
  revision,
}: ListEntryListProps) => {
  const queryClient = useQueryClient();
  const heading = getRowsHeading({ isMusicList, mediumKind: 'list' });
  const pages = Array.from(
    { length: Math.ceil(pairs.length / LIST_ENTRY_PAGE_SIZE) },
    (_, index): ListEntryPage => {
      const offset = index * LIST_ENTRY_PAGE_SIZE;

      return {
        offset,
        pairs: pairs.slice(offset, offset + LIST_ENTRY_PAGE_SIZE),
      };
    },
  );

  useEffect(() => {
    const { queryKey } = playOrderSourceQueryOptions(feedUrl);
    const cachedSource = queryClient.getQueryData(queryKey);

    if (cachedSource?.kind === 'list' && cachedSource.revision === revision) {
      return;
    }

    queryClient.setQueryData(queryKey, {
      entries: pairs,
      isMusicList,
      kind: 'list',
      revision,
    });
  }, [feedUrl, isMusicList, pairs, queryClient, revision]);

  return (
    <>
      <ListEntryPagePlayProvider
        feedUrl={feedUrl}
        isMusicList={isMusicList}
        pages={pages}
        pairs={pairs}
        revision={revision}
      >
        {header}
      </ListEntryPagePlayProvider>
      {/*
       * Each row holds 8 px of space above its artwork, so the 8 px gap after
       * the heading makes 16 px, as on a show page.
       */}
      <Stack className={className} space="xsmall">
        {heading === undefined ? null : (
          <Typography as="h4" className="font-bold" size="headingSmaller">
            {heading}
          </Typography>
        )}
        {pairs.length === 0 ? (
          <Typography as="p" size="paragraph">
            {LIST_WORDS.emptyList}
          </Typography>
        ) : (
          <div>
            {pages.map((page) => (
              // A new revision is a new list, so each of its blocks waits to
              // come near the viewport again (R15).
              <ListEntryBlock
                feedUrl={feedUrl}
                isMusicList={isMusicList}
                key={`${revision}:${page.offset}`}
                offset={page.offset}
                pairs={page.pairs}
                revision={revision}
              />
            ))}
          </div>
        )}
      </Stack>
    </>
  );
};
