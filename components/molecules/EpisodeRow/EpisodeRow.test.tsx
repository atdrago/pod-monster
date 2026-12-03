import { render, screen, waitFor } from '@testing-library/react';
import { commands } from 'vitest/browser';

import { EpisodeRow } from './EpisodeRow';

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
const SOURCE_LINE =
  'The Tidewater Band · Low Tide Songs: Live at the Harbor, the Deluxe Edition';

function solidImage(color: string) {
  return `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="${color}"/></svg>`,
  )}`;
}

const EPISODE: Parameters<typeof EpisodeRow>[0]['episode'] = {
  datePublished: Date.parse('2026-10-10T12:00:00.000Z') / 1000,
  duration: 3600,
  episodeType: 'full',
  explicit: false,
  feedImage: solidImage('#3b82f6'),
  feedUrl: FEED_URL,
  identity: 'episode-1',
  title: 'Episode 1',
};

const SONG: Parameters<typeof EpisodeRow>[0]['episode'] = {
  datePublished: Date.parse('2026-10-03T12:00:00.000Z') / 1000,
  duration: 240,
  episodeType: 'full',
  explicit: true,
  feedImage: solidImage('#22c55e'),
  feedUrl: FEED_URL,
  identity: 'song-2',
  image: solidImage('#a855f7'),
  title: 'Song 2',
};

async function renderEpisodeRow(
  props: Partial<Parameters<typeof EpisodeRow>[0]> = {},
) {
  const rendered = render(
    <EpisodeRow episode={EPISODE} isTrack={false} {...props} />,
  );

  await waitFor(() => {
    rendered.container.querySelectorAll('img').forEach((image) => {
      expect(image.complete).toBe(true);
    });
  });

  return rendered;
}

async function renderEpisodeRowForScreenshot(
  props: Partial<Parameters<typeof EpisodeRow>[0]> = {},
) {
  // The padding of the wrapper puts the shadow of the artwork inside the
  // screenshot.
  const { container } = render(
    <div className="p-6">
      <EpisodeRow episode={EPISODE} isTrack={false} {...props} />
    </div>,
  );

  await waitFor(() => {
    container.querySelectorAll('img').forEach((image) => {
      expect(image.complete).toBe(true);
    });
  });

  return container.firstElementChild;
}

describe('EpisodeRow', () => {
  it('should show the date and the progress in a standard row', async () => {
    await renderEpisodeRow();

    expect(screen.getByText('Episode 1')).toBeVisible();
    expect(screen.getByText('October 10, 2026 at 12:00 PM')).toBeVisible();
    expect(screen.getByText('00:00:00')).toBeVisible();
    expect(screen.getByText('01:00:00')).toBeVisible();
  });

  it('should show no date and no progress in a track row', async () => {
    await renderEpisodeRow({ episode: SONG, isTrack: true });

    expect(screen.getByText('Song 2')).toBeVisible();
    expect(
      screen.queryByText('October 3, 2026 at 12:00 PM'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('00:00:00')).not.toBeInTheDocument();
    expect(screen.queryByText('00:04:00')).not.toBeInTheDocument();
  });

  it('should show the source line under the title when given', async () => {
    await renderEpisodeRow({
      episode: SONG,
      isTrack: true,
      sourceLine: SOURCE_LINE,
    });

    const title = screen.getByText('Song 2');
    const sourceLine = screen.getByText(SOURCE_LINE);

    expect(sourceLine).toBeVisible();
    expect(sourceLine.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      title.getBoundingClientRect().bottom,
    );
  });

  it('should show only the title in a track row with no source line', async () => {
    await renderEpisodeRow({ episode: SONG, isTrack: true });

    expect(screen.getByRole('link')).toHaveTextContent(/^Song 2$/);
  });

  it('should link to the episode page', async () => {
    await renderEpisodeRow();

    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      '/feeds/aHR0cHM6Ly9leGFtcGxlLmNvbS9mZWVkLnhtbA/episodes/ZXBpc29kZS0x',
    );
  });

  it('should not underline the link', async () => {
    await renderEpisodeRow();

    expect(screen.getByRole('link')).toHaveStyle({
      textDecorationLine: 'none',
    });
  });

  it('should add a custom className to the root', async () => {
    const { container } = await renderEpisodeRow({ className: 'custom-class' });
    const link = screen.getByRole('link');

    expect(container.firstElementChild).toBe(link);
    expect(link).toHaveClass('custom-class');
  });

  it('should render a standard row', async () => {
    const element = await renderEpisodeRowForScreenshot();
    await expect(element).toMatchScreenshot('episodeRow-standard.png');
  });

  it('should render a track row with a source line', async () => {
    const element = await renderEpisodeRowForScreenshot({
      episode: SONG,
      isTrack: true,
      sourceLine: SOURCE_LINE,
    });
    await expect(element).toMatchScreenshot('episodeRow-track.png');
  });

  describe('dark', () => {
    beforeAll(async () => {
      await commands.setColorScheme('dark');
    });

    afterAll(async () => {
      await commands.setColorScheme('light');
    });

    it('should render a standard row', async () => {
      const element = await renderEpisodeRowForScreenshot();
      await expect(element).toMatchScreenshot('episodeRow-standard-dark.png');
    });

    it('should render a track row with a source line', async () => {
      const element = await renderEpisodeRowForScreenshot({
        episode: SONG,
        isTrack: true,
        sourceLine: SOURCE_LINE,
      });
      await expect(element).toMatchScreenshot('episodeRow-track-dark.png');
    });
  });
});
