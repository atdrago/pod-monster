import { queryOptions, useQuery } from '@tanstack/react-query';
import { type RefObject, useEffect, useState } from 'react';

import { fetchListEntries } from 'rest/fetchListEntries';
import type { FeedList, ListEntryAnswer } from 'types/ListEntry';
import { LIST_ENTRY_PAGE_SIZE } from 'utils/listEntryPageSize';

interface ListEntryPageOptions extends Pick<FeedList, 'pairs' | 'revision'> {
  /** The position of the first pair of the page in the list. */
  offset: number;
}

interface UseListEntryPageOptions extends ListEntryPageOptions {
  /** The element that holds the rows of the page. */
  blockRef: RefObject<Element | null>;
}

// KTD7. A block that scrolls past in less time asks nothing.
const NEAR_VIEWPORT_DELAY_MILLISECONDS = 300;

// KTD9. A page with a `retry` entry asks again by itself after the first
// answer and after the second answer. Each more timed try adds load on the
// index, so the list has no more timed tries.
const TIMED_TRY_DELAYS_MILLISECONDS = [5_000, 15_000];

const RETRY_ANSWER: ListEntryAnswer = { state: 'retry' };

/** The offset of the page that holds the list position `position`. */
export function listEntryPageOffset(position: number): number {
  return Math.floor(position / LIST_ENTRY_PAGE_SIZE) * LIST_ENTRY_PAGE_SIZE;
}

/**
 * The one query of a page of a list feed (KTD9). The list page and the scan of
 * a list order use these options, so both share one cache entry for each page
 * (KTD23). `pairs` are the pairs of the page only.
 *
 * A later request sends only the pairs that answered `retry`. The query never
 * goes stale, and it asks again only when a caller asks for it. When the list
 * page closes, its waiting and running requests stop.
 */
export const listEntryPageQueryOptions = ({
  offset,
  pairs,
  revision,
}: ListEntryPageOptions) =>
  queryOptions({
    queryFn: async ({ client, queryKey, signal }) => {
      const previousAnswers =
        client.getQueryData<Array<ListEntryAnswer>>(queryKey);
      const askedPositions = pairs.flatMap((_, position) => {
        const previousAnswer = previousAnswers?.at(position);

        return previousAnswer === undefined || previousAnswer.state === 'retry'
          ? [position]
          : [];
      });
      const newAnswers = await fetchListEntries(
        askedPositions.map((position) => pairs[position]),
        signal,
      );

      // A position with no answer is `retry`, so each later position keeps its
      // place.
      return pairs.map((_, position) => {
        const askedIndex = askedPositions.indexOf(position);
        const answer =
          askedIndex === -1
            ? previousAnswers?.at(position)
            : newAnswers.at(askedIndex);

        return answer ?? RETRY_ANSWER;
      });
    },
    queryKey: ['listEntries', revision, offset],
    refetchOnMount: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: Infinity,
  });

/**
 * Holds the answers of one page of a list feed (KTD9). The page asks after
 * its block stays near the viewport for 300 ms, and the query stays on after
 * that. A page with a `retry` entry asks again by itself two times.
 */
export const useListEntryPage = ({
  blockRef,
  offset,
  pairs,
  revision,
}: UseListEntryPageOptions) => {
  const [hasStayedNearViewport, setHasStayedNearViewport] = useState(false);

  useEffect(() => {
    const block = blockRef.current;

    if (block === null || hasStayedNearViewport) {
      return;
    }

    let nearViewportTimeout: ReturnType<typeof setTimeout> | undefined;
    // The margin of one viewport height lets a page ask before the visitor
    // sees its rows.
    const observer = new IntersectionObserver(
      (entries) => {
        clearTimeout(nearViewportTimeout);

        // The last entry holds the newest state of the block.
        if (entries.at(-1)?.isIntersecting) {
          nearViewportTimeout = setTimeout(() => {
            setHasStayedNearViewport(true);
          }, NEAR_VIEWPORT_DELAY_MILLISECONDS);
        }
      },
      { rootMargin: '100% 0px' },
    );

    observer.observe(block);

    return () => {
      clearTimeout(nearViewportTimeout);
      observer.disconnect();
    };
  }, [blockRef, hasStayedNearViewport]);

  return useQuery({
    ...listEntryPageQueryOptions({ offset, pairs, revision }),
    enabled: hasStayedNearViewport,
    refetchInterval: ({ state }) => {
      const hasRetryEntry =
        state.status === 'error' ||
        (state.data?.some((answer) => answer.state === 'retry') ?? false);

      if (!hasRetryEntry) {
        return false;
      }

      // A request that failed shows a retry row for each entry, so it counts
      // as an answer with `retry` entries.
      const answerCount = state.dataUpdateCount + state.errorUpdateCount;

      return TIMED_TRY_DELAYS_MILLISECONDS.at(answerCount - 1) ?? false;
    },
  });
};
