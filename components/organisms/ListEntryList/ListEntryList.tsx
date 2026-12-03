'use client';

import Link from 'next/link';
import { useRef } from 'react';

import { Artwork } from 'components/atoms/Artwork';
import { Typography } from 'components/atoms/Typography';
import { Stack } from 'components/layouts/Stack';
import { EpisodeRow } from 'components/molecules/EpisodeRow';
import { useListEntryPage } from 'hooks/useListEntryPage';
import type { FeedList, ListEntryShow } from 'types/ListEntry';
import type { PodcastFeed } from 'types/PodcastFeed';
import { buildListEntrySourceLine } from 'utils/listEntrySourceLine';
import { getRowsHeading, LIST_WORDS } from 'utils/mediumWords';
import { getPodcastPath } from 'utils/paths';
import { isTrackRow } from 'utils/playRow';

type ListEntryListProps = Pick<FeedList, 'pairs' | 'revision'> &
  Pick<PodcastFeed, 'isMusicList'> & {
    className?: string;
  };

type ListEntryBlockProps = Pick<
  ListEntryListProps,
  'isMusicList' | 'pairs' | 'revision'
> & {
  /** The position of the first pair of the block in the list. */
  offset: number;
};

// KTD7. One call of the route takes at most 25 pairs.
const PAGE_SIZE = 25;

// KTD10. Each row has one height, so a placeholder and its answer take the
// same space. The tallest row, an episode row with a source line, is about
// 96.4 px. The paint containment of `content-visibility` clips at the edge of
// the row. The clip margin keeps the shadow of the artwork, which reaches
// 22 px past the artwork. A browser with no `overflow-clip-margin` clips it.
const ROW_CLASS_NAME = `
  h-25 w-full
  [content-visibility:auto] [contain-intrinsic-size:auto_100px]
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
    <Stack aria-busy={isPending} ref={blockRef} space="small">
      {pairs.map((_, index) => {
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
                isTrack={isTrackRow({
                  isMusicList,
                  showMediumKind: episode.feedMediumKind,
                })}
                key={position}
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
 * The entries of a list feed, in the place of the episodes of a show page
 * (R8). Each block of 25 positions loads its own page of answers when it comes
 * near the viewport (R9).
 */
export const ListEntryList = ({
  className,
  isMusicList,
  pairs,
  revision,
}: ListEntryListProps) => {
  const offsets = Array.from(
    { length: Math.ceil(pairs.length / PAGE_SIZE) },
    (_, index) => index * PAGE_SIZE,
  );

  return (
    <Stack className={className} space="small">
      <Typography as="h4" className="font-bold" size="headingSmaller">
        {getRowsHeading({ isMusicList, mediumKind: 'list' })}
      </Typography>
      {pairs.length === 0 ? (
        <Typography as="p" size="paragraph">
          {LIST_WORDS.emptyList}
        </Typography>
      ) : (
        offsets.map((offset) => (
          // A new revision is a new list, so each of its blocks waits to
          // come near the viewport again (R15).
          <ListEntryBlock
            isMusicList={isMusicList}
            key={`${revision}:${offset}`}
            offset={offset}
            pairs={pairs.slice(offset, offset + PAGE_SIZE)}
            revision={revision}
          />
        ))
      )}
    </Stack>
  );
};
