import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type RefObject, useEffect, useState } from 'react';

import { fetchListEntries } from 'rest/fetchListEntries';
import type { FeedList, ListEntryAnswer } from 'types/ListEntry';

interface UseListEntryPageOptions extends Pick<FeedList, 'pairs' | 'revision'> {
  /** The element that holds the rows of the page. */
  blockRef: RefObject<Element | null>;
  /** The position of the first pair of the page in the list. */
  offset: number;
}

// KTD7. A block that scrolls past in less time asks nothing.
const NEAR_VIEWPORT_DELAY_MILLISECONDS = 300;

// KTD9. A page with a `retry` entry asks again by itself after the first
// answer and after the second answer. The owner does not want more load on
// the index, so the list has no more timed tries.
const TIMED_TRY_DELAYS_MILLISECONDS = [5_000, 15_000];

const RETRY_ANSWER: ListEntryAnswer = { state: 'retry' };

/**
 * Holds the answers of one page of a list feed (KTD9). The page asks after
 * its block stays near the viewport for 300 ms, and the query stays on after
 * that. A later request sends only the pairs that answered `retry`.
 */
export const useListEntryPage = ({
  blockRef,
  offset,
  pairs,
  revision,
}: UseListEntryPageOptions) => {
  const queryClient = useQueryClient();
  const [hasStayedNearViewport, setHasStayedNearViewport] = useState(false);
  const queryKey = ['listEntries', revision, offset];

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
    enabled: hasStayedNearViewport,
    queryFn: async () => {
      const previousAnswers =
        queryClient.getQueryData<Array<ListEntryAnswer>>(queryKey);
      const askedPositions = pairs.flatMap((_, position) => {
        const previousAnswer = previousAnswers?.at(position);

        return previousAnswer === undefined || previousAnswer.state === 'retry'
          ? [position]
          : [];
      });
      const newAnswers = await fetchListEntries(
        askedPositions.map((position) => pairs[position]),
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
    queryKey,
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
    refetchOnMount: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: Infinity,
  });
};
