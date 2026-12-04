import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { Profiler, type PropsWithChildren } from 'react';
import { commands } from 'vitest/browser';

import { MediaProvider, useMediaContext } from 'contexts/MediaContext';
import { SettingsProvider, useSettingsContext } from 'contexts/SettingsContext';
import type { PodcastEpisode } from 'types/PodcastFeed';
import { longDateTimeFormat } from 'utils/date';

import { EpisodeProgress } from './EpisodeProgress';

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));

const DATABASE_NAME = 'pod.monster';
const FEED_URL = 'https://example.com/members/feed.xml?token=Secret123';
const GUID = 'tag:example.com,2026:"episode-1"';
const EPISODE: Pick<
  PodcastEpisode,
  'datePublished' | 'duration' | 'feedUrl' | 'identity'
> = {
  datePublished: Date.parse('2026-10-10T12:00:00.000Z') / 1000,
  duration: 3600,
  feedUrl: FEED_URL,
  identity: GUID,
};

function deleteDatabase() {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE_NAME);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

async function renderEpisodeProgress(
  episode: Parameters<typeof EpisodeProgress>[0]['episode'] = EPISODE,
) {
  const rendered = renderHook(() => useSettingsContext(), {
    wrapper: ({ children }: PropsWithChildren) => (
      <SettingsProvider>
        {children}
        <EpisodeProgress episode={episode} />
      </SettingsProvider>
    ),
  });

  await waitFor(() =>
    expect(rendered.result.current.isDoneHydratingFromIdb).toBe(true),
  );

  return rendered;
}

/**
 * Renders the progress with the player. Each render of the progress adds one
 * phase to `renderPhases`.
 */
async function renderEpisodeProgressWithPlayer(renderPhases: Array<string>) {
  const rendered = renderHook(
    () => ({ media: useMediaContext(), settings: useSettingsContext() }),
    {
      wrapper: ({ children }: PropsWithChildren) => (
        <QueryClientProvider client={new QueryClient()}>
          <SettingsProvider>
            <MediaProvider>
              {children}
              <Profiler
                id="progress"
                onRender={(_, phase) => {
                  renderPhases.push(phase);
                }}
              >
                <EpisodeProgress episode={EPISODE} />
              </Profiler>
            </MediaProvider>
          </SettingsProvider>
        </QueryClientProvider>
      ),
    },
  );

  await waitFor(() =>
    expect(rendered.result.current.settings.isDoneHydratingFromIdb).toBe(true),
  );

  return rendered;
}

// The date shows a local time. A publish time at local noon gives the same
// image in each time zone.
const LOCAL_NOON_EPISODE = {
  ...EPISODE,
  datePublished: new Date(2026, 9, 10, 12).getTime() / 1000,
};

function renderEpisodeProgressForScreenshot() {
  const { container } = render(
    <SettingsProvider>
      <EpisodeProgress episode={LOCAL_NOON_EPISODE} />
    </SettingsProvider>,
  );

  return container.firstElementChild;
}

describe('EpisodeProgress', () => {
  beforeEach(async () => {
    await deleteDatabase();
  });

  it('should render the date and the length of an episode with no saved position', async () => {
    await renderEpisodeProgress();

    expect(
      screen.getByText(
        longDateTimeFormat.format(new Date('2026-10-10T12:00:00.000Z')),
      ),
    ).toBeVisible();
    expect(screen.getByText('00:00:00')).toBeVisible();
    expect(screen.getByText('01:00:00')).toBeVisible();
  });

  it('should read back the position that the context saves for the same feed URL and guid', async () => {
    const { result } = await renderEpisodeProgress();

    await act(() =>
      result.current.setEpisodeSettingsItem(
        { episodeIdentity: GUID, feedUrl: FEED_URL },
        { currentTime: 600, duration: 3600 },
      ),
    );

    expect(screen.getByText('00:10:00')).toBeVisible();
    expect(screen.getByText('00:50:00')).toBeVisible();
  });

  it('should not read the position of another guid or another feed URL', async () => {
    const { result } = await renderEpisodeProgress();

    await act(() =>
      result.current.setEpisodeSettingsItem(
        { episodeIdentity: 'episode-2', feedUrl: FEED_URL },
        { currentTime: 600, duration: 3600 },
      ),
    );
    await act(() =>
      result.current.setEpisodeSettingsItem(
        { episodeIdentity: GUID, feedUrl: 'https://example.com/other.xml' },
        { currentTime: 600, duration: 3600 },
      ),
    );

    expect(screen.getByText('00:00:00')).toBeVisible();
    expect(screen.queryByText('00:10:00')).toBeNull();
  });

  it('should render no date for an episode with no publish date', async () => {
    await renderEpisodeProgress({ ...EPISODE, datePublished: undefined });

    expect(screen.queryByText(/2026/)).toBeNull();
    expect(screen.getByText('01:00:00')).toBeVisible();
  });

  it('should highlight the bar of the episode in the player', async () => {
    const { result } = await renderEpisodeProgressWithPlayer([]);

    expect(document.querySelector('.bg-foreground')).toBeNull();

    act(() => {
      result.current.media.setFeedUrl(FEED_URL);
      result.current.media.setEpisodeIdentity(GUID);
    });

    expect(document.querySelector('.bg-foreground')).toBeInTheDocument();
  });

  it('should not render at a change of the position of the player', async () => {
    const renderPhases: Array<string> = [];
    const { result } = await renderEpisodeProgressWithPlayer(renderPhases);

    act(() => {
      result.current.media.setFeedUrl(FEED_URL);
      result.current.media.setEpisodeIdentity(GUID);
    });
    renderPhases.length = 0;

    act(() => {
      result.current.media.setMediaPlayerCurrentTime(42);
    });

    expect(result.current.media.mediaPlayerCurrentTime).toBe(42);
    expect(renderPhases).toEqual([]);
  });

  it('should render the date, an empty bar, and the length', async () => {
    const element = renderEpisodeProgressForScreenshot();
    await expect(element).toMatchScreenshot('episodeProgress-default.png');
  });

  describe('dark', () => {
    beforeAll(async () => {
      await commands.setColorScheme('dark');
    });

    afterAll(async () => {
      await commands.setColorScheme('light');
    });

    it('should render the date, an empty bar, and the length', async () => {
      const element = renderEpisodeProgressForScreenshot();
      await expect(element).toMatchScreenshot(
        'episodeProgress-default-dark.png',
      );
    });
  });
});
