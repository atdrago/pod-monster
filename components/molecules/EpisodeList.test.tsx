import { render, screen, waitFor } from '@testing-library/react';
import { commands } from 'vitest/browser';

import { EpisodeList } from './EpisodeList';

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

const FEED_URL = 'https://example.com/feed.xml';

function solidImage(color: string) {
  return `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="${color}"/></svg>`,
  )}`;
}

const EPISODES: Parameters<typeof EpisodeList>[0]['episodes'] = [
  {
    datePublished: Date.parse('2026-10-10T12:00:00.000Z') / 1000,
    duration: 3600,
    episodeType: 'full',
    explicit: false,
    feedImage: solidImage('#3b82f6'),
    feedUrl: FEED_URL,
    identity: 'episode-1',
    title: 'Episode 1',
  },
  {
    datePublished: Date.parse('2026-10-03T12:00:00.000Z') / 1000,
    duration: 5400,
    episodeType: 'full',
    explicit: false,
    feedImage: solidImage('#3b82f6'),
    feedUrl: FEED_URL,
    identity: 'episode-2',
    image: solidImage('#f97316'),
    title:
      'Episode 2: A very long title that overflows the row, with gjpqy descenders',
  },
  {
    datePublished: Date.parse('2026-09-26T12:00:00.000Z') / 1000,
    duration: 1800,
    episodeType: 'full',
    explicit: true,
    feedImage: solidImage('#3b82f6'),
    feedUrl: FEED_URL,
    identity: 'episode-3',
    title: 'Episode 3',
  },
];

const SONGS: Parameters<typeof EpisodeList>[0]['episodes'] = [
  {
    datePublished: Date.parse('2026-10-10T12:00:00.000Z') / 1000,
    duration: 240,
    episodeType: 'trailer',
    explicit: false,
    feedImage: solidImage('#22c55e'),
    feedUrl: FEED_URL,
    identity: 'song-1',
    title: 'Song 1',
  },
  {
    datePublished: Date.parse('2026-10-03T12:00:00.000Z') / 1000,
    duration: 300,
    episodeType: 'full',
    explicit: true,
    feedImage: solidImage('#22c55e'),
    feedUrl: FEED_URL,
    identity: 'song-2',
    image: solidImage('#a855f7'),
    title: 'Song 2',
  },
  {
    datePublished: Date.parse('2026-09-26T12:00:00.000Z') / 1000,
    duration: 180,
    episodeType: 'full',
    explicit: false,
    feedImage: solidImage('#22c55e'),
    feedUrl: FEED_URL,
    identity: 'song-3',
    title: 'Song 3',
  },
];

async function renderEpisodeList({
  episodes = EPISODES,
  mediumKind = 'standard',
}: Partial<Parameters<typeof EpisodeList>[0]> = {}) {
  const rendered = render(
    <EpisodeList episodes={episodes} mediumKind={mediumKind} />,
  );

  await waitFor(() => {
    rendered.container.querySelectorAll('img').forEach((image) => {
      expect(image.complete).toBe(true);
    });
  });

  return rendered;
}

describe('EpisodeList', () => {
  it('should render three episodes', async () => {
    const { container } = await renderEpisodeList();
    const element = container.firstElementChild;
    await expect(element).toMatchScreenshot('episodeList-default.png');
  });

  it('should not underline the links to the episodes', async () => {
    await renderEpisodeList();
    const links = screen.getAllByRole('link');

    expect(links).toHaveLength(EPISODES.length);
    links.forEach((link) => {
      expect(link).toHaveStyle({ textDecorationLine: 'none' });
    });
  });

  it('should show the heading "Episodes", the date, and the time left in a row of a standard show', async () => {
    await renderEpisodeList();

    expect(screen.getByRole('heading', { name: 'Episodes' })).toBeVisible();
    expect(screen.getByText('October 10, 2026 at 12:00 PM')).toBeVisible();
    expect(screen.getByText('01:00:00')).toBeVisible();
  });

  it('should hide a trailer of a standard show behind "Include trailers"', async () => {
    await renderEpisodeList({ episodes: SONGS });

    expect(screen.getByText('Include trailers')).toBeVisible();
    expect(screen.queryByText('Song 1')).not.toBeInTheDocument();
  });

  describe('album', () => {
    it('should show the heading "Songs" and no "Include trailers"', async () => {
      await renderEpisodeList({ episodes: SONGS, mediumKind: 'music' });

      expect(screen.getByRole('heading', { name: 'Songs' })).toBeVisible();
      expect(
        screen.queryByRole('heading', { name: 'Episodes' }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText('Include trailers')).not.toBeInTheDocument();
    });

    it('should show a song of the type trailer', async () => {
      await renderEpisodeList({ episodes: SONGS, mediumKind: 'music' });

      expect(screen.getByText('Song 1')).toBeVisible();
      expect(screen.getAllByRole('link')).toHaveLength(SONGS.length);
    });

    it('should show no date and no progress in a row', async () => {
      await renderEpisodeList({ episodes: SONGS, mediumKind: 'music' });

      expect(
        screen.queryByText('October 10, 2026 at 12:00 PM'),
      ).not.toBeInTheDocument();
      expect(screen.queryByText('00:00:00')).not.toBeInTheDocument();
      expect(screen.queryByText('00:04:00')).not.toBeInTheDocument();
    });

    it('should render three track rows', async () => {
      const { container } = await renderEpisodeList({
        episodes: SONGS,
        mediumKind: 'music',
      });
      const element = container.firstElementChild;
      await expect(element).toMatchScreenshot('episodeList-album.png');
    });
  });

  describe('dark', () => {
    beforeAll(async () => {
      await commands.setColorScheme('dark');
    });

    afterAll(async () => {
      await commands.setColorScheme('light');
    });

    it('should render three episodes', async () => {
      const { container } = await renderEpisodeList();
      const element = container.firstElementChild;
      await expect(element).toMatchScreenshot('episodeList-default-dark.png');
    });

    it('should render three track rows of an album', async () => {
      const { container } = await renderEpisodeList({
        episodes: SONGS,
        mediumKind: 'music',
      });
      const element = container.firstElementChild;
      await expect(element).toMatchScreenshot('episodeList-album-dark.png');
    });
  });
});
