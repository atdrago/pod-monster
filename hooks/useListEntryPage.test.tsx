import {
  defaultScheduler,
  notifyManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { PropsWithChildren } from 'react';

import { fetchListEntries } from 'rest/fetchListEntries';
import type { ListEntryAnswer, ListEntryPair } from 'types/ListEntry';

import { useListEntryPage } from './useListEntryPage';

vi.mock('rest/fetchListEntries', () => ({ fetchListEntries: vi.fn() }));

/**
 * A stand-in for `IntersectionObserver`. The test tells it when a block comes
 * near the viewport and when it leaves.
 */
class FakeIntersectionObserver {
  static observers = new Set<FakeIntersectionObserver>();

  callback: IntersectionObserverCallback;
  targets = new Set<Element>();

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    FakeIntersectionObserver.observers.add(this);
  }

  observe(target: Element) {
    this.targets.add(target);
  }

  unobserve(target: Element) {
    this.targets.delete(target);
  }

  disconnect() {
    this.targets.clear();
    FakeIntersectionObserver.observers.delete(this);
  }

  takeRecords() {
    return [];
  }
}

function setIsNearViewport(target: Element, isIntersecting: boolean) {
  act(() => {
    FakeIntersectionObserver.observers.forEach((observer) => {
      if (observer.targets.has(target)) {
        observer.callback(
          [{ isIntersecting, target } as IntersectionObserverEntry],
          observer as unknown as IntersectionObserver,
        );
      }
    });
  });
}

async function advanceTime(milliseconds: number) {
  await act(() => vi.advanceTimersByTimeAsync(milliseconds));
}

const REVISION = 'revision-1';
const NEW_REVISION = 'revision-2';

const PAIRS: Array<ListEntryPair> = [
  { feedGuid: 'feed-a', itemGuid: 'item-a' },
  { feedGuid: 'feed-b', itemGuid: 'item-b' },
  { feedGuid: 'feed-c' },
];

function createEpisodeAnswer(title: string): ListEntryAnswer {
  return {
    episode: {
      feedMediumKind: 'standard',
      feedTitle: 'Example Show',
      feedUrl: 'https://example.com/feed.xml',
      identity: title,
      title,
    },
    state: 'episode',
  };
}

const EPISODE_A = createEpisodeAnswer('Episode A');
const EPISODE_C = createEpisodeAnswer('Episode C');
const RETRY: ListEntryAnswer = { state: 'retry' };
const UNAVAILABLE: ListEntryAnswer = { state: 'unavailable' };

function renderListEntryPage({
  pairs = PAIRS,
  revision = REVISION,
}: { pairs?: Array<ListEntryPair>; revision?: string } = {}) {
  const queryClient = new QueryClient();
  const blockRef = { current: document.createElement('div') };
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const rendered = renderHook(
    (props: { pairs: Array<ListEntryPair>; revision: string }) =>
      useListEntryPage({ blockRef, offset: 0, ...props }),
    { initialProps: { pairs, revision }, wrapper },
  );

  return { ...rendered, block: blockRef.current, queryClient };
}

/** Renders the hook, and keeps its block near the viewport for 300 ms. */
async function renderAnsweredListEntryPage() {
  const rendered = renderListEntryPage();

  setIsNearViewport(rendered.block, true);
  await advanceTime(300);

  return rendered;
}

describe('useListEntryPage', () => {
  beforeEach(() => {
    // TanStack Query tells React about an answer in a timeout of 0 ms. A fake
    // timer that starts in a tick runs 1 ms later, so the answer would show
    // late.
    notifyManager.setScheduler(queueMicrotask);
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    });
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
  });

  afterEach(() => {
    notifyManager.setScheduler(defaultScheduler);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.mocked(fetchListEntries).mockReset();
    FakeIntersectionObserver.observers.clear();
  });

  describe('near the viewport', () => {
    it('should send no request while the block is not near the viewport', async () => {
      const { result } = renderListEntryPage();

      await advanceTime(10_000);

      expect(fetchListEntries).not.toHaveBeenCalled();
      expect(result.current.isPending).toBe(true);
    });

    it('should send no request when the block leaves the viewport within 300 ms', async () => {
      const { block } = renderListEntryPage();

      setIsNearViewport(block, true);
      await advanceTime(299);
      setIsNearViewport(block, false);
      await advanceTime(10_000);

      expect(fetchListEntries).not.toHaveBeenCalled();
    });

    it('should ask for the pairs of the page after the block stays near the viewport for 300 ms', async () => {
      vi.mocked(fetchListEntries).mockResolvedValue([
        EPISODE_A,
        UNAVAILABLE,
        EPISODE_C,
      ]);

      const { block, result } = renderListEntryPage();

      setIsNearViewport(block, true);
      await advanceTime(299);

      expect(fetchListEntries).not.toHaveBeenCalled();

      await advanceTime(1);

      expect(fetchListEntries).toHaveBeenCalledOnce();
      expect(fetchListEntries).toHaveBeenCalledWith(
        PAIRS,
        expect.any(AbortSignal),
      );
      expect(result.current.data).toEqual([EPISODE_A, UNAVAILABLE, EPISODE_C]);
    });

    it('should keep the page on after the block leaves the viewport', async () => {
      vi.mocked(fetchListEntries)
        .mockResolvedValueOnce([EPISODE_A, RETRY, EPISODE_C])
        .mockResolvedValueOnce([UNAVAILABLE]);

      const { block, result } = await renderAnsweredListEntryPage();

      setIsNearViewport(block, false);
      await advanceTime(5000);

      expect(fetchListEntries).toHaveBeenCalledTimes(2);
      expect(result.current.data).toEqual([EPISODE_A, UNAVAILABLE, EPISODE_C]);
    });
  });

  describe('unmount', () => {
    it('should abort the request of the page when the block unmounts', async () => {
      const pendingAnswers = Promise.withResolvers<Array<ListEntryAnswer>>();

      vi.mocked(fetchListEntries).mockReturnValue(pendingAnswers.promise);

      const { unmount } = await renderAnsweredListEntryPage();
      const [, signal] = vi.mocked(fetchListEntries).mock.calls[0] ?? [];

      expect(signal?.aborted).toBe(false);

      unmount();

      expect(signal?.aborted).toBe(true);
    });
  });

  describe('retry entries', () => {
    it('should ask again for only the retry pairs after 5 seconds, and merge the answers by position', async () => {
      vi.mocked(fetchListEntries)
        .mockResolvedValueOnce([EPISODE_A, RETRY, RETRY])
        .mockResolvedValueOnce([UNAVAILABLE, RETRY]);

      const { result } = await renderAnsweredListEntryPage();

      await advanceTime(4999);

      expect(fetchListEntries).toHaveBeenCalledOnce();

      await advanceTime(1);

      expect(fetchListEntries).toHaveBeenCalledTimes(2);
      expect(fetchListEntries).toHaveBeenLastCalledWith(
        [PAIRS[1], PAIRS[2]],
        expect.any(AbortSignal),
      );
      expect(result.current.data).toEqual([EPISODE_A, UNAVAILABLE, RETRY]);
    });

    it('should ask again 15 seconds after the second answer, and then stop', async () => {
      vi.mocked(fetchListEntries)
        .mockResolvedValueOnce([EPISODE_A, RETRY, RETRY])
        .mockResolvedValueOnce([UNAVAILABLE, RETRY])
        .mockResolvedValue([RETRY]);

      const { result } = await renderAnsweredListEntryPage();

      await advanceTime(5000);
      await advanceTime(14_999);

      expect(fetchListEntries).toHaveBeenCalledTimes(2);

      await advanceTime(1);

      expect(fetchListEntries).toHaveBeenCalledTimes(3);
      expect(fetchListEntries).toHaveBeenLastCalledWith(
        [PAIRS[2]],
        expect.any(AbortSignal),
      );

      await advanceTime(600_000);

      expect(fetchListEntries).toHaveBeenCalledTimes(3);
      expect(result.current.data).toEqual([EPISODE_A, UNAVAILABLE, RETRY]);
    });

    it('should not ask again by itself when no entry is retry', async () => {
      vi.mocked(fetchListEntries).mockResolvedValue([
        EPISODE_A,
        UNAVAILABLE,
        EPISODE_C,
      ]);

      await renderAnsweredListEntryPage();
      await advanceTime(600_000);

      expect(fetchListEntries).toHaveBeenCalledOnce();
    });

    it('should send one request at a refetch, with only the retry pairs', async () => {
      vi.mocked(fetchListEntries)
        .mockResolvedValueOnce([EPISODE_A, RETRY, EPISODE_C])
        .mockResolvedValueOnce([UNAVAILABLE]);

      const { result } = await renderAnsweredListEntryPage();

      expect(result.current.data).toEqual([EPISODE_A, RETRY, EPISODE_C]);

      await act(() => result.current.refetch());

      expect(fetchListEntries).toHaveBeenCalledTimes(2);
      expect(fetchListEntries).toHaveBeenLastCalledWith(
        [PAIRS[1]],
        expect.any(AbortSignal),
      );
      expect(result.current.data).toEqual([EPISODE_A, UNAVAILABLE, EPISODE_C]);
    });
  });

  describe('failed requests', () => {
    it('should send no second request at once when the request fails', async () => {
      vi.mocked(fetchListEntries).mockRejectedValue(new Error('Failed'));

      const { result } = await renderAnsweredListEntryPage();

      await advanceTime(4999);

      expect(fetchListEntries).toHaveBeenCalledOnce();
      expect(result.current.isError).toBe(true);
      expect(result.current.data).toBeUndefined();
    });

    it('should ask again for each pair after 5 seconds and 15 more seconds, and then stop', async () => {
      vi.mocked(fetchListEntries).mockRejectedValue(new Error('Failed'));

      await renderAnsweredListEntryPage();
      await advanceTime(5000);

      expect(fetchListEntries).toHaveBeenCalledTimes(2);
      expect(fetchListEntries).toHaveBeenLastCalledWith(
        PAIRS,
        expect.any(AbortSignal),
      );

      await advanceTime(15_000);

      expect(fetchListEntries).toHaveBeenCalledTimes(3);

      await advanceTime(600_000);

      expect(fetchListEntries).toHaveBeenCalledTimes(3);
    });
  });

  describe('later events', () => {
    it('should send no request at a window focus after 60 seconds', async () => {
      vi.mocked(fetchListEntries).mockResolvedValue([
        EPISODE_A,
        UNAVAILABLE,
        EPISODE_C,
      ]);

      await renderAnsweredListEntryPage();
      await advanceTime(60_000);

      act(() => {
        window.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new Event('focus'));
      });
      await advanceTime(1000);

      expect(fetchListEntries).toHaveBeenCalledOnce();
    });

    it('should hold the answers under a key of the revision and the offset, and ask for a new revision', async () => {
      const newPairs: Array<ListEntryPair> = [{ feedGuid: 'feed-d' }];

      vi.mocked(fetchListEntries)
        .mockResolvedValueOnce([EPISODE_A, UNAVAILABLE, EPISODE_C])
        .mockResolvedValueOnce([UNAVAILABLE]);

      const { queryClient, rerender, result } =
        await renderAnsweredListEntryPage();

      rerender({ pairs: newPairs, revision: NEW_REVISION });
      await advanceTime(0);

      expect(fetchListEntries).toHaveBeenCalledTimes(2);
      expect(fetchListEntries).toHaveBeenLastCalledWith(
        newPairs,
        expect.any(AbortSignal),
      );
      expect(result.current.data).toEqual([UNAVAILABLE]);
      expect(queryClient.getQueryData(['listEntries', REVISION, 0])).toEqual([
        EPISODE_A,
        UNAVAILABLE,
        EPISODE_C,
      ]);
      expect(
        queryClient.getQueryData(['listEntries', NEW_REVISION, 0]),
      ).toEqual([UNAVAILABLE]);
    });
  });
});
