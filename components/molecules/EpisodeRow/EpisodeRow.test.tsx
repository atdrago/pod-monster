import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { usePathname } from 'next/navigation';
import { Profiler, type ReactNode, useEffect } from 'react';
import { commands, userEvent } from 'vitest/browser';

import { MediaPlayer } from 'components/organisms/MediaPlayer';
import { MediaProvider, useMediaContext } from 'contexts/MediaContext';
import { SettingsProvider, useSettingsContext } from 'contexts/SettingsContext';

import { EpisodeRow } from './EpisodeRow';

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));

// `MediaPlayer` reads the path of the page.
vi.mock('next/navigation', () => ({
  usePathname: vi.fn(),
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

type RowEpisode = Parameters<typeof EpisodeRow>[0]['episode'];

const DATABASE_NAME = 'pod.monster';
const FEED_URL = 'https://example.com/feed.xml';
const SOURCE_LINE =
  'The Tidewater Band · Low Tide Songs: Live at the Harbor, the Deluxe Edition';

function solidImage(color: string) {
  return `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="${color}"/></svg>`,
  )}`;
}

const EPISODE: RowEpisode = {
  datePublished: Date.parse('2026-10-10T12:00:00.000Z') / 1000,
  duration: 3600,
  episodeType: 'full',
  explicit: false,
  feedAuthor: 'Example Author',
  feedImage: solidImage('#3b82f6'),
  feedMediumKind: 'standard',
  feedTitle: 'Example Show',
  feedUrl: FEED_URL,
  identity: 'episode-1',
  title: 'Episode 1',
};

const SONG: RowEpisode = {
  datePublished: Date.parse('2026-10-03T12:00:00.000Z') / 1000,
  duration: 240,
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
};

// The player in these tests has no source on its media element, so a test
// sends no request for these files.
const PLAYABLE_EPISODE: RowEpisode = {
  ...EPISODE,
  enclosureType: 'audio/mpeg',
  enclosureUrl: 'https://example.com/episode-1.mp3',
};

const PLAYABLE_SONG: RowEpisode = {
  ...SONG,
  enclosureType: 'audio/mpeg',
  enclosureUrl: 'https://example.com/song-2.mp3',
};

const OTHER_PLAYABLE_SONG: RowEpisode = {
  ...PLAYABLE_SONG,
  enclosureUrl: 'https://example.com/song-3.mp3',
  identity: 'song-3',
  image: solidImage('#f97316'),
  title: 'Song 3',
};

const SONG_NAME = 'Song 2, The Tidewater Band, Low Tide Songs';

function deleteDatabase() {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE_NAME);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

async function waitForImages(container: Element) {
  await waitFor(() => {
    container.querySelectorAll('img').forEach((image) => {
      expect(image.complete).toBe(true);
    });
  });
}

async function renderEpisodeRow(
  props: Partial<Parameters<typeof EpisodeRow>[0]> = {},
) {
  const rendered = render(
    <EpisodeRow episode={EPISODE} isTrack={false} {...props} />,
  );

  await waitForImages(rendered.container);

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

  await waitForImages(container);

  return container.firstElementChild;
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

/** The media element of the player, with no source. */
function AudioElement() {
  const { audioRef } = useMediaContext();

  return <audio ref={audioRef} />;
}

/**
 * Renders the rows with the player. The padded frame is the first child of
 * the container, so a screenshot holds the shadow of the artwork.
 */
async function renderWithPlayer(
  rows: ReactNode,
  { hasMediaPlayer = false }: { hasMediaPlayer?: boolean } = {},
) {
  let latestPlayer: Player | undefined;
  const rendered = render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <SettingsProvider>
        <MediaProvider>
          <div className="p-6">{rows}</div>
          {hasMediaPlayer ? <MediaPlayer /> : <AudioElement />}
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
  await waitForImages(rendered.container);

  return { ...rendered, getPlayer };
}

/**
 * A real `play()` loads the file of an element with `preload="none"`. The stub
 * sets `preload` to `auto`, which starts the load with no call of `load()`.
 */
function stubPlay() {
  return vi
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockImplementation(function (this: HTMLMediaElement) {
      this.preload = 'auto';

      return Promise.resolve();
    });
}

/** Each `play()` stays pending, so the start stays in flight. */
function stubPendingPlay() {
  return vi
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockImplementation(() => new Promise<void>(() => {}));
}

async function clickButton(button: HTMLElement) {
  await act(async () => {
    fireEvent.click(button);
  });
}

/**
 * Returns the URL of a silent 8-bit mono WAV file. The real player loads it
 * with no request to another host.
 */
function createSilentWavUrl(durationInSeconds: number) {
  const sampleRate = 8000;
  const dataSize = sampleRate * durationInSeconds;
  const view = new DataView(new ArrayBuffer(44 + dataSize));

  const writeText = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeText(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  writeText(36, 'data');
  view.setUint32(40, dataSize, true);

  return URL.createObjectURL(new Blob([view.buffer], { type: 'audio/wav' }));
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
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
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

  describe('play row', () => {
    beforeEach(async () => {
      await deleteDatabase();
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    describe('info link', () => {
      it('should give a track the info link "Go to Song" to the page of the song', async () => {
        await renderEpisodeRow({
          episode: PLAYABLE_SONG,
          isPlayRow: true,
          isTrack: true,
        });

        expect(
          screen.getByRole('link', { name: 'Go to Song' }),
        ).toHaveAttribute(
          'href',
          '/feeds/aHR0cHM6Ly9leGFtcGxlLmNvbS9mZWVkLnhtbA/episodes/c29uZy0y',
        );
        expect(
          screen.queryByRole('link', { name: 'Go to Episode' }),
        ).not.toBeInTheDocument();
      });

      it('should give each other play row the info link "Go to Episode"', async () => {
        await renderEpisodeRow({ episode: PLAYABLE_EPISODE, isPlayRow: true });

        expect(
          screen.getByRole('link', { name: 'Go to Episode' }),
        ).toHaveAttribute(
          'href',
          '/feeds/aHR0cHM6Ly9leGFtcGxlLmNvbS9mZWVkLnhtbA/episodes/ZXBpc29kZS0x',
        );
      });

      it('should give the info link a target of 44 px or more in each dimension', async () => {
        await renderEpisodeRow({
          episode: PLAYABLE_SONG,
          isPlayRow: true,
          isTrack: true,
        });

        const { height, width } = screen
          .getByRole('link', { name: 'Go to Song' })
          .getBoundingClientRect();

        expect(width).toBeGreaterThanOrEqual(44);
        expect(height).toBeGreaterThanOrEqual(44);
      });

      it('should put the info link beside the button, and not inside it', async () => {
        await renderEpisodeRow({
          episode: PLAYABLE_SONG,
          isPlayRow: true,
          isTrack: true,
        });

        const button = screen.getByRole('button', { name: SONG_NAME });
        const link = screen.getByRole('link', { name: 'Go to Song' });

        expect(button).not.toContainElement(link);
        expect(link).not.toContainElement(button);
        expect(link.getBoundingClientRect().left).toBeGreaterThanOrEqual(
          button.getBoundingClientRect().right,
        );
      });
    });

    it('should make a play row with no playable file a link to the episode page, with no button', async () => {
      await renderEpisodeRow({ episode: SONG, isPlayRow: true, isTrack: true });

      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      expect(screen.getByRole('link')).toHaveAttribute(
        'href',
        '/feeds/aHR0cHM6Ly9leGFtcGxlLmNvbS9mZWVkLnhtbA/episodes/c29uZy0y',
      );
      expect(
        screen.queryByRole('link', { name: 'Go to Song' }),
      ).not.toBeInTheDocument();
    });

    it('should name the button with the title, the artist, and the album', async () => {
      await renderEpisodeRow({
        episode: PLAYABLE_SONG,
        isPlayRow: true,
        isTrack: true,
        sourceLine: SOURCE_LINE,
      });

      expect(screen.getByRole('button', { name: SONG_NAME })).toBeEnabled();
    });

    it('should cover the artwork and the text with the button', async () => {
      const { container } = await renderEpisodeRow({
        episode: PLAYABLE_EPISODE,
        isPlayRow: true,
      });
      const button = screen.getByRole('button', {
        name: 'Episode 1, Example Author, Example Show',
      });
      const pointsOfRow = [
        container.querySelector('img'),
        screen.getByText('Episode 1'),
        screen.getByText('01:00:00'),
      ].map((element) => {
        const box = element?.getBoundingClientRect();

        if (box === undefined) {
          throw new Error('The row did not render');
        }

        return [box.left + box.width / 2, box.top + box.height / 2];
      });

      pointsOfRow.forEach(([x, y]) => {
        expect(document.elementFromPoint(x, y)).toBe(button);
      });
    });

    it('should add a custom className to the root', async () => {
      const { container } = await renderEpisodeRow({
        className: 'custom-class',
        episode: PLAYABLE_SONG,
        isPlayRow: true,
        isTrack: true,
      });

      expect(container.firstElementChild).toHaveClass('custom-class');
      expect(container.firstElementChild).toContainElement(
        screen.getByRole('button', { name: SONG_NAME }),
      );
    });

    describe('tap', () => {
      it('should start the episode of the row at a tap, and keep the address', async () => {
        const play = stubPlay();
        const { getPlayer } = await renderWithPlayer(
          <EpisodeRow
            episode={PLAYABLE_SONG}
            isPlayRow={true}
            isTrack={true}
          />,
        );
        const address = window.location.href;

        await clickButton(screen.getByRole('button', { name: SONG_NAME }));

        expect(getPlayer().media).toMatchObject({
          episodeIdentity: PLAYABLE_SONG.identity,
          feedUrl: PLAYABLE_SONG.feedUrl,
          isPaused: false,
          isStartInFlight: false,
          src: PLAYABLE_SONG.enclosureUrl,
        });
        expect(play).toHaveBeenCalledOnce();
        expect(window.location.href).toBe(address);
      });

      it('should start a podcast episode at its saved position, and a song at 0:00', async () => {
        stubPlay();

        const { getPlayer } = await renderWithPlayer(
          <>
            <EpisodeRow
              episode={PLAYABLE_EPISODE}
              isPlayRow={true}
              isTrack={false}
            />
            <EpisodeRow
              episode={PLAYABLE_SONG}
              isPlayRow={true}
              isTrack={true}
            />
          </>,
        );

        for (const episode of [PLAYABLE_EPISODE, PLAYABLE_SONG]) {
          await act(() =>
            getPlayer().settings.setEpisodeSettingsItem(
              { episodeIdentity: episode.identity, feedUrl: episode.feedUrl },
              { currentTime: 120, duration: 3600 },
            ),
          );
        }

        await clickButton(
          screen.getByRole('button', {
            name: 'Episode 1, Example Author, Example Show',
          }),
        );

        expect(getPlayer().media.currentTime).toBe(120);

        await clickButton(screen.getByRole('button', { name: SONG_NAME }));

        expect(getPlayer().media.episodeIdentity).toBe(PLAYABLE_SONG.identity);
        expect(getPlayer().media.currentTime).toBe(0);
      });

      it('should start a video episode in the large player, as the episode page does', async () => {
        stubPlay();

        const { getPlayer } = await renderWithPlayer(
          <EpisodeRow
            episode={{ ...PLAYABLE_EPISODE, enclosureType: 'video/mp4' }}
            isPlayRow={true}
            isTrack={false}
          />,
        );

        await clickButton(
          screen.getByRole('button', {
            name: 'Episode 1, Example Author, Example Show',
          }),
        );

        expect(getPlayer().media.size).toBe(2);
      });

      it('should pause the episode in the player at a tap on its row, and play it at a second tap, with no new load of the file', async () => {
        const play = stubPlay();
        const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause');
        const load = vi.spyOn(HTMLMediaElement.prototype, 'load');
        const { getPlayer } = await renderWithPlayer(
          <EpisodeRow
            episode={PLAYABLE_SONG}
            isPlayRow={true}
            isTrack={true}
          />,
        );

        await clickButton(screen.getByRole('button', { name: SONG_NAME }));
        await clickButton(
          screen.getByRole('button', { name: `${SONG_NAME}, Playing` }),
        );

        expect(getPlayer().media.isPaused).toBe(true);
        expect(pause).toHaveBeenCalledOnce();
        expect(screen.getByTestId('playRowMark-play')).toBeInTheDocument();

        await clickButton(
          screen.getByRole('button', { name: `${SONG_NAME}, Paused` }),
        );

        expect(getPlayer().media).toMatchObject({
          episodeIdentity: PLAYABLE_SONG.identity,
          isPaused: false,
          isStartInFlight: false,
          src: PLAYABLE_SONG.enclosureUrl,
        });
        expect(play).toHaveBeenCalledTimes(2);
        expect(load).not.toHaveBeenCalled();
        expect(screen.getByTestId('playRowMark-pause')).toBeInTheDocument();
      });

      it('should start nothing at a tap on another row while a start is in flight, and keep the button enabled', async () => {
        const play = stubPendingPlay();
        const { getPlayer } = await renderWithPlayer(
          <>
            <EpisodeRow
              episode={PLAYABLE_SONG}
              isPlayRow={true}
              isTrack={true}
            />
            <EpisodeRow
              episode={OTHER_PLAYABLE_SONG}
              isPlayRow={true}
              isTrack={true}
            />
          </>,
        );

        await clickButton(screen.getByRole('button', { name: SONG_NAME }));

        const otherButton = screen.getByRole('button', {
          name: 'Song 3, The Tidewater Band, Low Tide Songs',
        });

        otherButton.focus();
        await clickButton(otherButton);

        expect(getPlayer().media).toMatchObject({
          episodeIdentity: PLAYABLE_SONG.identity,
          isStartInFlight: true,
        });
        expect(play).toHaveBeenCalledOnce();
        expect(otherButton).toBeEnabled();
        expect(otherButton).toHaveFocus();
      });

      it('should do nothing at a tap on the row in the player while its start is in flight', async () => {
        const play = stubPendingPlay();
        const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause');
        const { getPlayer } = await renderWithPlayer(
          <EpisodeRow
            episode={PLAYABLE_SONG}
            isPlayRow={true}
            isTrack={true}
          />,
        );

        await clickButton(screen.getByRole('button', { name: SONG_NAME }));
        await clickButton(
          screen.getByRole('button', { name: `${SONG_NAME}, Loading` }),
        );

        expect(getPlayer().media.isPaused).toBe(false);
        expect(pause).not.toHaveBeenCalled();
        expect(play).toHaveBeenCalledOnce();
      });
    });

    describe('marks', () => {
      it('should show the pause mark and the state "Playing" on the row of the episode that plays, and no mark on another row', async () => {
        stubPlay();
        await renderWithPlayer(
          <>
            <EpisodeRow
              episode={PLAYABLE_SONG}
              isPlayRow={true}
              isTrack={true}
            />
            <EpisodeRow
              episode={OTHER_PLAYABLE_SONG}
              isPlayRow={true}
              isTrack={true}
            />
          </>,
        );

        expect(screen.queryByTestId(/^playRowMark-/)).not.toBeInTheDocument();

        await clickButton(screen.getByRole('button', { name: SONG_NAME }));

        expect(screen.getAllByTestId(/^playRowMark-/)).toEqual([
          screen.getByTestId('playRowMark-pause'),
        ]);
        expect(
          screen.getByRole('button', { name: `${SONG_NAME}, Playing` }),
        ).toBeInTheDocument();
        expect(
          screen.getByRole('button', {
            name: 'Song 3, The Tidewater Band, Low Tide Songs',
          }),
        ).toBeInTheDocument();
      });

      it('should show the play mark and the state "Paused" while the episode in the player is paused', async () => {
        stubPlay();
        await renderWithPlayer(
          <EpisodeRow
            episode={PLAYABLE_SONG}
            isPlayRow={true}
            isTrack={true}
          />,
        );

        await clickButton(screen.getByRole('button', { name: SONG_NAME }));
        await clickButton(
          screen.getByRole('button', { name: `${SONG_NAME}, Playing` }),
        );

        expect(screen.getAllByTestId(/^playRowMark-/)).toEqual([
          screen.getByTestId('playRowMark-play'),
        ]);
        expect(
          screen.getByRole('button', { name: `${SONG_NAME}, Paused` }),
        ).toBeInTheDocument();
      });

      it('should show the load mark and the state "Loading" while the start is in flight, and no mark on another row', async () => {
        stubPendingPlay();
        await renderWithPlayer(
          <>
            <EpisodeRow
              episode={PLAYABLE_SONG}
              isPlayRow={true}
              isTrack={true}
            />
            <EpisodeRow
              episode={OTHER_PLAYABLE_SONG}
              isPlayRow={true}
              isTrack={true}
            />
          </>,
        );

        await clickButton(screen.getByRole('button', { name: SONG_NAME }));

        expect(screen.getAllByTestId(/^playRowMark-/)).toEqual([
          screen.getByTestId('playRowMark-load'),
        ]);
        expect(
          screen.getByRole('button', { name: `${SONG_NAME}, Loading` }),
        ).toBeInTheDocument();
      });

      it('should hide the mark from a screen reader', async () => {
        stubPlay();
        await renderWithPlayer(
          <EpisodeRow
            episode={PLAYABLE_SONG}
            isPlayRow={true}
            isTrack={true}
          />,
        );

        await clickButton(screen.getByRole('button', { name: SONG_NAME }));

        expect(screen.getByTestId('playRowMark-pause')).toHaveAttribute(
          'aria-hidden',
          'true',
        );
      });
    });

    describe('keyboard', () => {
      it('should move the focus to the button and then to the info link with Tab', async () => {
        await renderEpisodeRow({
          episode: PLAYABLE_SONG,
          isPlayRow: true,
          isTrack: true,
        });

        await userEvent.tab();

        expect(screen.getByRole('button', { name: SONG_NAME })).toHaveFocus();

        await userEvent.tab();

        expect(screen.getByRole('link', { name: 'Go to Song' })).toHaveFocus();
      });

      it.each(['{Enter}', ' '])(
        'should play the episode of the row at a press of %j on the button',
        async (key) => {
          stubPlay();

          const { getPlayer } = await renderWithPlayer(
            <EpisodeRow
              episode={PLAYABLE_SONG}
              isPlayRow={true}
              isTrack={true}
            />,
          );

          await userEvent.tab();

          expect(screen.getByRole('button', { name: SONG_NAME })).toHaveFocus();

          await userEvent.keyboard(key);

          await waitFor(() =>
            expect(getPlayer().media).toMatchObject({
              episodeIdentity: PLAYABLE_SONG.identity,
              isPaused: false,
              isStartInFlight: false,
            }),
          );
        },
      );
    });

    it('should not render a row at a `timeupdate` event while sound plays', async () => {
      vi.mocked(usePathname).mockReturnValue('/');
      stubPlay();

      const rowRenderPhases: Array<string> = [];
      const episode: RowEpisode = {
        ...PLAYABLE_EPISODE,
        enclosureType: 'audio/wav',
        enclosureUrl: createSilentWavUrl(2),
      };
      const { getPlayer } = await renderWithPlayer(
        <Profiler
          id="row"
          onRender={(_, phase) => {
            rowRenderPhases.push(phase);
          }}
        >
          <EpisodeRow episode={episode} isPlayRow={true} isTrack={false} />
        </Profiler>,
        { hasMediaPlayer: true },
      );

      await clickButton(
        screen.getByRole('button', {
          name: 'Episode 1, Example Author, Example Show',
        }),
      );

      const audioElement = document.querySelector('audio');

      if (audioElement === null) {
        throw new Error('The player has no audio element');
      }

      await waitFor(() => {
        expect(audioElement.readyState).toBeGreaterThanOrEqual(
          HTMLMediaElement.HAVE_METADATA,
        );
        expect(screen.getByTestId('playRowMark-pause')).toBeInTheDocument();
      });
      // The start saves the position after a quiet time of 500 ms, and the
      // saved position shows in the row.
      await act(() => new Promise((resolve) => setTimeout(resolve, 700)));

      rowRenderPhases.length = 0;
      Object.defineProperty(audioElement, 'currentTime', {
        configurable: true,
        get: () => 1.25,
      });
      act(() => {
        audioElement.dispatchEvent(new Event('timeupdate'));
      });
      Reflect.deleteProperty(audioElement, 'currentTime');

      expect(getPlayer().media.mediaPlayerCurrentTime).toBe(1.25);
      expect(rowRenderPhases).toEqual([]);
    });

    describe('screenshots', () => {
      async function renderMarkForScreenshot(mark: 'load' | 'pause' | 'play') {
        if (mark === 'load') {
          stubPendingPlay();
        } else {
          stubPlay();
        }

        const { container } = await renderWithPlayer(
          <EpisodeRow
            episode={PLAYABLE_SONG}
            isPlayRow={true}
            isTrack={true}
            sourceLine={SOURCE_LINE}
          />,
        );

        await clickButton(screen.getByRole('button', { name: SONG_NAME }));

        if (mark === 'play') {
          await clickButton(
            screen.getByRole('button', { name: `${SONG_NAME}, Playing` }),
          );
        }

        expect(screen.getByTestId(`playRowMark-${mark}`)).toBeInTheDocument();

        return container.firstElementChild;
      }

      it('should render a play row', async () => {
        const element = await renderEpisodeRowForScreenshot({
          episode: PLAYABLE_SONG,
          isPlayRow: true,
          isTrack: true,
          sourceLine: SOURCE_LINE,
        });
        await expect(element).toMatchScreenshot('episodeRow-play.png');
      });

      it.each(['pause', 'play', 'load'] as const)(
        'should render the %s mark over the artwork',
        async (mark) => {
          const element = await renderMarkForScreenshot(mark);
          await expect(element).toMatchScreenshot(
            `episodeRow-play-mark-${mark}.png`,
          );
        },
      );

      describe('dark', () => {
        beforeAll(async () => {
          await commands.setColorScheme('dark');
        });

        afterAll(async () => {
          await commands.setColorScheme('light');
        });

        it('should render a play row', async () => {
          const element = await renderEpisodeRowForScreenshot({
            episode: PLAYABLE_SONG,
            isPlayRow: true,
            isTrack: true,
            sourceLine: SOURCE_LINE,
          });
          await expect(element).toMatchScreenshot('episodeRow-play-dark.png');
        });

        it.each(['pause', 'play', 'load'] as const)(
          'should render the %s mark over the artwork',
          async (mark) => {
            const element = await renderMarkForScreenshot(mark);
            await expect(element).toMatchScreenshot(
              `episodeRow-play-mark-${mark}-dark.png`,
            );
          },
        );
      });
    });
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
