import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { LazyMotion, domAnimation } from 'framer-motion';
import { type ComponentProps, useState } from 'react';
import { commands } from 'vitest/browser';

import { MediaProvider, useMediaContext } from 'contexts/MediaContext';
import { SettingsProvider } from 'contexts/SettingsContext';

import { Media } from './Media';

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));

const DATABASE_NAME = 'pod.monster';
const DURATION_IN_SECONDS = 3;
const TITLE = 'Example Show';

function deleteDatabase() {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE_NAME);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

/**
 * The time labels show "..." until the media has a duration. Thus, the source
 * is a silent 8-bit mono WAV file with a known duration.
 */
function createSilentWavDataUrl(durationInSeconds: number) {
  const sampleRate = 8000;
  const sampleCount = sampleRate * durationInSeconds;
  const bytes = new Uint8Array(44 + sampleCount);
  const view = new DataView(bytes.buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + sampleCount, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  writeAscii(36, 'data');
  view.setUint32(40, sampleCount, true);
  bytes.fill(128, 44);

  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join(
    '',
  );

  return `data:audio/wav;base64,${btoa(binary)}`;
}

const SRC = createSilentWavDataUrl(DURATION_IN_SECONDS);

type MediaWithContextRefsProps = Omit<
  ComponentProps<typeof Media>,
  'audioRef' | 'videoRef'
>;

function MediaWithContextRefs(props: MediaWithContextRefsProps) {
  const { audioRef, videoRef } = useMediaContext();

  return <Media audioRef={audioRef} videoRef={videoRef} {...props} />;
}

function MediaTree(props: Partial<MediaWithContextRefsProps>) {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <SettingsProvider>
      <QueryClientProvider client={queryClient}>
        <LazyMotion features={domAnimation}>
          <MediaProvider>
            <MediaWithContextRefs src={SRC} title={TITLE} {...props} />
          </MediaProvider>
        </LazyMotion>
      </QueryClientProvider>
    </SettingsProvider>
  );
}

/**
 * The element loads no file before Play. A real `play()` starts the load, and
 * `preload="auto"` starts it with no play.
 */
function startLoad(container: HTMLElement) {
  container.querySelector('audio')!.preload = 'auto';
}

async function renderMedia(props: Partial<MediaWithContextRefsProps> = {}) {
  const rendered = render(<MediaTree {...props} />);

  startLoad(rendered.container);
  await waitFor(() => expect(screen.queryAllByText('...')).toHaveLength(0));

  return rendered;
}

function waitForQuietTime() {
  return act(() => new Promise((resolve) => setTimeout(resolve, 200)));
}

// The title text sits in an inner span, so the title label is the heading.
function getTimeLabels() {
  return [
    screen.getByText('00:00:00'),
    screen.getByRole('heading', { name: TITLE }),
    screen.getByText('00:00:03'),
  ];
}

describe('Media', () => {
  beforeEach(async () => {
    await deleteDatabase();
  });

  describe('default', () => {
    it('should render the title and the time labels over the range', async () => {
      const { container } = await renderMedia();
      const element = container.querySelector('audio + div');

      expect(screen.getByText(TITLE)).toBeVisible();
      expect(screen.getByText('00:00:00')).toBeVisible();
      expect(screen.getByText('00:00:03')).toBeVisible();
      await expect(element).toMatchScreenshot('media-default.png');
    });

    it('should hide the audio element', async () => {
      const { container } = await renderMedia();

      expect(container.querySelector('audio')).not.toBeVisible();
    });

    it('should render the time labels white', async () => {
      await renderMedia();

      for (const label of getTimeLabels()) {
        expect(label).toHaveStyle({
          color: 'rgb(255, 255, 255)',
          mixBlendMode: 'difference',
        });
      }
    });

    it('should center the title and align the remaining time to the right', async () => {
      await renderMedia();

      expect(screen.getByText('00:00:00')).toHaveStyle({ textAlign: 'left' });
      expect(screen.getByRole('heading', { name: TITLE })).toHaveStyle({
        textAlign: 'center',
      });
      expect(screen.getByText('00:00:03')).toHaveStyle({ textAlign: 'right' });
    });
  });

  describe('className', () => {
    it('should apply a custom className to the audio element', async () => {
      const { container } = await renderMedia({ className: 'custom-class' });

      expect(container.querySelector('audio')).toHaveClass('custom-class');
    });
  });

  describe('currentTime', () => {
    it('should render the elapsed and the remaining time', async () => {
      const { container } = await renderMedia({ currentTime: 1 });
      const element = container.querySelector('audio + div');

      expect(screen.getByText('00:00:01')).toBeVisible();
      expect(screen.getByText('00:00:02')).toBeVisible();
      await expect(element).toMatchScreenshot('media-current-time.png');
    });
  });

  describe('src', () => {
    it('should load a new source in the same audio element', async () => {
      const otherSrc = createSilentWavDataUrl(DURATION_IN_SECONDS + 1);
      const { container, rerender } = await renderMedia();
      const audioElement = container.querySelector('audio');

      rerender(<MediaTree src={otherSrc} />);

      expect(container.querySelector('audio')).toBe(audioElement);
      expect(audioElement).toHaveAttribute('src', otherSrc);
      expect(await screen.findByText('00:00:04')).toBeVisible();
    });
  });

  describe('playbackRate', () => {
    it('should keep the rate when the element loads its source again', async () => {
      const { container } = await renderMedia({ playbackRate: 1.5 });
      const audioElement = container.querySelector('audio')!;

      expect(audioElement.playbackRate).toBe(1.5);
      expect(audioElement.defaultPlaybackRate).toBe(1.5);

      audioElement.load();

      expect(audioElement.playbackRate).toBe(1.5);
    });
  });

  describe('preload', () => {
    it('should request no part of the audio file before play', async () => {
      const { container } = render(<MediaTree />);
      const audioElement = container.querySelector('audio')!;

      await waitForQuietTime();

      expect(audioElement).toHaveAttribute('preload', 'none');
      expect(audioElement.readyState).toBe(HTMLMediaElement.HAVE_NOTHING);
      expect(screen.getAllByText('...')).toHaveLength(2);
    });

    it('should request no part of the video file before play', async () => {
      const { container } = render(<MediaTree srcType="video/mp4" />);

      expect(container.querySelector('video')).toHaveAttribute(
        'preload',
        'none',
      );
    });
  });

  describe('duration', () => {
    it('should show the duration of the prop before the element loads its file', async () => {
      const { container } = render(
        <MediaTree currentTime={1} duration={DURATION_IN_SECONDS} />,
      );

      expect(screen.getByText('00:00:01')).toBeVisible();
      expect(screen.getByText('00:00:02')).toBeVisible();
      expect(screen.getByRole('slider')).toHaveAttribute(
        'max',
        `${DURATION_IN_SECONDS}`,
      );
      expect(container.querySelector('audio')!.readyState).toBe(
        HTMLMediaElement.HAVE_NOTHING,
      );
    });

    it('should show the duration of the element after it loads its file', async () => {
      await renderMedia({ duration: DURATION_IN_SECONDS + 10 });

      expect(await screen.findByText('00:00:03')).toBeVisible();
      expect(screen.getByRole('slider')).toHaveAttribute(
        'max',
        `${DURATION_IN_SECONDS}`,
      );
    });

    // An advance whose `play()` fails changes the source and loads no file.
    describe('after a change of the source before the element loads the new file', () => {
      async function changeSourceWithNoLoad(duration: number) {
        const { container, rerender } = await renderMedia();
        const audioElement = container.querySelector('audio')!;

        audioElement.preload = 'none';
        rerender(
          <MediaTree
            duration={duration}
            src={createSilentWavDataUrl(DURATION_IN_SECONDS + 1)}
          />,
        );
        await waitForQuietTime();

        expect(audioElement.readyState).toBe(HTMLMediaElement.HAVE_NOTHING);
      }

      it('should show no duration of the last file when the prop is 0', async () => {
        await changeSourceWithNoLoad(0);

        expect(screen.getAllByText('...')).toHaveLength(2);
        expect(screen.getByRole('slider')).toHaveAttribute('max', '0');
      });

      it('should show the duration of the prop', async () => {
        await changeSourceWithNoLoad(DURATION_IN_SECONDS + 4);

        expect(screen.getByText('00:00:07')).toBeVisible();
        expect(screen.getByRole('slider')).toHaveAttribute('max', '7');
      });
    });
  });

  describe('onStartTimeChange', () => {
    it('should set the start time and the time of the element at a change of the range', async () => {
      const onStartTimeChange = vi.fn();
      const { container } = await renderMedia({ onStartTimeChange });

      fireEvent.change(screen.getByRole('slider'), { target: { value: '2' } });

      expect(onStartTimeChange).toHaveBeenCalledWith(2);
      expect(container.querySelector('audio')!.currentTime).toBe(2);
    });
  });

  describe('isTitleVisible', () => {
    it('should render no title', async () => {
      const { container } = await renderMedia({ isTitleVisible: false });
      const element = container.querySelector('audio + div');

      expect(screen.queryByText(TITLE)).toBeNull();
      await expect(element).toMatchScreenshot('media-title-hidden.png');
    });
  });

  describe('dark', () => {
    beforeAll(async () => {
      await commands.setColorScheme('dark');
    });

    afterAll(async () => {
      await commands.setColorScheme('light');
    });

    it('should render the title and the time labels over the range', async () => {
      const { container } = await renderMedia();
      const element = container.querySelector('audio + div');
      await expect(element).toMatchScreenshot('media-default-dark.png');
    });

    it('should render the time labels white', async () => {
      await renderMedia();

      for (const label of getTimeLabels()) {
        expect(label).toHaveStyle({
          color: 'rgb(255, 255, 255)',
          mixBlendMode: 'difference',
        });
      }
    });
  });
});
