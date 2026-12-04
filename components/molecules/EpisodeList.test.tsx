import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { use, useEffect } from 'react';
import { commands } from 'vitest/browser';

import { PagePlayButton } from 'components/organisms/PagePlayButton';
import { MediaProvider, useMediaContext } from 'contexts/MediaContext';
import { PagePlayContext } from 'contexts/PagePlayContext';
import { SettingsProvider, useSettingsContext } from 'contexts/SettingsContext';

import { EpisodeList } from './EpisodeList';

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));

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

const DATABASE_NAME = 'pod.monster';
const FEED_URL = 'https://example.com/feed.xml';
const ALBUM_TITLE = 'Low Tide Songs';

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
    feedMediumKind: 'standard',
    feedTitle: 'Example Show',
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
    feedMediumKind: 'standard',
    feedTitle: 'Example Show',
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
    feedMediumKind: 'standard',
    feedTitle: 'Example Show',
    feedUrl: FEED_URL,
    identity: 'episode-3',
    title: 'Episode 3',
  },
];

const SONGS: Parameters<typeof EpisodeList>[0]['episodes'] = [
  {
    datePublished: Date.parse('2026-10-10T12:00:00.000Z') / 1000,
    duration: 240,
    enclosureType: 'audio/mpeg',
    enclosureUrl: 'https://example.com/song-1.mp3',
    episodeType: 'trailer',
    explicit: false,
    feedAuthor: 'The Tidewater Band',
    feedImage: solidImage('#22c55e'),
    feedMediumKind: 'music',
    feedTitle: 'Low Tide Songs',
    feedUrl: FEED_URL,
    identity: 'song-1',
    title: 'Song 1',
  },
  {
    datePublished: Date.parse('2026-10-03T12:00:00.000Z') / 1000,
    duration: 300,
    enclosureType: 'audio/mpeg',
    enclosureUrl: 'https://example.com/song-2.mp3',
    episodeType: 'full',
    explicit: true,
    feedAuthor: 'The Tidewater Band',
    feedImage: solidImage('#22c55e'),
    feedMediumKind: 'music',
    feedTitle: 'Low Tide Songs',
    feedUrl: FEED_URL,
    identity: 'song-2',
    image: solidImage('#a855f7'),
    title: 'Song 2',
  },
  {
    datePublished: Date.parse('2026-09-26T12:00:00.000Z') / 1000,
    duration: 180,
    enclosureType: 'audio/mpeg',
    enclosureUrl: 'https://example.com/song-3.mp3',
    episodeType: 'full',
    explicit: false,
    feedAuthor: 'The Tidewater Band',
    feedImage: solidImage('#22c55e'),
    feedMediumKind: 'music',
    feedTitle: 'Low Tide Songs',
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

interface Player {
  media: ReturnType<typeof useMediaContext>;
  settings: ReturnType<typeof useSettingsContext>;
}

function PlayerProbe({ onChange }: { onChange: (player: Player) => void }) {
  const media = useMediaContext();
  const settings = useSettingsContext();

  useEffect(() => {
    onChange({ media, settings });
  });

  return null;
}

/** Deletes the saved player state, so an earlier test does not fill the player. */
function deleteDatabase() {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE_NAME);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

/** The media element of the player, with no source, so no file loads. */
function AudioElement() {
  const { audioRef } = useMediaContext();

  return <audio ref={audioRef} />;
}

/**
 * Calls the press handler of the Play button of the page. The control is
 * never disabled, so a press while the button is disabled reaches the guard
 * of the handler.
 */
function PagePlayProbe() {
  const control = use(PagePlayContext);

  if (control === undefined) {
    return null;
  }

  const { onPress } = control;

  return (
    <button onClick={onPress} type="button">
      Press the handler
    </button>
  );
}

async function renderAlbumWithPlayer() {
  let latestPlayer: Player | undefined;

  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <SettingsProvider>
        <MediaProvider>
          <EpisodeList
            episodes={SONGS}
            header={
              <>
                <PagePlayButton title={ALBUM_TITLE} />
                <PagePlayProbe />
              </>
            }
            mediumKind="music"
          />
          <AudioElement />
          <PlayerProbe
            onChange={(player) => {
              latestPlayer = player;
            }}
          />
        </MediaProvider>
      </SettingsProvider>
    </QueryClientProvider>,
  );

  const getPlayer = () => {
    if (latestPlayer === undefined) {
      throw new Error('The player did not render');
    }

    return latestPlayer;
  };

  await waitFor(() =>
    expect(getPlayer().settings.isDoneHydratingFromIdb).toBe(true),
  );

  return { getPlayer };
}

function getPagePlayButton(name: string) {
  return screen.getByRole('button', { name });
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

  it('should make each row of a standard show a link to the episode page, with no button, also for an episode with a file', async () => {
    await renderEpisodeList({
      episodes: EPISODES.map((episode) => ({
        ...episode,
        enclosureUrl: `https://example.com/${episode.identity}.mp3`,
      })),
    });

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Go to Episode' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Episode 1/ })).toHaveAttribute(
      'href',
      '/feeds/aHR0cHM6Ly9leGFtcGxlLmNvbS9mZWVkLnhtbA/episodes/ZXBpc29kZS0x',
    );
  });

  it('should hide a trailer of a standard show behind "Include trailers"', async () => {
    await renderEpisodeList({ episodes: SONGS });

    expect(screen.getByText('Include trailers')).toBeVisible();
    expect(screen.queryByText('Song 1')).not.toBeInTheDocument();
  });

  describe('album', () => {
    it('should show no heading and no "Include trailers"', async () => {
      await renderEpisodeList({ episodes: SONGS, mediumKind: 'music' });

      expect(
        screen.queryByRole('heading', { level: 4 }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText('Include trailers')).not.toBeInTheDocument();
    });

    it('should show a song of the type trailer', async () => {
      await renderEpisodeList({ episodes: SONGS, mediumKind: 'music' });

      expect(screen.getByText('Song 1')).toBeVisible();
      expect(
        screen.getByRole('button', {
          name: 'Song 1, The Tidewater Band, Low Tide Songs',
        }),
      ).toBeInTheDocument();
    });

    it('should make each song row a play row with the info link "Go to Song" to the page of the song', async () => {
      await renderEpisodeList({ episodes: SONGS, mediumKind: 'music' });

      const infoLinks = screen.getAllByRole('link', { name: 'Go to Song' });

      expect(
        screen.getAllByRole('button', {
          name: /, The Tidewater Band, Low Tide Songs$/,
        }),
      ).toHaveLength(SONGS.length);
      expect(infoLinks).toHaveLength(SONGS.length);
      expect(infoLinks[1]).toHaveAttribute(
        'href',
        '/feeds/aHR0cHM6Ly9leGFtcGxlLmNvbS9mZWVkLnhtbA/episodes/c29uZy0y',
      );
    });

    it('should start a song at a tap on its row, and keep the address', async () => {
      const play = vi
        .spyOn(HTMLMediaElement.prototype, 'play')
        .mockResolvedValue(undefined);
      const { getPlayer } = await renderAlbumWithPlayer();
      const address = window.location.href;

      await act(async () => {
        fireEvent.click(
          screen.getByRole('button', {
            name: 'Song 2, The Tidewater Band, Low Tide Songs',
          }),
        );
      });

      expect(getPlayer().media).toMatchObject({
        episodeIdentity: 'song-2',
        feedUrl: FEED_URL,
        isPaused: false,
        src: 'https://example.com/song-2.mp3',
      });
      expect(play).toHaveBeenCalledOnce();
      expect(window.location.href).toBe(address);

      play.mockRestore();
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

  describe('Play button of the page', () => {
    beforeEach(async () => {
      await deleteDatabase();
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('should start track 1 at 0:00 with an empty player, mark its row, and read "Pause"', async () => {
      const play = vi
        .spyOn(HTMLMediaElement.prototype, 'play')
        .mockResolvedValue(undefined);
      const { getPlayer } = await renderAlbumWithPlayer();

      await act(async () => {
        fireEvent.click(getPagePlayButton(`Play "${ALBUM_TITLE}"`));
      });

      expect(getPlayer().media).toMatchObject({
        currentTime: 0,
        episodeIdentity: 'song-1',
        isPaused: false,
        playOrder: { feedUrl: FEED_URL, kind: 'album' },
      });
      expect(play).toHaveBeenCalledOnce();
      expect(
        screen.getByRole('button', {
          name: 'Song 1, The Tidewater Band, Low Tide Songs, Playing',
        }),
      ).toBeInTheDocument();
      expect(getPagePlayButton(`Pause "${ALBUM_TITLE}"`)).toBeEnabled();
    });

    it('should pause track 3 while it plays, and continue track 3 at a second press, not track 1', async () => {
      const play = vi
        .spyOn(HTMLMediaElement.prototype, 'play')
        .mockResolvedValue(undefined);
      const { getPlayer } = await renderAlbumWithPlayer();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /^Song 3,/ }));
      });
      await act(async () => {
        fireEvent.click(getPagePlayButton(`Pause "${ALBUM_TITLE}"`));
      });

      expect(getPlayer().media).toMatchObject({
        episodeIdentity: 'song-3',
        isPaused: true,
      });

      await act(async () => {
        fireEvent.click(getPagePlayButton(`Play "${ALBUM_TITLE}"`));
      });

      expect(getPlayer().media).toMatchObject({
        episodeIdentity: 'song-3',
        isPaused: false,
        src: 'https://example.com/song-3.mp3',
      });
      expect(play).toHaveBeenCalledTimes(2);
      expect(getPagePlayButton(`Pause "${ALBUM_TITLE}"`)).toBeEnabled();
    });

    it('should be disabled, read "Loading", and start nothing at a press while a start is in flight', async () => {
      const play = vi
        .spyOn(HTMLMediaElement.prototype, 'play')
        .mockReturnValue(new Promise(() => {}));
      const { getPlayer } = await renderAlbumWithPlayer();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /^Song 2,/ }));
      });

      const loadingButton = getPagePlayButton('Loading');

      expect(loadingButton).toBeDisabled();

      await act(async () => {
        fireEvent.click(loadingButton);
        fireEvent.click(
          screen.getByRole('button', { name: 'Press the handler' }),
        );
      });

      expect(play).toHaveBeenCalledOnce();
      expect(getPlayer().media).toMatchObject({
        episodeIdentity: 'song-2',
        isStartInFlight: true,
      });
    });

    it('should give the header of a standard show no Play button', () => {
      render(
        <EpisodeList
          episodes={EPISODES}
          header={
            <>
              <h2>Example Show</h2>
              <PagePlayButton title="Example Show" />
            </>
          }
          mediumKind="standard"
        />,
      );

      expect(
        screen.getByRole('heading', { name: 'Example Show' }),
      ).toBeVisible();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });
  });

  describe('header and className', () => {
    it('should render the header before the rows', () => {
      render(
        <EpisodeList
          episodes={SONGS}
          header={<h2>Low Tide Songs</h2>}
          mediumKind="music"
        />,
      );

      const header = screen.getByRole('heading', { name: 'Low Tide Songs' });
      const firstRow = screen.getByRole('button', { name: /^Song 1,/ });

      expect(
        header.compareDocumentPosition(firstRow) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('should add a custom className to the root of the rows', () => {
      const { container } = render(
        <EpisodeList
          className="custom-class"
          episodes={EPISODES}
          mediumKind="standard"
        />,
      );

      expect(container.firstElementChild).toHaveClass('custom-class');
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
