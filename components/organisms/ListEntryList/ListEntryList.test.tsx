import {
  defaultScheduler,
  notifyManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { ComponentProps } from 'react';
import { commands } from 'vitest/browser';

import { fetchListEntries } from 'rest/fetchListEntries';
import type {
  ListEntryAnswer,
  ListEntryEpisode,
  ListEntryPair,
} from 'types/ListEntry';

import { ListEntryList } from './ListEntryList';

vi.mock('rest/fetchListEntries', () => ({ fetchListEntries: vi.fn() }));

// The CI runner and a local Mac can use different locales and time zones. The
// mock pins both, so the date text is the same on each machine.
vi.mock('utils/date', async (importOriginal) => ({
  ...(await importOriginal<typeof import('utils/date')>()),
  longDateTimeFormat: new Intl.DateTimeFormat('en-US', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'UTC',
  }),
}));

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

/**
 * The blocks that wait to come near the viewport, in document order. A
 * `next/link` link also has an observer, for its prefetch.
 */
function getWaitingBlocks() {
  return Array.from(FakeIntersectionObserver.observers)
    .flatMap((observer) => Array.from(observer.targets))
    .filter((target) => !(target instanceof HTMLAnchorElement));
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

/** Keeps the block near the viewport for 300 ms, so that its page asks. */
async function answerBlock(block: Element) {
  setIsNearViewport(block, true);
  await advanceTime(300);
}

function solidImage(color: string) {
  return `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="${color}"/></svg>`,
  )}`;
}

const REVISION = 'revision-1';
const NEW_REVISION = 'revision-2';
const RETRY_TEXT = "Couldn't load this one. Press to try again.";
const UNAVAILABLE_TEXT = 'Unavailable';

function createPairs(count: number, prefix = 'entry'): Array<ListEntryPair> {
  return Array.from({ length: count }, (_, index) => ({
    feedGuid: `${prefix}-feed-${index}`,
    itemGuid: `${prefix}-item-${index}`,
  }));
}

function createEpisodeAnswer(
  episode: Partial<ListEntryEpisode> &
    Pick<ListEntryEpisode, 'datePublished' | 'duration' | 'identity' | 'title'>,
): ListEntryAnswer {
  return {
    episode: {
      episodeType: 'full',
      explicit: false,
      feedAuthor: 'Example Author',
      feedImage: solidImage('#3b82f6'),
      feedMediumKind: 'standard',
      feedTitle: 'Example Show',
      feedUrl: 'https://example.com/feed.xml',
      ...episode,
    },
    state: 'episode',
  };
}

const EPISODE_1 = createEpisodeAnswer({
  datePublished: Date.parse('2026-10-10T12:00:00.000Z') / 1000,
  duration: 3600,
  identity: 'episode-1',
  title: 'Episode 1',
});
const SONG_2 = createEpisodeAnswer({
  datePublished: Date.parse('2026-10-03T12:00:00.000Z') / 1000,
  duration: 240,
  explicit: true,
  feedAuthor: 'The Tidewater Band',
  feedImage: solidImage('#22c55e'),
  feedMediumKind: 'music',
  feedTitle: 'Low Tide Songs',
  feedUrl: 'https://example.com/album.xml',
  identity: 'song-2',
  image: solidImage('#a855f7'),
  title: 'Song 2',
});
const EPISODE_3 = createEpisodeAnswer({
  datePublished: Date.parse('2026-09-26T12:00:00.000Z') / 1000,
  duration: 1800,
  identity: 'episode-3',
  title: 'Episode 3',
});
const SHOW: ListEntryAnswer = {
  show: {
    author: 'Show Author',
    image: solidImage('#f97316'),
    mediumKind: 'standard',
    title: 'Example Show 2',
    url: 'https://example.com/show.xml',
  },
  state: 'show',
};
const RETRY: ListEntryAnswer = { state: 'retry' };
const UNAVAILABLE: ListEntryAnswer = { state: 'unavailable' };

function renderListEntryList(
  props: Partial<ComponentProps<typeof ListEntryList>> = {},
) {
  const queryClient = new QueryClient();
  const renderList = (
    listProps: Partial<ComponentProps<typeof ListEntryList>>,
  ) => (
    <QueryClientProvider client={queryClient}>
      <ListEntryList
        isMusicList={false}
        pairs={createPairs(5)}
        revision={REVISION}
        {...listProps}
      />
    </QueryClientProvider>
  );
  const rendered = render(renderList(props));

  return {
    ...rendered,
    blocks: getWaitingBlocks(),
    rerenderList: (
      listProps: Partial<ComponentProps<typeof ListEntryList>>,
    ) => {
      rendered.rerender(renderList(listProps));
    },
  };
}

async function waitForImages(container: Element) {
  await waitFor(() => {
    container.querySelectorAll('img').forEach((image) => {
      expect(image.complete).toBe(true);
    });
  });
}

/**
 * Renders a list of 26 pairs in a frame of six rows. The first page ends with
 * an episode, a track, a show, an unavailable entry, and a retry entry. The
 * second page has no answer, so its one row is a placeholder. The frame shows
 * the end of the list, so one image holds a row of each state.
 */
async function renderStates() {
  const queryClient = new QueryClient();
  const firstPageAnswers = [
    ...Array.from({ length: 20 }, () => UNAVAILABLE),
    EPISODE_1,
    SONG_2,
    SHOW,
    UNAVAILABLE,
    RETRY,
  ];

  // The blocks never come near the viewport in this test. Thus, the first
  // page shows the answers from the cache, and the second page sends nothing.
  queryClient.setQueryData(['listEntries', REVISION, 0], firstPageAnswers);

  // The frame holds six rows of 100 px, five gaps of 16 px, and its padding.
  const { container } = render(
    <QueryClientProvider client={queryClient}>
      <div className="h-[728px] overflow-hidden p-6">
        <ListEntryList
          isMusicList={false}
          pairs={createPairs(26)}
          revision={REVISION}
        />
      </div>
    </QueryClientProvider>,
  );
  const frame = container.firstElementChild;

  if (frame === null) {
    throw new Error('The frame did not render');
  }

  await waitForImages(container);
  frame.scrollTop = frame.scrollHeight;

  const [firstBlock, secondBlock] = getWaitingBlocks();
  const rows = [
    ...Array.from(firstBlock.children).slice(-5),
    ...Array.from(secondBlock.children),
  ];

  return { frame, rows };
}

async function renderEmptyForScreenshot() {
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <div className="p-6">
        <ListEntryList isMusicList={false} pairs={[]} revision={REVISION} />
      </div>
    </QueryClientProvider>,
  );

  return container.firstElementChild;
}

describe('ListEntryList', () => {
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(fetchListEntries).mockReset();
    FakeIntersectionObserver.observers.clear();
  });

  describe('behavior', () => {
    beforeEach(() => {
      // TanStack Query tells React about an answer in a timeout of 0 ms. A
      // fake timer that starts in a tick runs 1 ms later, so the answer would
      // show late.
      notifyManager.setScheduler(queueMicrotask);
      vi.useFakeTimers({
        toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
      });
    });

    afterEach(() => {
      notifyManager.setScheduler(defaultScheduler);
      vi.useRealTimers();
    });

    it('should show three episode rows, a dimmed row at position 2 with no control, and a show row that links to the show page', async () => {
      vi.mocked(fetchListEntries).mockResolvedValue([
        EPISODE_1,
        UNAVAILABLE,
        EPISODE_3,
        SHOW,
        SONG_2,
      ]);

      const {
        blocks: [block],
      } = renderListEntryList();

      await answerBlock(block);

      expect(screen.getAllByRole('link')).toHaveLength(4);
      expect(screen.getByRole('link', { name: /Episode 1/ })).toHaveAttribute(
        'href',
        '/feeds/aHR0cHM6Ly9leGFtcGxlLmNvbS9mZWVkLnhtbA/episodes/ZXBpc29kZS0x',
      );
      expect(screen.getByRole('link', { name: /Episode 3/ })).toHaveAttribute(
        'href',
        '/feeds/aHR0cHM6Ly9leGFtcGxlLmNvbS9mZWVkLnhtbA/episodes/ZXBpc29kZS0z',
      );
      expect(screen.getByRole('link', { name: /Song 2/ })).toHaveAttribute(
        'href',
        '/feeds/aHR0cHM6Ly9leGFtcGxlLmNvbS9hbGJ1bS54bWw/episodes/c29uZy0y',
      );
      expect(
        screen.getByRole('link', { name: 'Example Show 2' }),
      ).toHaveAttribute(
        'href',
        '/feeds/aHR0cHM6Ly9leGFtcGxlLmNvbS9zaG93LnhtbA',
      );

      const unavailableRow = block.children[1] as HTMLElement;

      expect(unavailableRow).toHaveTextContent(/^Unavailable$/);
      expect(unavailableRow).toHaveStyle({ opacity: '0.5' });
      expect(within(unavailableRow).queryByRole('link')).toBeNull();
      expect(within(unavailableRow).queryByRole('button')).toBeNull();
    });

    it('should show one placeholder row for each pair, hidden from a screen reader, in a busy block until the page answers', async () => {
      vi.mocked(fetchListEntries).mockResolvedValue([
        EPISODE_1,
        UNAVAILABLE,
        EPISODE_3,
        SHOW,
        SONG_2,
      ]);

      const {
        blocks: [block],
      } = renderListEntryList();

      expect(block).toHaveAttribute('aria-busy', 'true');
      expect(block.children).toHaveLength(5);
      Array.from(block.children).forEach((row) => {
        expect(row).toHaveAttribute('aria-hidden', 'true');
      });
      expect(screen.queryAllByRole('link')).toHaveLength(0);
      expect(screen.queryAllByRole('button')).toHaveLength(0);

      await answerBlock(block);

      expect(block).not.toHaveAttribute('aria-busy', 'true');
      expect(block.children).toHaveLength(5);
      Array.from(block.children).forEach((row) => {
        expect(row).not.toHaveAttribute('aria-hidden');
      });
    });

    it('should send no request for a block below the viewport, and one request 300 ms after a scroll to it', async () => {
      const pairs = createPairs(30);

      vi.mocked(fetchListEntries)
        .mockResolvedValueOnce(Array.from({ length: 25 }, () => UNAVAILABLE))
        .mockResolvedValueOnce(Array.from({ length: 5 }, () => UNAVAILABLE));

      const {
        blocks: [firstBlock, secondBlock],
      } = renderListEntryList({ pairs });

      expect(firstBlock.children).toHaveLength(25);
      expect(secondBlock.children).toHaveLength(5);

      await answerBlock(firstBlock);
      await advanceTime(10_000);

      expect(fetchListEntries).toHaveBeenCalledOnce();
      expect(fetchListEntries).toHaveBeenCalledWith(pairs.slice(0, 25));

      setIsNearViewport(secondBlock, true);
      await advanceTime(299);

      expect(fetchListEntries).toHaveBeenCalledOnce();

      await advanceTime(1);

      expect(fetchListEntries).toHaveBeenCalledTimes(2);
      expect(fetchListEntries).toHaveBeenLastCalledWith(pairs.slice(25));
      expect(screen.getAllByText(UNAVAILABLE_TEXT)).toHaveLength(30);
    });

    it('should show the author and the title of the source show under the title of an episode entry', async () => {
      vi.mocked(fetchListEntries).mockResolvedValue([SONG_2]);

      const {
        blocks: [block],
      } = renderListEntryList({ pairs: createPairs(1) });

      await answerBlock(block);

      expect(
        screen.getByText('The Tidewater Band · Low Tide Songs'),
      ).toBeVisible();
    });

    describe('track rows', () => {
      it('should show the date and the progress of an entry of a podcastL list, and none for an entry whose source show is music', async () => {
        vi.mocked(fetchListEntries).mockResolvedValue([EPISODE_1, SONG_2]);

        const {
          blocks: [block],
        } = renderListEntryList({ pairs: createPairs(2) });

        await answerBlock(block);

        expect(screen.getByText('October 10, 2026 at 12:00 PM')).toBeVisible();
        expect(screen.getByText('01:00:00')).toBeVisible();
        expect(
          screen.queryByText('October 3, 2026 at 12:00 PM'),
        ).not.toBeInTheDocument();
        expect(screen.queryByText('00:04:00')).not.toBeInTheDocument();
      });

      it('should show no date and no progress for each entry of a musicL list', async () => {
        vi.mocked(fetchListEntries).mockResolvedValue([EPISODE_1, SONG_2]);

        const {
          blocks: [block],
        } = renderListEntryList({ isMusicList: true, pairs: createPairs(2) });

        await answerBlock(block);

        expect(screen.getByText('Episode 1')).toBeVisible();
        expect(
          screen.queryByText('October 10, 2026 at 12:00 PM'),
        ).not.toBeInTheDocument();
        expect(screen.queryByText('01:00:00')).not.toBeInTheDocument();
        expect(screen.queryByText('00:00:00')).not.toBeInTheDocument();
      });
    });

    describe('headings', () => {
      it('should show the heading "Songs" for a musicL list', () => {
        renderListEntryList({ isMusicList: true });

        expect(screen.getByRole('heading', { name: 'Songs' })).toBeVisible();
      });

      it('should show the heading "Episodes" for a podcastL list', () => {
        renderListEntryList();

        expect(screen.getByRole('heading', { name: 'Episodes' })).toBeVisible();
      });
    });

    describe('retry rows', () => {
      it('should show a retry row for a retry entry, and no unavailable row for it', async () => {
        vi.mocked(fetchListEntries).mockResolvedValue([RETRY, EPISODE_1]);

        const {
          blocks: [block],
        } = renderListEntryList({ pairs: createPairs(2) });

        await answerBlock(block);

        expect(screen.getByRole('button', { name: RETRY_TEXT })).toBeEnabled();
        expect(screen.queryByText(UNAVAILABLE_TEXT)).not.toBeInTheDocument();
      });

      it('should send one request with the retry pairs at a press on a retry row', async () => {
        const pairs = createPairs(3);

        vi.mocked(fetchListEntries)
          .mockResolvedValueOnce([EPISODE_1, RETRY, EPISODE_3])
          .mockResolvedValueOnce([SHOW]);

        const {
          blocks: [block],
        } = renderListEntryList({ pairs });

        await answerBlock(block);
        fireEvent.click(screen.getByRole('button', { name: RETRY_TEXT }));
        await advanceTime(0);

        expect(fetchListEntries).toHaveBeenCalledTimes(2);
        expect(fetchListEntries).toHaveBeenLastCalledWith([pairs[1]]);
        expect(
          screen.getByRole('link', { name: 'Example Show 2' }),
        ).toBeVisible();
        expect(screen.queryByRole('button')).not.toBeInTheDocument();
      });

      it('should disable each retry row of the page while its request runs, and send no request at a second press', async () => {
        let resolveRetryAnswers: (
          answers: Array<ListEntryAnswer>,
        ) => void = () => {};

        vi.mocked(fetchListEntries)
          .mockResolvedValueOnce([RETRY, RETRY, EPISODE_3])
          .mockImplementationOnce(
            () =>
              new Promise((resolve) => {
                resolveRetryAnswers = resolve;
              }),
          );

        const {
          blocks: [block],
        } = renderListEntryList({ pairs: createPairs(3) });

        await answerBlock(block);

        const [firstRetryRow, secondRetryRow] = screen.getAllByRole('button', {
          name: RETRY_TEXT,
        });

        // The second press comes before React shows the request.
        fireEvent.click(firstRetryRow);
        fireEvent.click(secondRetryRow);
        await advanceTime(0);

        expect(fetchListEntries).toHaveBeenCalledTimes(2);
        expect(firstRetryRow).toBeDisabled();
        expect(secondRetryRow).toBeDisabled();

        fireEvent.click(secondRetryRow);
        await advanceTime(0);

        expect(fetchListEntries).toHaveBeenCalledTimes(2);

        await act(async () => {
          resolveRetryAnswers([UNAVAILABLE, RETRY]);
        });

        expect(screen.getByText(UNAVAILABLE_TEXT)).toBeVisible();
        expect(screen.getByRole('button', { name: RETRY_TEXT })).toBeEnabled();
      });

      it('should show a retry row for each entry when the request of the page fails', async () => {
        vi.mocked(fetchListEntries).mockRejectedValue(new Error('Failed'));

        const {
          blocks: [block],
        } = renderListEntryList({ pairs: createPairs(3) });

        await answerBlock(block);

        expect(block).not.toHaveAttribute('aria-busy', 'true');
        expect(
          screen.getAllByRole('button', { name: RETRY_TEXT }),
        ).toHaveLength(3);
      });
    });

    describe('empty and unavailable lists', () => {
      it('should show the empty text for a list with zero pairs, and send no request', async () => {
        renderListEntryList({ pairs: [] });
        await advanceTime(10_000);

        expect(screen.getByText('This list has no entries yet.')).toBeVisible();
        expect(fetchListEntries).not.toHaveBeenCalled();
      });

      it('should show the rows of a list where each entry is unavailable', async () => {
        vi.mocked(fetchListEntries).mockResolvedValue([
          UNAVAILABLE,
          UNAVAILABLE,
          UNAVAILABLE,
        ]);

        const {
          blocks: [block],
        } = renderListEntryList({ pairs: createPairs(3) });

        await answerBlock(block);

        expect(screen.getAllByText(UNAVAILABLE_TEXT)).toHaveLength(3);
        expect(
          screen.queryByText('This list has no entries yet.'),
        ).not.toBeInTheDocument();
      });
    });

    it('should show the rows of the new list for a new revision', async () => {
      const newPairs = createPairs(2, 'new');

      vi.mocked(fetchListEntries)
        .mockResolvedValueOnce([EPISODE_1, UNAVAILABLE])
        .mockResolvedValueOnce([SHOW, EPISODE_3]);

      const {
        blocks: [block],
        rerenderList,
      } = renderListEntryList({ pairs: createPairs(2) });

      await answerBlock(block);

      expect(screen.getByText('Episode 1')).toBeVisible();

      rerenderList({ pairs: newPairs, revision: NEW_REVISION });

      const [newBlock] = getWaitingBlocks();

      expect(newBlock.children).toHaveLength(2);

      await answerBlock(newBlock);

      expect(fetchListEntries).toHaveBeenLastCalledWith(newPairs);
      expect(screen.queryByText('Episode 1')).not.toBeInTheDocument();
      expect(screen.queryByText(UNAVAILABLE_TEXT)).not.toBeInTheDocument();
      expect(
        screen.getByRole('link', { name: 'Example Show 2' }),
      ).toBeVisible();
      expect(screen.getByText('Episode 3')).toBeVisible();
    });

    it('should give the unavailable row no keyboard focus, and the retry row a button with a name', async () => {
      vi.mocked(fetchListEntries).mockResolvedValue([UNAVAILABLE, RETRY]);

      const {
        blocks: [block],
      } = renderListEntryList({ pairs: createPairs(2) });

      await answerBlock(block);

      const unavailableRow = block.children[0] as HTMLElement;

      unavailableRow.focus();

      expect(unavailableRow).toHaveTextContent(/^Unavailable$/);
      expect(unavailableRow).not.toHaveFocus();
      expect(unavailableRow).not.toHaveAttribute('tabindex');

      const retryRow = screen.getByRole('button', { name: RETRY_TEXT });

      retryRow.focus();

      expect(retryRow).toHaveFocus();
    });

    it('should add a custom className to the root', () => {
      const { container } = renderListEntryList({ className: 'custom-class' });

      expect(container.firstElementChild).toHaveClass('custom-class');
    });
  });

  describe('rows', () => {
    it('should give a row of each state the same height, and let the browser skip the layout of a row off screen', async () => {
      const { rows } = await renderStates();

      expect(rows).toHaveLength(6);
      rows.forEach((row) => {
        expect(row.getBoundingClientRect().height).toBe(100);
        expect(row).toHaveStyle({ contentVisibility: 'auto' });
      });
    });

    it('should render one row of each state', async () => {
      const { frame } = await renderStates();
      await expect(frame).toMatchScreenshot('listEntryList-states.png');
    });

    it('should render the empty state', async () => {
      const element = await renderEmptyForScreenshot();
      await expect(element).toMatchScreenshot('listEntryList-empty.png');
    });
  });

  describe('dark', () => {
    beforeAll(async () => {
      await commands.setColorScheme('dark');
    });

    afterAll(async () => {
      await commands.setColorScheme('light');
    });

    it('should render one row of each state', async () => {
      const { frame } = await renderStates();
      await expect(frame).toMatchScreenshot('listEntryList-states-dark.png');
    });

    it('should render the empty state', async () => {
      const element = await renderEmptyForScreenshot();
      await expect(element).toMatchScreenshot('listEntryList-empty-dark.png');
    });
  });
});
